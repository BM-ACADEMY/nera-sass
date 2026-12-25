/**
 * "Retry failed" of a finished campaign: which messages failed, which of them
 * may be sent again now, and putting those back in the send queue. Sent and
 * skipped messages are never touched. Runs inside the caller's tenant.
 */
const { Campaigns, CampaignLogs, CampaignMessageQueue, Leads, WhatsappConsents } = require('../models');
const consent = require('./consent');
const sendQueue = require('./whatsappSendQueue');
const { MEDIA_HEADER_FORMATS } = require('./campaignTemplates');

const DAY_MS = 24 * 60 * 60 * 1000;
const MARKETING_LIMIT_CODE = 131049; // Meta's per-person marketing limit: wait a day
const MARKETING_STOPPED_CODE = 131050; // the person stopped marketing from this business
const MEDIA_MAX_AGE_MS = 30 * DAY_MS; // Meta deletes uploaded media after 30 days
const FINISHED = ['completed', 'failed'];

/** Meta's code of a failure; failures stored before error_code existed are read from their text. */
function codeOf(row) {
  if (row?.error_code != null) return Number(row.error_code);
  const text = String(row?.error_message || '');
  const match = text.match(/Meta error (\d+)/);
  if (match) return Number(match[1]);
  return /healthy ecosystem/i.test(text) ? MARKETING_LIMIT_CODE : null;
}

/**
 * Splits a campaign's failed messages: `ready` to send now, `waiting` (24 hours
 * after Meta's marketing limit) and `optedOut`. `retryAfter` is by lead id.
 */
async function failures(campaignId, now = new Date()) {
  const logs = await CampaignLogs.find({ campaign_id: campaignId, status: 'failed' }, { _id: 0, lead_id: 1, wa_message_id: 1, error_code: 1, error_message: 1, sent_at: 1 }).lean();
  // A message Meta accepted and refused later: older queue rows still say "sent".
  const refusedLater = new Map(logs.filter((log) => log.wa_message_id).map((log) => [log.wa_message_id, log]));
  const rows = await CampaignMessageQueue.find(
    { campaign_id: campaignId, $or: [{ status: 'failed' }, { status: 'sent', wa_message_id: { $in: [...refusedLater.keys()] } }] },
    { _id: 0, id: 1, lead_id: 1, phone: 1, status: 1, wa_message_id: 1, error_code: 1, error_message: 1, processed_at: 1 },
  ).lean();

  const [leads, consents] = rows.length ? await Promise.all([
    Leads.find({ id: { $in: rows.map((row) => row.lead_id) } }, { _id: 0, id: 1, opted_out: 1, whatsapp_opt_out: 1 }).lean(),
    WhatsappConsents.find({ phone_key: { $in: rows.map((row) => consent.phoneKeyOf(row.phone)) } }, { _id: 0, phone_key: 1, status: 1 }).lean(),
  ]) : [[], []];
  const leadById = new Map(leads.map((lead) => [lead.id, lead]));
  const consentByKey = new Map(consents.map((row) => [row.phone_key, row]));

  const out = { ready: [], waiting: [], optedOut: [], retryAfter: new Map() };
  for (const row of rows) {
    const failure = row.status === 'failed' ? row : refusedLater.get(row.wa_message_id);
    const code = codeOf(failure);
    const retryAfter = code === MARKETING_LIMIT_CODE ? new Date(new Date(row.processed_at || failure.sent_at || now).getTime() + DAY_MS) : null;
    if (code === MARKETING_STOPPED_CODE || consent.optedOut(leadById.get(row.lead_id), consentByKey.get(consent.phoneKeyOf(row.phone)))) out.optedOut.push(row);
    else if (retryAfter && retryAfter > now) { out.waiting.push(row); out.retryAfter.set(row.lead_id, retryAfter); }
    else out.ready.push(row);
  }
  return out;
}

