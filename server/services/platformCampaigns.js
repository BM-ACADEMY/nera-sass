/**
 * Bulk campaigns from the platform's own WhatsApp number (admin panel
 * Campaigns). The customer panel's campaigns work on one workspace's leads;
 * these go to the admin WhatsApp Chat contacts or an uploaded list.
 *
 * A campaign waits as "scheduled" until tick() (every few seconds) finds it
 * due, writes one recipient row per person and sends them at a steady pace.
 * Rules checked again for each person at send time:
 *   - someone who asked us to stop never receives a campaign;
 *   - a MARKETING template goes only to people who agreed to offers;
 *   - the number's daily limit: what does not fit waits for the next day.
 */
const {
  PlatformCampaigns, PlatformCampaignRecipients, PlatformCampaignLists,
  PlatformWaContacts, PlatformWaMessages, MetaWhatsappPhoneNumbers,
} = require('../models');
const { NO_ID } = require('../db/mongo');
const inbox = require('./platformInbox');
const numberHealth = require('./numberHealth');
const upload = require('./campaignUpload');
const schedule = require('./campaignSchedule');
const { notifyStaff } = require('./realtime');

const { InboxError } = inbox;
const TIMEZONE = schedule.DEFAULT_TZ;
const TICK_MS = 5000;
const STUCK_MS = 5 * 60 * 1000;
const SEND_NOW_MAX_AGE_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
// Meta deletes uploaded media after about 30 days.
const MEDIA_MAX_AHEAD_DAYS = 25;
const LIST_MAX_BYTES = 12 * 1024 * 1024;
const NAME_FALLBACK = 'there';
const LOW_RATING = 'Meta rates this number low. Marketing campaigns wait until the rating recovers.';
const SOURCES = new Set(['custom', 'name', 'phone', 'list']);

const digits = (value) => String(value || '').replace(/\D/g, '');
const maskPhone = (phone) => `••••${digits(phone).slice(-4)}`;
const isMarketing = (template) => String(template?.category || '').toUpperCase() === 'MARKETING';
const configured = () => Boolean(inbox.platformPhoneId() && inbox.platformToken());
const changed = (id) => notifyStaff('platform_campaigns:changed', { campaign_id: id ?? null });

// ── the number's daily limit ───────────────────────────────

async function sendingBudget({ at = null, now = new Date() } = {}) {
  if (!configured()) return { connected: false };
  const phone = await MetaWhatsappPhoneNumbers.findOne(
    { phone_number_id: inbox.platformPhoneId() },
    { _id: 0, display_phone_number: 1, verified_name: 1, quality_rating: 1, 'raw_data.messaging_limit_tier': 1 },
  ).lean();
  const tier = phone?.raw_data?.messaging_limit_tier || null;
  // Meta's own tier when known; otherwise the limit of a new number.
  const known = Boolean(tier && tier in numberHealth.TIER_LIMITS);
  const cap = known
    ? Math.min(numberHealth.TIER_LIMITS[tier] ?? Infinity, numberHealth.maxCap())
    : numberHealth.startCap();
  // Templates sent by hand in WhatsApp Chat use the same allowance.
  const used = await PlatformWaMessages.countDocuments({
    direction: 'outbound', type: 'template', status: { $ne: 'failed' },
    created_at: { $gte: new Date(`${numberHealth.utcDay(now)}T00:00:00.000Z`) },
  });
  const sameDay = !at || at <= now || numberHealth.utcDay(at) === numberHealth.utcDay(now);
  const remaining = Math.max(0, cap - used);
  const quality = String(phone?.quality_rating || 'UNKNOWN').toUpperCase();
  return {
    connected: true,
    display_phone_number: phone?.display_phone_number || null,
    verified_name: phone?.verified_name || null,
    quality_rating: quality,
    marketing_paused: ['RED', 'LOW'].includes(quality),
    daily_limit: cap,
    used_today: used,
    remaining_today: remaining,
    available_on_send_day: sameDay ? remaining : cap,
  };
}

