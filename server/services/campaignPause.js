/**
 * Campaigns that stop because the plan no longer includes them, and the button
 * that starts them again. A paused campaign never goes out by itself: not when
 * the plan is renewed, not when the server restarts.
 *
 *   status "paused", paused_at, paused_reason
 *   its waiting queue rows get the status "paused", which the send queue never
 *   claims; sent rows stay as they are
 *
 * Everything runs inside the caller's tenant.
 */
const { Campaigns, CampaignLogs, CampaignMessageQueue, Clients, Leads, Templates, WhatsappConsents } = require('../models');
const consent = require('./consent');
const numberHealth = require('./numberHealth');
const campaignAudience = require('./campaignAudience');
const campaignRetry = require('./campaignRetry');
const planAccess = require('./planAccess');
const { currentTenantId } = require('./tenantContext');
const { tenantCanSend } = require('./lifecycle');

const DAY_MS = 24 * 60 * 60 * 1000;
const CONFIRM_AFTER_DAYS = 7;
const PLAN_REASON = 'Your plan does not include Campaigns, so this campaign was paused. Nothing more is sent until someone presses Resume.';
const RECEIVED = ['sent', 'delivered', 'read', 'replied'];

/** May this workspace send campaigns now? { ok } or { ok: false, code, reason }. */
const allowed = (tenantId, what) => planAccess.allows('campaigns', { tenantId, kind: 'campaign', what });

/** Pauses a campaign that waits or sends. Returns false when it was neither. */
async function pause(campaignId, { reason = PLAN_REASON, now = new Date() } = {}) {
  const result = await Campaigns.updateOne(
    { id: Number(campaignId), status: { $in: ['scheduled', 'running'] } },
    { $set: { status: 'paused', paused_at: now, paused_reason: reason } },
  );
  await holdRows(campaignId);
  return result.modifiedCount > 0;
}

/** Takes the waiting messages of a paused campaign out of the queue. */
const holdRows = (campaignId) => CampaignMessageQueue.updateMany({ campaign_id: Number(campaignId), status: 'pending' }, { $set: { status: 'paused' } });

const refuse = (status, code, error, extra = {}) => ({ ok: false, status, body: { error, code, ...extra } });

/** The held messages, split into the ones that may go out and the ones that may not. */
async function heldRows(campaignId) {
  const rows = await CampaignMessageQueue.find({ campaign_id: campaignId, status: 'paused' }, { _id: 0, id: 1, lead_id: 1, phone: 1 }).lean();
  if (!rows.length) return { ready: [], optedOut: [], alreadySent: [] };
  const [leads, consents, sentLeads, loggedLeads] = await Promise.all([
    Leads.find({ id: { $in: rows.map((row) => row.lead_id) } }, { _id: 0, id: 1, opted_out: 1, whatsapp_opt_out: 1 }).lean(),
    WhatsappConsents.find({ phone_key: { $in: rows.map((row) => consent.phoneKeyOf(row.phone)) } }, { _id: 0, phone_key: 1, status: 1 }).lean(),
    CampaignMessageQueue.distinct('lead_id', { campaign_id: campaignId, status: { $in: ['sent', 'processing'] } }),
    CampaignLogs.distinct('lead_id', { campaign_id: campaignId, status: { $in: RECEIVED } }),
  ]);
  const leadById = new Map(leads.map((lead) => [lead.id, lead]));
  const consentByKey = new Map(consents.map((row) => [row.phone_key, row]));
  const done = new Set([...sentLeads, ...loggedLeads].map(Number));
  const out = { ready: [], optedOut: [], alreadySent: [] };
  for (const row of rows) {
    if (done.has(Number(row.lead_id))) { out.alreadySent.push(row); continue; }
    done.add(Number(row.lead_id));
    const stopped = consent.optedOut(leadById.get(row.lead_id), consentByKey.get(consent.phoneKeyOf(row.phone)));
    (stopped ? out.optedOut : out.ready).push(row);
  }
  return out;
}

/**
 * Starts a paused campaign again. Checks the plan, the template, the number,
 * the opt-outs and the daily limit as they are now.
 *   confirmOld       agreed to resume one paused for more than 7 days
 *   sendRestLater    agreed that what exceeds today's limit goes out later
 *   headerMediaId    a new header file when Meta deleted the old one
 * `execute(id)` starts a campaign whose audience was never queued.
 */