function headerMediaExpired(campaign, now = new Date()) {
  if (!MEDIA_HEADER_FORMATS.includes(String(campaign.header_format || '').toUpperCase())) return false;
  const uploadedAt = new Date(campaign.header_media_uploaded_at || campaign.created_at || 0);
  return now.getTime() - uploadedAt.getTime() > MEDIA_MAX_AGE_MS;
}

const firstRetryAt = (found) => (found.retryAfter.size ? new Date(Math.min(...[...found.retryAfter.values()].map(Number))) : null);

/** What the report shows next to "Retry failed". */
const summary = (campaign, found, now = new Date()) => ({
  ready: FINISHED.includes(campaign.status) ? found.ready.length : 0,
  waiting: found.waiting.length,
  retry_at: firstRetryAt(found),
  needs_header_media: headerMediaExpired(campaign, now),
});

const refuse = (status, code, error, extra = {}) => ({ ok: false, status, body: { error, code, ...extra } });

/** Puts the failed messages that may go out now back in the queue, with the template, values and header they had. */
async function retryFailed(campaign, { headerMediaId = null, now = new Date() } = {}) {
  if (!FINISHED.includes(campaign.status)) return refuse(409, 'NOT_RETRYABLE', 'You can retry once the campaign has finished.');
  const found = await failures(campaign.id, now);
  if (!found.ready.length) {
    return found.waiting.length
      ? refuse(409, 'RETRY_LATER', 'WhatsApp limits how many offers a person gets. These can be retried 24 hours after they failed.', { retry_at: firstRetryAt(found) })
      : refuse(409, 'NOTHING_TO_RETRY', 'There are no failed messages to retry.');
  }
  const newMedia = {};
  if (headerMediaExpired(campaign, now)) {
    if (!/^\d{1,32}$/.test(String(headerMediaId || ''))) {
      return refuse(409, 'HEADER_MEDIA_EXPIRED', `The header ${String(campaign.header_format).toLowerCase()} is older than 30 days. Upload it again to retry.`);
    }
    newMedia.header_media_id = String(headerMediaId);
  }

  // Claim the campaign first, so a double click cannot queue the same messages twice.
  const claimed = await Campaigns.updateOne(
    { id: campaign.id, status: campaign.status },
    { $set: { status: 'running', ...(newMedia.header_media_id ? { ...newMedia, header_media_uploaded_at: now } : {}) } },
  );
  if (!claimed.modifiedCount) return refuse(409, 'NOT_RETRYABLE', 'This campaign is already sending.');
  try {
    if (found.optedOut.length) {
      const reason = 'This contact asked us to stop marketing messages';
      await CampaignMessageQueue.updateMany({ id: { $in: found.optedOut.map((row) => row.id) } }, { $set: { status: 'skipped', skip_reason: reason } });
      await CampaignLogs.updateMany({ campaign_id: campaign.id, status: 'failed', lead_id: { $in: found.optedOut.map((row) => row.lead_id) } }, { $set: { status: 'skipped', error_message: reason } });
    }
    // The new attempt writes its own log line, so the failed one is replaced.
    // Deleted before queueing: the worker may write the new line at once.
    await CampaignLogs.deleteMany({ campaign_id: campaign.id, status: 'failed', lead_id: { $in: found.ready.map((row) => row.lead_id) } });
    await CampaignMessageQueue.updateMany({ id: { $in: found.ready.map((row) => row.id) } }, {
      $set: {
        ...newMedia, status: 'pending', attempts: 0, next_attempt_at: now, last_attempt_at: null, processed_at: null,
        wa_message_id: null, error_code: null, error_message: null,
      },
    });
  } finally {
    // Never leave the campaign on "running" with nothing left to send.
    await sendQueue.checkCampaignCompletion(campaign.id);
  }
  return { ok: true, queued: found.ready.length, waiting: found.waiting.length, opted_out: found.optedOut.length };
}

module.exports = { DAY_MS, MEDIA_MAX_AGE_MS, MARKETING_LIMIT_CODE, MARKETING_STOPPED_CODE, codeOf, headerMediaExpired, failures, summary, retryFailed };