// ── template values ────────────────────────────────────────

// The list column of a template variable. Named variables use their position.
const columnNumber = (name, index) => (/^\d+$/.test(name) ? String(name) : String(index + 1));

/** Every text value a template needs: [{ section, key, label, column }]. */
function slotsOf({ fields }) {
  const slots = [];
  if (fields.header?.format === 'TEXT') {
    const { name } = fields.header;
    slots.push({ section: 'header', key: name, label: `the header {{${name}}}`, column: { section: 'header', number: columnNumber(name, 0) } });
  }
  fields.body.forEach((v, i) => slots.push({ section: 'body', key: v.name, label: `{{${v.name}}}`, column: { section: 'body', number: columnNumber(v.name, i) } }));
  fields.buttons.forEach((b) => slots.push({ section: 'buttons', key: String(b.index), label: b.type === 'URL' ? `the link for "${b.text}"` : 'the offer code', column: null }));
  return slots;
}

const mappingOf = (values, slot) => (slot.section === 'header' ? values?.header : values?.[slot.section]?.[slot.key]) || null;

// The mappings campaignUpload understands, so the list is checked for the
// columns this template takes from it.
function listMappings(template, values) {
  const out = { header: {}, body: {} };
  for (const slot of template ? slotsOf(template) : []) {
    if (slot.column && mappingOf(values, slot)?.source === 'list') out[slot.column.section][slot.column.number] = { source: 'excel_parameter' };
  }
  return out;
}

/** Why the values cannot be used, or null. */
function valuesProblem(template, values, { isList, headerMediaId }) {
  const { header } = template.fields;
  if (header && header.format !== 'TEXT' && !headerMediaId) return `Add the header ${header.format.toLowerCase()}.`;
  for (const slot of slotsOf(template)) {
    const mapping = mappingOf(values, slot);
    if (!mapping || !SOURCES.has(mapping.source)) return `Choose a value for ${slot.label}.`;
    if (mapping.source === 'custom' && !String(mapping.value || '').trim()) return `Fill in ${slot.label}.`;
    if (mapping.source === 'list' && (!isList || !slot.column)) return `The value for ${slot.label} comes from an uploaded list. Upload a list or choose another value.`;
  }
  return null;
}

/** The template message for one person; throws InboxError when a value is missing. */
function buildFor(template, campaign, person) {
  const resolved = { header_media_id: campaign.header_media_id, body: {}, buttons: {} };
  for (const slot of slotsOf(template)) {
    const mapping = mappingOf(campaign.values, slot) || {};
    const value = {
      custom: mapping.value,
      name: person.name || NAME_FALLBACK,
      phone: person.wa_id,
      list: slot.column ? person.params?.[slot.column.section]?.[slot.column.number] : '',
    }[mapping.source];
    if (slot.section === 'header') resolved.header = value;
    else resolved[slot.section][slot.key] = value;
  }
  return inbox.buildTemplateMessage(template, resolved);
}

// ── audience ───────────────────────────────────────────────