async function resume(campaign, { confirmOld = false, sendRestLater = false, headerMediaId = null, execute, now = new Date() } = {}) {
  if (campaign.status !== 'paused') return refuse(409, 'NOT_PAUSED', 'This campaign is not paused.');
  const plan = await allowed(currentTenantId(), 'resume a paused campaign');
  if (!plan.ok) {
    return plan.code === 'PLAN_LOCKED'
      ? { ok: false, status: 403, body: await planAccess.lockedBody(['campaigns']) }
      : { ok: false, status: 503, body: planAccess.UNAVAILABLE };
  }
  if (!(await tenantCanSend(currentTenantId()))) return refuse(409, 'SENDING_STOPPED', 'This workspace cannot send messages at the moment.');

  const [template, brand] = await Promise.all([
    Templates.findOne({ id: campaign.template_id }, { _id: 0, status: 1 }).lean(),
    Clients.findOne({ id: campaign.client_id }, { _id: 0, phone_number_id: 1, wa_access_token: 1, whatsapp_status: 1 }).lean(),
  ]);
  if (!template) return refuse(409, 'TEMPLATE_NOT_APPROVED', 'The template of this campaign was deleted, so it cannot be resumed.');
  if (!['approved', 'active'].includes(String(template.status).toLowerCase())) return refuse(409, 'TEMPLATE_NOT_APPROVED', 'The template of this campaign is no longer approved by Meta.');
  if (!brand?.phone_number_id || !brand.wa_access_token) return refuse(409, 'WHATSAPP_NOT_CONNECTED', 'Connect WhatsApp before you resume this campaign.');
  if (brand.whatsapp_status !== 'verified') return refuse(409, 'WHATSAPP_NOT_VERIFIED', 'WhatsApp is not verified for this brand yet.');
  const blocked = await numberHealth.marketingBlock(brand.phone_number_id);
  if (blocked) return refuse(409, blocked.code, blocked.message);

  const newMedia = {};
  if (campaignRetry.headerMediaExpired(campaign, now)) {
    if (!/^\d{1,32}$/.test(String(headerMediaId || ''))) {
      return refuse(409, 'HEADER_MEDIA_EXPIRED', `The header ${String(campaign.header_format).toLowerCase()} is older than 30 days. Upload it again to resume.`);
    }
    newMedia.header_media_id = String(headerMediaId);
  }

  // Never queued means it was paused at its start time: nobody received it yet.
  const queued = await CampaignMessageQueue.exists({ campaign_id: campaign.id });
  const held = queued ? await heldRows(campaign.id) : null;
  let peopleLeft = held?.ready.length;
  if (!queued) {
    const preview = await campaignAudience.previewCampaign({ ...campaign, scheduled_at: null });
    if (!preview.can_send) return refuse(409, 'CAMPAIGN_NOT_READY', preview.blockers[0] || 'This campaign cannot be sent yet.', { blockers: preview.blockers });
    peopleLeft = preview.audience.will_send;
  }

  const pausedDays = Math.floor((now - new Date(campaign.paused_at || now)) / DAY_MS);
  if (now - new Date(campaign.paused_at || now) > CONFIRM_AFTER_DAYS * DAY_MS && confirmOld !== true) {
    return refuse(409, 'CONFIRM_OLD_CAMPAIGN', `This campaign was paused ${pausedDays} days ago and has ${peopleLeft} ${peopleLeft === 1 ? 'person' : 'people'} left. Is the message still right?`, { paused_days: pausedDays, people_left: peopleLeft });
  }
  const budget = await campaignAudience.sendingBudget(brand.phone_number_id, { now });
  if (peopleLeft > budget.available && sendRestLater !== true) {
    return refuse(409, 'DAILY_LIMIT_EXCEEDED', `Your WhatsApp number can send ${budget.available} more messages today, but ${peopleLeft} people are left. The rest would go out on the next day(s).`, { people_left: peopleLeft, available_today: budget.available });
  }

  // Claim first, so a double click cannot start it twice.
  const claimed = await Campaigns.updateOne({ id: campaign.id, status: 'paused' }, {
    $set: {
      status: queued ? 'running' : 'scheduled', resumed_at: now,
      ...(peopleLeft > budget.available ? { send_rest_later: true } : {}),
      ...(newMedia.header_media_id ? { ...newMedia, header_media_uploaded_at: now } : {}),
    },
  });
  if (!claimed.modifiedCount) return refuse(409, 'NOT_PAUSED', 'This campaign is already sending.');

  if (!queued) {
    await execute(campaign.id);
    return { ok: true, queued: peopleLeft, opted_out: 0 };
  }
  try {
    const optedOut = 'This contact asked us to stop marketing messages';
    if (held.alreadySent.length) {
      await CampaignMessageQueue.updateMany({ id: { $in: held.alreadySent.map((row) => row.id) }, status: 'paused' }, { $set: { status: 'cancelled', skip_reason: 'Duplicate queue entry', processed_at: now } });
    }
    if (held.optedOut.length) {
      await CampaignMessageQueue.updateMany({ id: { $in: held.optedOut.map((row) => row.id) }, status: 'paused' }, { $set: { status: 'skipped', skip_reason: optedOut, processed_at: now } });
      await CampaignLogs.insertMany(await withIds(held.optedOut.map((row) => ({ campaign_id: campaign.id, lead_id: row.lead_id, status: 'skipped', error_message: optedOut, sent_at: now }))));
    }
    await CampaignMessageQueue.updateMany({ id: { $in: held.ready.map((row) => row.id) }, status: 'paused' }, { $set: { ...newMedia, status: 'pending', attempts: 0, next_attempt_at: now, error_message: null } });
  } catch (error) {
    // Back to paused with whatever is still held: the button can be pressed again.
    await pause(campaign.id, { reason: campaign.paused_reason, now: campaign.paused_at });
    throw error;
  }
  await require('./whatsappSendQueue').checkCampaignCompletion(campaign.id);
  return { ok: true, queued: held.ready.length, opted_out: held.optedOut.length };
}

async function withIds(rows) {
  const ids = await CampaignLogs.allocIds(rows.length);
  return rows.map((row, index) => ({ id: ids[index], ...row }));
}

/** Cancels a paused campaign for good. */
async function cancel(campaignId, { userId = null, now = new Date() } = {}) {
  const result = await Campaigns.updateOne({ id: Number(campaignId), status: 'paused' }, { $set: { status: 'cancelled', cancelled_at: now, cancelled_by: userId } });
  if (!result.modifiedCount) return false;
  await CampaignMessageQueue.updateMany({ campaign_id: Number(campaignId), status: { $in: ['paused', 'pending'] } }, { $set: { status: 'cancelled', skip_reason: 'Campaign cancelled', processed_at: now } });
  return true;
}

module.exports = { CONFIRM_AFTER_DAYS, PLAN_REASON, allowed, pause, holdRows, resume, cancel };