async function audienceOptions() {
  const [total, optedIn, labels] = await Promise.all([
    PlatformWaContacts.countDocuments({}),
    PlatformWaContacts.countDocuments({ marketing_status: 'opted_in' }),
    PlatformWaContacts.aggregate([{ $unwind: '$labels' }, { $group: { _id: '$labels', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  return { total, opted_in: optedIn, labels: labels.filter((l) => l._id).map((l) => ({ name: l._id, count: l.count })) };
}

/** The people of an audience: [{ wa_id, name, opted_in, params, marketing_status }]. */
async function resolveAudience(audience = {}) {
  const fields = { _id: 0, wa_id: 1, name: 1, profile_name: 1, marketing_status: 1 };
  if (audience.kind === 'list') {
    const list = await PlatformCampaignLists.findOne({ id: Number(audience.list_id) }, NO_ID).lean();
    const rows = list?.contacts || [];
    const contacts = await PlatformWaContacts.find({ wa_id: { $in: rows.map((r) => r.phone) } }, fields).lean();
    const known = new Map(contacts.map((c) => [c.wa_id, c]));
    return rows.map((r) => {
      const contact = known.get(r.phone);
      return {
        wa_id: r.phone,
        name: r.name || contact?.name || contact?.profile_name || '',
        opted_in: Boolean(r.opted_in),
        params: r.template_parameters || {},
        marketing_status: contact?.marketing_status || null,
      };
    });
  }
  if (audience.kind !== 'all' && !(audience.kind === 'label' && audience.label)) return [];
  const filter = audience.kind === 'label' ? { labels: String(audience.label) } : {};
  const rows = await PlatformWaContacts.find(filter, fields).sort({ id: 1 }).lean();
  return rows.map((c) => ({
    wa_id: c.wa_id, name: c.name || c.profile_name || '', opted_in: false, params: {}, marketing_status: c.marketing_status || null,
  }));
}

const SKIP = {
  invalid_phone: 'Phone number is not valid',
  opted_out: 'Asked not to receive messages',
  no_consent: 'Has not agreed to receive marketing messages',
};

/** Why a person must not get this template (a key of SKIP), or null. */
function skipReason(template, person) {
  if (digits(person.wa_id).length < 10) return 'invalid_phone';
  if (person.marketing_status === 'opted_out') return 'opted_out';
  if (isMarketing(template) && !person.opted_in && person.marketing_status !== 'opted_in') return 'no_consent';
  return null;
}

// ── preview and create ─────────────────────────────────────

const findTemplate = async (name, language) => (await inbox.listTemplates()).find((t) => t.name === name && t.language === language) || null;

function cleanAudience(input) {
  const kind = ['all', 'label', 'list'].includes(input?.kind) ? input.kind : null;
  return {
    kind,
    label: kind === 'label' ? String(input.label || '') : null,
    list_id: kind === 'list' ? Number(input.list_id) || null : null,
  };
}

/** Everything staff check before sending. Nothing is queued or sent. */
async function preview(input, now = new Date()) {
  const body = input || {};
  const blockers = [];
  const warnings = [];
  const name = String(body.name || '').trim().slice(0, 120);
  if (!name) blockers.push('Give the campaign a name.');

  const parsed = schedule.parseSchedule(body.scheduled_at, TIMEZONE);
  const scheduleError = parsed.error || schedule.scheduleProblem(parsed.at, now);
  if (scheduleError) blockers.push(scheduleError);
  const runAt = parsed.at && parsed.at > now ? parsed.at : null;

  const audience = cleanAudience(body.audience);
  const headerMediaId = String(body.header_media_id || '').trim() || null;
  const values = body.values && typeof body.values === 'object' ? body.values : {};
  const template = await findTemplate(String(body.template_name || ''), String(body.template_language || ''));
  if (!template) blockers.push('Choose an approved template.');
  const problem = template && valuesProblem(template, values, { isList: audience.kind === 'list', headerMediaId });
  if (problem) blockers.push(problem);
  if (headerMediaId && runAt && runAt.getTime() > now.getTime() + MEDIA_MAX_AHEAD_DAYS * 86400000) {
    blockers.push(`A template with a file can be scheduled up to ${MEDIA_MAX_AHEAD_DAYS} days ahead: WhatsApp deletes uploaded files after a month.`);
  }

  const people = await resolveAudience(audience);
  const eligible = [];
  const leftOut = { opted_out: 0, no_consent: 0, invalid_phone: 0 };
  for (const person of people) {
    const reason = skipReason(template, person);
    if (reason) leftOut[reason] += 1;
    else eligible.push(person);
  }
  if (!people.length) blockers.push('Nobody matches this audience.');
  else if (!eligible.length) {
    blockers.push(leftOut.no_consent ? 'Nobody in this audience has agreed to receive marketing messages.' : 'Nobody in this audience can receive this campaign.');
  }

  const sample = [];
  if (template && !problem) {
    try {
      for (const person of eligible.slice(0, 3)) {
        sample.push({ name: person.name, phone: maskPhone(person.wa_id), message: buildFor(template, { values, header_media_id: headerMediaId }, person).text });
      }
    } catch (error) {
      if (!(error instanceof InboxError)) throw error;
      blockers.push(error.message);
    }
  }

  const sending = await sendingBudget({ at: runAt, now });
  if (!sending.connected) blockers.push('Pick the admin WhatsApp number in WhatsApp Numbers first.');
  else {
    sending.overflow = Math.max(0, eligible.length - sending.available_on_send_day);
    sending.over_limit = sending.overflow > 0;
    if (sending.marketing_paused && isMarketing(template)) blockers.push(LOW_RATING);
    else if (['YELLOW', 'MEDIUM'].includes(sending.quality_rating)) warnings.push('Meta rates this number medium. Send only to people who expect to hear from you.');
  }

  return {
    can_send: blockers.length === 0,
    blockers,
    warnings,
    sample,
    sending,
    template: template && { name: template.name, language: template.language, category: template.category },
    audience: { total: people.length, will_send: eligible.length, left_out: leftOut },
    schedule: { immediate: !runAt, at: runAt, local: runAt ? schedule.formatInZone(runAt, TIMEZONE) : null },
    // What create() stores.
    draft: { name, audience, values, header_media_id: headerMediaId, scheduled_at: runAt },
  };
}

async function create(input, staff) {
  if (input?.preview_confirmed !== true) throw new InboxError(400, 'Review the preview before sending.', 'PREVIEW_REQUIRED');
  const checked = await preview(input);
  if (!checked.can_send) throw new InboxError(400, checked.blockers[0], 'CAMPAIGN_NOT_READY');
  if (checked.sending.over_limit && input.send_rest_later !== true) {
    throw new InboxError(409, `This campaign is larger than what the number can still send (${checked.sending.available_on_send_day}). Agree to send the rest later, or choose a smaller audience.`, 'DAILY_LIMIT_EXCEEDED');
  }
  const { draft, template } = checked;
  if (draft.audience.kind === 'list') {
    const list = await PlatformCampaignLists.findOne({ id: draft.audience.list_id }, { _id: 0, filename: 1 }).lean();
    draft.audience.filename = list?.filename || null;
  }
  const campaign = (await PlatformCampaigns.create({
    ...draft,
    template_name: template.name, template_language: template.language, template_category: template.category,
    timezone: TIMEZONE, status: 'scheduled', created_by: staff?.id ?? null, created_by_name: staff?.name || null,
  })).toObject();
  changed(campaign.id);
  return { campaign, will_send: checked.audience.will_send };
}

// ── contact lists ──────────────────────────────────────────

async function checkList({ buffer, filename, templateName, templateLanguage, values, save, staff }) {
  const template = templateName ? await findTemplate(templateName, templateLanguage) : null;
  const { contacts, summary } = upload.parseList(buffer, filename, { mappings: listMappings(template, values) });
  if (!contacts.length) {
    throw Object.assign(new InboxError(400, 'No contact in this file can be used. Check the rows and upload it again.', 'LIST_EMPTY'), { details: { summary } });
  }
  if (!save) return { summary };
  const rows = contacts.map(({ phone, name, opted_in, template_parameters }) => ({ phone, name, opted_in, template_parameters }));
  if (Buffer.byteLength(JSON.stringify(rows)) > LIST_MAX_BYTES) throw new InboxError(400, 'This list holds too much text. Split it into smaller files.', 'LIST_INVALID');
  const list = await PlatformCampaignLists.create({ filename, contacts: rows, created_by: staff?.id ?? null });
  return { summary, list_id: list.id };
}

async function sampleList({ templateName, templateLanguage, values }) {
  const template = templateName ? await findTemplate(templateName, templateLanguage) : null;
  return upload.sampleWorkbook(listMappings(template, values));
}

// ── list, progress and report ──────────────────────────────

const EMPTY_COUNTS = { total: 0, queued: 0, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, skipped: 0 };

async function countsFor(ids) {
  const is = (...statuses) => ({ $sum: { $cond: [{ $in: ['$status', statuses] }, 1, 0] } });
  // Counted only while the message stands as sent (Meta can fail it later).
  const has = (...fields) => ({
    $sum: { $cond: [{ $and: [{ $eq: ['$status', 'sent'] }, { $or: fields.map((f) => ({ $gt: [`$${f}`, null] })) }] }, 1, 0] },
  });
  const rows = await PlatformCampaignRecipients.aggregate([
    { $match: { campaign_id: { $in: ids } } },
    { $group: {
      _id: '$campaign_id',
      total: { $sum: 1 },
      queued: is('pending', 'processing'),
      sent: is('sent'),
      failed: is('failed'),
      skipped: is('skipped', 'cancelled'),
      delivered: has('delivered_at', 'read_at', 'replied_at'),
      read: has('read_at', 'replied_at'),
      replied: has('replied_at'),
    } },
  ]);
  return new Map(rows.map(({ _id, ...counts }) => [_id, counts]));
}

async function list() {
  const campaigns = await PlatformCampaigns.find({}, NO_ID).sort({ id: -1 }).limit(500).lean();
  const counts = await countsFor(campaigns.map((c) => c.id));
  return campaigns.map((c) => ({ ...c, counts: counts.get(c.id) || EMPTY_COUNTS }));
}

async function load(id) {
  const campaign = await PlatformCampaigns.findOne({ id: Number(id) }, NO_ID).lean();
  if (!campaign) throw new InboxError(404, 'This campaign was not found.');
  return campaign;
}

async function progress(id) {
  const campaign = await load(id);
  const [counts, next] = await Promise.all([
    countsFor([campaign.id]),
    PlatformCampaignRecipients.findOne({ campaign_id: campaign.id, status: 'pending' }, { _id: 0, next_attempt_at: 1 }).sort({ next_attempt_at: 1 }).lean(),
  ]);
  const waiting = next?.next_attempt_at > new Date() ? next.next_attempt_at : null;
  return { ...campaign, counts: counts.get(campaign.id) || EMPTY_COUNTS, waiting_until: waiting };
}

async function report(id) {
  const campaign = await progress(id);
  const recipients = await PlatformCampaignRecipients.find(
    { campaign_id: campaign.id },
    { _id: 0, wa_id: 1, name: 1, status: 1, error: 1, sent_at: 1, delivered_at: 1, read_at: 1, replied_at: 1 },
  ).sort({ _id: 1 }).lean();
  return { campaign, recipients };
}

// ── changes ────────────────────────────────────────────────

async function update(id, body) {
  const campaign = await load(id);
  const tooLate = () => new InboxError(409, 'Only a campaign that is scheduled and has not started can be changed.', 'NOT_SCHEDULED');
  if (campaign.status !== 'scheduled' || !campaign.scheduled_at) throw tooLate();
  const set = {};
  if (body?.name !== undefined) {
    set.name = String(body.name || '').trim().slice(0, 120);
    if (!set.name) throw new InboxError(400, 'Give the campaign a name.');
  }
  if (body?.scheduled_at !== undefined) {
    const now = new Date();
    const { at, error } = schedule.parseSchedule(body.scheduled_at, TIMEZONE);
    let problem = error || (at ? schedule.scheduleProblem(at, now) : 'Pick a date and time.');
    if (!problem && at <= now) problem = 'Pick a time in the future.';
    if (!problem && campaign.header_media_id && at.getTime() > new Date(campaign.created_at).getTime() + MEDIA_MAX_AHEAD_DAYS * 86400000) {
      problem = `This campaign has a file, so it must go out within ${MEDIA_MAX_AHEAD_DAYS} days of being created.`;
    }
    if (problem) throw new InboxError(400, problem, 'SCHEDULE_INVALID');
    set.scheduled_at = at;
  }
  if (!Object.keys(set).length) throw new InboxError(400, 'Nothing to change.');
  const result = await PlatformCampaigns.updateOne({ id: campaign.id, status: 'scheduled' }, { $set: set });
  if (!result.matchedCount) throw tooLate();
  changed(campaign.id);
  return load(id);
}

const dropPending = (id, error) => PlatformCampaignRecipients.updateMany({ campaign_id: id, status: 'pending' }, { $set: { status: 'cancelled', error } });
const STOPPED = 'Campaign was stopped';

/** Cancels a waiting campaign, or stops one that is sending (sent messages stay sent). */
async function cancel(id) {
  const campaign = await load(id);
  const result = await PlatformCampaigns.updateOne(
    { id: campaign.id, status: { $in: ['scheduled', 'running'] } },
    { $set: { status: 'cancelled', error: null, finished_at: new Date() } },
  );
  if (!result.matchedCount) throw new InboxError(409, 'This campaign has already finished.', 'NOT_ACTIVE');
  await dropPending(campaign.id, STOPPED);
  changed(campaign.id);
  return load(id);
}

/** Sends a failed campaign again to everyone it did not reach. */
async function retry(id) {
  const campaign = await load(id);
  if (campaign.status !== 'failed') throw new InboxError(409, 'Only a failed campaign can be tried again.', 'NOT_RETRYABLE');
  const hasRows = await PlatformCampaignRecipients.exists({ campaign_id: campaign.id });
  if (hasRows) {
    const reset = await PlatformCampaignRecipients.updateMany(
      { campaign_id: campaign.id, status: { $in: ['failed', 'skipped', 'cancelled'] }, uncertain: { $ne: true } },
      { $set: { status: 'pending', attempts: 0, next_attempt_at: null, error: null } },
    );
    if (!reset.matchedCount) throw new InboxError(409, 'There is nobody left to send this campaign to.', 'NOT_RETRYABLE');
  }
  // Without rows it never started: it goes through launch() again, now.
  await PlatformCampaigns.updateOne({ id: campaign.id, status: 'failed' }, {
    $set: { preparing: false, error: null, finished_at: null, ...(hasRows ? { status: 'running' } : { status: 'scheduled', scheduled_at: new Date() }) },
  });
  changed(campaign.id);
  return load(id);
}

async function remove(id) {
  const campaign = await load(id);
  const result = await PlatformCampaigns.deleteOne({ id: campaign.id, status: { $ne: 'running' } });
  if (!result.deletedCount) throw new InboxError(409, 'Stop this campaign before deleting it.', 'CAMPAIGN_RUNNING');
  await PlatformCampaignRecipients.deleteMany({ campaign_id: campaign.id });
  if (campaign.audience?.list_id) await PlatformCampaignLists.deleteOne({ id: campaign.audience.list_id });
  changed(campaign.id);
  return campaign;
}

// ── sending ────────────────────────────────────────────────

async function failCampaign(id, error) {
  await PlatformCampaigns.updateOne({ id, status: { $in: ['scheduled', 'running'] } }, { $set: { status: 'failed', preparing: false, error, finished_at: new Date() } });
  await dropPending(id, error);
  changed(id);
}

// Claims one campaign and writes its recipients. The unique (campaign, number)
// index makes a second run after a crash safe.
async function launch(campaign, now) {
  const claimed = await PlatformCampaigns.updateOne({ id: campaign.id, status: 'scheduled' }, { $set: { status: 'running', preparing: true, launched_at: now } });
  if (!claimed.modifiedCount) return;
  const people = await resolveAudience(campaign.audience);
  if (!people.length) {
    await failCampaign(campaign.id, 'Nobody matches this audience any more.');
    return;
  }
  try {
    await PlatformCampaignRecipients.insertMany(
      people.map((p) => ({ campaign_id: campaign.id, wa_id: p.wa_id, name: p.name, opted_in: p.opted_in, params: p.params })),
      { ordered: false },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  await PlatformCampaigns.updateOne({ id: campaign.id }, { $set: { preparing: false } });
  // Stopped while the rows were being written.
  if (!(await PlatformCampaigns.exists({ id: campaign.id, status: 'running' }))) await dropPending(campaign.id, STOPPED);
  changed(campaign.id);
}

async function launchDue(now) {
  // The server stopped while preparing: start that campaign again.
  await PlatformCampaigns.updateMany(
    { status: 'running', preparing: true, launched_at: { $lt: new Date(now.getTime() - STUCK_MS) } },
    { $set: { status: 'scheduled', scheduled_at: now } },
  );
  const due = await PlatformCampaigns.find({ status: 'scheduled', $or: [{ scheduled_at: null }, { scheduled_at: { $lte: now } }] }, NO_ID).sort({ id: 1 }).lean();
  for (const campaign of due) {
    // "Send now" must not surprise anyone hours later, after a long outage.
    if (!campaign.scheduled_at && now - new Date(campaign.created_at) > SEND_NOW_MAX_AGE_MS) {
      await failCampaign(campaign.id, 'The server was not running when this campaign should have started.');
    } else {
      await launch(campaign, now);
    }
  }
}

const setRow = (row, set) => PlatformCampaignRecipients.updateOne({ _id: row._id }, { $set: set });

// Worth another try only when Meta clearly did not take the message.
function retryable(error) {
  const { httpStatus, metaCode, networkCode } = error.send || {};
  if (httpStatus) return httpStatus === 429 || httpStatus >= 500 || numberHealth.isRateLimitCode(metaCode);
  return ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(networkCode);
}

/** Sends to one claimed person. Returns false when sending should pause for now. */
async function sendOne(row, campaign, template, now) {
  const contact = await PlatformWaContacts.findOne({ wa_id: row.wa_id }, { _id: 0, marketing_status: 1 }).lean();
  const reason = skipReason(template, { ...row, marketing_status: contact?.marketing_status });
  if (reason) {
    await setRow(row, { status: 'skipped', error: SKIP[reason] });
    return true;
  }
  let sent;
  try {
    sent = await inbox.sendBuiltTemplate({
      phone: row.wa_id, template, built: buildFor(template, campaign, row), staff: { id: campaign.created_by, name: campaign.created_by_name },
    });
  } catch (error) {
    if (retryable(error) && row.attempts < MAX_ATTEMPTS) {
      // The chat keeps only the attempt that counts.
      if (error.message_record) await PlatformWaMessages.deleteOne({ id: error.message_record.id });
      await setRow(row, { status: 'pending', error: error.message, next_attempt_at: new Date(now.getTime() + 60000 * 2 ** (row.attempts - 1)) });
      return false;
    }
    if (!(error instanceof InboxError)) console.error(`[Platform campaigns] A recipient of campaign ${campaign.id} failed:`, error.message);
    // No answer from Meta: it may have been sent, so a retry must not repeat it.
    const uncertain = !(error instanceof InboxError) || Boolean(error.send && !error.send.httpStatus && !retryable(error));
    await setRow(row, { status: 'failed', error: error instanceof InboxError ? error.message : 'Could not be sent', uncertain });
    return true;
  }

  await setRow(row, { status: 'sent', error: null, wa_message_id: sent.message.wa_message_id, sent_at: new Date() });
  // A receipt that arrived before the line above is already on the message.
  const saved = await PlatformWaMessages.findOne({ id: sent.message.id }, { _id: 0, status: 1, error: 1, delivered_at: 1, read_at: 1 }).lean();
  const early = {};
  if (saved?.status === 'failed') Object.assign(early, { status: 'failed', error: saved.error });
  if (saved?.delivered_at) early.delivered_at = saved.delivered_at;
  if (saved?.read_at) early.read_at = saved.read_at;
  if (Object.keys(early).length) await setRow(row, early);
  // Agreement recorded from the list; never over a STOP.
  if (row.opted_in) {
    await PlatformWaContacts.updateOne({ id: sent.contact_id, marketing_status: null }, { $set: { marketing_status: 'opted_in', marketing_status_at: new Date(), marketing_source: 'import' } });
  }
  if (row.name) {
    await PlatformWaContacts.updateOne({ id: sent.contact_id, name: null, profile_name: null }, { $set: { name: String(row.name).slice(0, 80) } });
  }
  return true;
}

async function finishDone(ids, now) {
  for (const id of ids) {
    if (await PlatformCampaignRecipients.exists({ campaign_id: id, status: { $in: ['pending', 'processing'] } })) continue;
    const sent = await PlatformCampaignRecipients.exists({ campaign_id: id, status: 'sent' });
    const result = await PlatformCampaigns.updateOne({ id, status: 'running', preparing: false }, {
      $set: { status: sent ? 'completed' : 'failed', error: sent ? null : 'No message could be sent. The report shows why.', finished_at: now },
    });
    if (result.modifiedCount) changed(id);
  }
}

/** One round: start what is due, then send at most `limit` messages. */
async function tick({ now = new Date(), limit = Math.max(1, Math.floor((numberHealth.perMinute() * TICK_MS) / 60000)) } = {}) {
  if (!configured()) return { processed: 0 };
  await launchDue(now);
  const running = await PlatformCampaigns.find({ status: 'running', preparing: false }, NO_ID).sort({ id: 1 }).lean();
  if (!running.length) return { processed: 0 };
  const ids = running.map((c) => c.id);
  // The server stopped in the middle of a send: it may have gone out, so not again.
  await PlatformCampaignRecipients.updateMany(
    { campaign_id: { $in: ids }, status: 'processing', processing_at: { $lt: new Date(now.getTime() - STUCK_MS) } },
    { $set: { status: 'failed', uncertain: true, error: 'Interrupted while sending. Not sent again, to avoid a duplicate.' } },
  );

  const budget = await sendingBudget({ now });
  let left = budget.remaining_today;
  let processed = 0;
  let pause = false;
  for (const campaign of running) {
    if (pause || processed >= limit) break;
    const template = await findTemplate(campaign.template_name, campaign.template_language);
    if (!template) {
      await failCampaign(campaign.id, 'The template is no longer approved by Meta.');
      continue;
    }
    const blocked = budget.marketing_paused && isMarketing(template);
    if (blocked !== (campaign.error === LOW_RATING)) {
      await PlatformCampaigns.updateOne({ id: campaign.id, status: 'running' }, { $set: { error: blocked ? LOW_RATING : null } });
    }
    if (blocked) continue;
    while (processed < limit) {
      const due = { campaign_id: campaign.id, status: 'pending', $or: [{ next_attempt_at: null }, { next_attempt_at: { $lte: now } }] };
      if (left <= 0) {
        await PlatformCampaignRecipients.updateMany(due, { $set: { next_attempt_at: numberHealth.nextUtcMidnight(now) } });
        break;
      }
      // Stopped by staff since this round began.
      if (!(await PlatformCampaigns.exists({ id: campaign.id, status: 'running' }))) break;
      const row = await PlatformCampaignRecipients.findOneAndUpdate(
        due,
        { $set: { status: 'processing', processing_at: new Date() }, $inc: { attempts: 1 } },
        { new: true, sort: { _id: 1 } },
      ).lean();
      if (!row) break;
      processed += 1;
      left -= 1;
      if (!(await sendOne(row, campaign, template, now))) {
        pause = true;
        break;
      }
    }
  }
  await finishDone(ids, now);
  if (processed) changed(null);
  return { processed };
}

/** Starts the worker (background jobs only). `ready` says whether the database is connected. */
function startWorker({ ready, runAsSystem }) {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy || !ready()) return;
    busy = true;
    try {
      await runAsSystem(() => tick(), 'platform-campaigns');
    } catch (error) {
      console.error('[Platform campaigns] Round failed:', error.message);
    } finally {
      busy = false;
    }
  }, TICK_MS);
  timer.unref?.();
  return timer;
}

module.exports = {
  TIMEZONE, sendingBudget, audienceOptions, preview, create, checkList, sampleList,
  list, progress, report, update, cancel, retry, remove, tick, startWorker,
};
