/**
 * Messaging API sends: one-time codes (OTP) and notifications.
 *
 * Runs inside the API key's workspace (middleware/apiKeyAuth.js). Order of
 * checks for every send:
 *   1. the workspace is switched on and the sending number is on its approved
 *      list (messagingApiGate): Afra's own and test numbers only until staff
 *      let a workspace in;
 *   2. the workspace may send (not suspended, not paused: lifecycle);
 *   3. the template is approved by Meta and of the right category: codes need
 *      an AUTHENTICATION template, notifications a UTILITY template; marketing
 *      is refused;
 *   4. the number is in an allowed country (India only by default);
 *   5. for notifications, the recipient's STOP;
 *   6. per-number limits (resend gap, daily caps), claimed with one conditional
 *      update (claimSend), so parallel requests cannot pass them and they do
 *      not depend on the delivery log. A send Meta refused is given back.
 *   7. the workspace's API plan (messages a month), counted with one
 *      conditional update in messagingApiUsage.count, so parallel sends
 *      cannot pass it (PLAN_LIMIT);
 *   8. Afra's platform number (PLATFORM_WA_PHONE_NUMBER_ID) is never a sender
 *      here, and a workspace can only send from a number connected in its
 *      own workspace (Clients is tenant-scoped), so Afra's own number is never
 *      used for an outside customer.
 *
 * Why this file is EXEMPT from sendPolicy (test/s2-send-policy-audit.test.js,
 * #682, Kamar 19 Dec): sendPolicy decides messages to a workspace's own
 * contacts (opt-in, STOP, 24-hour window, campaign wallet). Here the
 * recipient is not a contact: the customer's own system asks us to send a
 * one-time code or a utility notice from the customer's own approved number.
 * These sends have their own rules, listed above and tested in
 * test/messaging-api-guards.test.js: opted-out numbers refused
 * (notifications), workspace or number paused refused, plan limit, resend gap,
 * daily cap per number, approved AUTHENTICATION/UTILITY templates only (never
 * marketing), and never Afra's number for an outside customer.
 * The rules themselves are in messagingApiRules.js (pure, tested). A code is
 * stored only as a hash and is never logged or returned.
 *
 * Test keys (gnr_test_): checks 1-5 run the same, but Meta is never called,
 * monthly usage and per-number limits are never counted, and code rows and log
 * rows carry test: true. A test code is returned in the answer (nothing was
 * sent, so there is no other way to see it). Test and live rows never verify
 * each other.
 */
const crypto = require('crypto');
const axios = require('axios');
const { Clients, MetaWhatsappTemplates, MessagingApiMessages, MessagingApiOtps, MessagingApiNumberLimits } = require('../models');
const { runAsSystem } = require('./tenantContext');
const { tenantCanSend } = require('./lifecycle');
const tenantSender = require('./tenantSender');
const consent = require('./consent');
const gate = require('./messagingApiGate');
const rules = require('./messagingApiRules');
const usage = require('./messagingApiUsage');
const usageAlerts = require('./messagingApiAlerts');
const apiPlans = require('./billing/apiPlans');

const { ApiError } = rules;
const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';

/** The approved sending number's credentials for this workspace, or an ApiError. */
async function senderFor(tenant, requestedPhoneNumberId = null) {
  const settings = gate.settingsOf(tenant);
  const wanted = requestedPhoneNumberId ? String(requestedPhoneNumberId) : null;
  if (wanted) {
    try { gate.assertSenderApproved(tenant, wanted); } catch (e) { throw new ApiError(403, e.code, e.message); }
  }
  const candidates = wanted ? [wanted] : settings.approved_phone_number_ids;
  const client = await Clients.findOne({ phone_number_id: { $in: candidates } }, { _id: 0, id: 1, phone_number_id: 1 }).lean();
  const sender = client ? await tenantSender.brandSenderForClientId(client.id) : null;
  if (!sender) throw new ApiError(409, 'WHATSAPP_NOT_CONNECTED', 'No connected WhatsApp number matches the approved sending numbers.');
  if (sender.status !== 'verified') throw new ApiError(403, 'WHATSAPP_NOT_VERIFIED', 'The sending number is not verified yet.');
  gate.assertSenderApproved(tenant, sender.phoneNumberId);
  // Afra's platform number is never an API sender for any workspace.
  const platformId = String(process.env.PLATFORM_WA_PHONE_NUMBER_ID || '').trim();
  if (platformId && String(sender.phoneNumberId) === platformId) throw new ApiError(403, 'SENDER_NOT_APPROVED', 'This sending number is not approved for the Messaging API.');
  return sender;
}

// The API plan's messages a month, or null when the workspace has no API plan.
function planLimitOf(tenant) {
  return apiPlans.held(gate.settingsOf(tenant))?.messages_month ?? null;
}

async function requireWorkspaceMaySend(tenant) {
  if (!(await tenantCanSend(tenant.id))) throw new ApiError(403, 'SEND_BLOCKED', 'This workspace cannot send messages right now.');
}

async function templateRow(sender, name, language, purpose) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!/^[a-z0-9_]{1,512}$/.test(cleanName)) throw new ApiError(400, 'INVALID_TEMPLATE', 'template must be the name of an approved template (lowercase letters, digits, underscores).');
  const filter = { name: cleanName, ...(sender.wabaId ? { waba_id: sender.wabaId } : {}), ...(language ? { language } : {}) };
  const row = await runAsSystem(() => MetaWhatsappTemplates.findOne(filter, { _id: 0, name: 1, language: 1, status: 1, category: 1 }).lean(), 'messaging-api-template');
  const verdict = rules.templateAllowed(row, purpose);
  if (!verdict.ok) throw new ApiError(422, verdict.code, verdict.message);
  return row;
}

function requireAllowedCountry(digits) {
  if (!rules.countryAllowed(digits)) {
    throw new ApiError(400, 'COUNTRY_NOT_ALLOWED', 'The Messaging API can only send to Indian numbers for now.');
  }
}

/**
 * Takes one send for this number: the daily count and (for codes) the resend
 * gap move together in one conditional update, so parallel requests cannot
 * both pass. Returns a function that gives the send back (used when Meta
 * refused the message, so nothing went out).
 */
async function claimSend({ type, key, now, dailyLimit, gapSeconds = 0, planLimit = null }) {
  const day = rules.indiaDay(now);
  try {
    await MessagingApiNumberLimits.updateOne({ type, phone_key: key }, { $setOnInsert: { created_at: now } }, { upsert: true });
  } catch (error) {
    // A parallel request created the same row; any other clash is a real error.
    if (error.code !== 11000 || !/phone_key/.test(String(error.message))) throw error;
  }
  await MessagingApiNumberLimits.updateOne({ type, phone_key: key, $or: [{ day: null }, { day: { $lt: day } }] }, { $set: { day, count: 0 } });
  const filter = { type, phone_key: key, day, count: { $lt: dailyLimit } };
  if (gapSeconds > 0) filter.$or = [{ last_sent_at: null }, { last_sent_at: { $lte: new Date(now.getTime() - gapSeconds * 1000) } }];
  const before = await MessagingApiNumberLimits.findOneAndUpdate(filter, { $inc: { count: 1 }, $set: { last_sent_at: now } }, { new: false, projection: { _id: 0 } }).lean();
  if (!before) {
    const row = await MessagingApiNumberLimits.findOne({ type, phone_key: key }, { _id: 0 }).lean();
    if (row?.day === day && Number(row.count) >= dailyLimit) {
      throw new ApiError(429, 'DAILY_LIMIT', `This number has reached its daily limit of ${type === 'otp' ? 'codes' : 'notifications'}.`);
    }
    const wait = rules.resendWait(row?.last_sent_at, now) || 1;
    throw new ApiError(429, 'RESEND_TOO_SOON', `Wait ${wait} seconds before sending another code to this number.`, { retry_after_seconds: wait });
  }
  const giveBackNumber = () => MessagingApiNumberLimits.updateOne(
    { type, phone_key: key, day, last_sent_at: now, count: { $gt: 0 } },
    { $inc: { count: -1 }, $set: { last_sent_at: before.last_sent_at ?? null } },
  );
  let giveBackUsage;
  try {
    giveBackUsage = await usage.count(type, now, { limit: planLimit });
  } catch (error) {
    await giveBackNumber();
    if (error instanceof usage.PlanLimitError) throw new ApiError(429, 'PLAN_LIMIT', error.message);
    throw error;
  }
  return async () => {
    await giveBackUsage();
    await giveBackNumber();
  };
}

const isTestKey = (apiKey) => apiKey?.type === 'test';

async function logSend({ apiKeyId, type, template, digits, status, reason = null, detail = null, waMsgId = null, test = false }) {
  await MessagingApiMessages.create([{
    api_key_id: apiKeyId, type, template, phone_key: rules.phoneKey(digits), phone_masked: rules.maskPhone(digits), status, reason, detail, wa_msg_id: waMsgId, test,
  }]).catch((error) => console.error('[messaging-api] log not written:', error.message));
}

/** What went wrong, short and safe to show: Meta's error number only, never its text. */
const detailOf = (error) => (error.extra?.meta_code ? `WhatsApp error ${error.extra.meta_code}` : null);

/**
 * Every send that does not go out leaves a log row with its reason, also when
 * it is refused before Meta is called (limit, STOP, template, country, switch).
 * Failures already logged by the send itself carry `logged`. Bad requests with
 * no usable number cannot be logged (nothing to mask) and are not.
 */
const withRefusalLog = (type, fn) => async (args) => {
  try {
    return await fn(args);
  } catch (error) {
    if (error instanceof ApiError && !error.logged) {
      const digits = rules.normalisePhone(args.body?.to);
      const template = typeof args.body?.template === 'string' ? args.body.template.trim().slice(0, 100) : null;
      if (digits) await logSend({ apiKeyId: args.apiKey.id, type, template, digits, status: 'refused', reason: error.code, detail: detailOf(error), test: isTestKey(args.apiKey) });
    }
    throw error;
  }
};

async function postTemplate(sender, digits, template, components) {
  try {
    const response = await axios.post(
      `https://graph.facebook.com/${GRAPH_VERSION}/${sender.phoneNumberId}/messages`,
      { messaging_product: 'whatsapp', recipient_type: 'individual', to: digits, type: 'template', template: { name: template.name, language: { code: template.language }, components } },
      { headers: { Authorization: `Bearer ${sender.token}`, 'Content-Type': 'application/json' }, timeout: 15000 },
    );
    return response.data?.messages?.[0]?.id || null;
  } catch (error) {
    const metaCode = error.response?.data?.error?.code;
    console.error(`[messaging-api] Meta send failed: ${metaCode || error.message}`);
    const failed = new ApiError(502, 'SEND_FAILED', 'WhatsApp could not deliver this message.', { meta_code: metaCode || null });
    // A 4xx from Meta is a refusal: nothing went out.
    failed.refused = error.response?.status >= 400 && error.response?.status < 500;
    throw failed;
  }
}

/** POST /api/v1/otp/send { to, template, language?, phone_number_id? } */
async function sendOtp({ tenant, apiKey, body, now = new Date() }) {
  const digits = rules.normalisePhone(body?.to);
  if (!digits) throw new ApiError(400, 'INVALID_PHONE', 'to must be the full number with country code, for example 919876543210.');
  const sender = await senderFor(tenant, body?.phone_number_id);
  await requireWorkspaceMaySend(tenant);
  requireAllowedCountry(digits);
  const template = await templateRow(sender, body?.template, body?.language, 'otp');
  const key = rules.phoneKey(digits);
  if (isTestKey(apiKey)) return sendTestOtp({ tenant, apiKey, digits, key, template, now });
  await require('./otpLimits').getSettings(); // fresh settings for this send
  const giveBack = await claimSend({ type: 'otp', key, now, dailyLimit: rules.OTP_DAILY_LIMIT_PER_NUMBER, gapSeconds: rules.OTP_RESEND_SECONDS, planLimit: planLimitOf(tenant) });

  const code = rules.generateCode();
  const [row] = await MessagingApiOtps.create([{ api_key_id: apiKey.id, phone_key: key, code_hash: 'pending', status: 'sending', test: false, expires_at: new Date(now.getTime() + rules.OTP_TTL_SECONDS * 1000), sent_at: now }]);
  await MessagingApiOtps.updateOne({ id: row.id }, { $set: { code_hash: rules.hashCode({ tenantId: tenant.id, requestId: row.id, digits, code }) } });
  try {
    const waMsgId = await postTemplate(sender, digits, template, [
      { type: 'body', parameters: [{ type: 'text', text: code }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
    ]);
    // A newer code replaces any older pending one for this number.
    await MessagingApiOtps.updateMany({ phone_key: key, status: 'pending', test: { $ne: true }, id: { $ne: row.id } }, { $set: { status: 'superseded' } });
    await MessagingApiOtps.updateOne({ id: row.id }, { $set: { status: 'pending' } });
    await logSend({ apiKeyId: apiKey.id, type: 'otp', template: template.name, digits, status: 'sent', waMsgId });
    usageAlerts.afterSend(tenant.id); // not awaited: never slows or fails the send
  } catch (error) {
    await MessagingApiOtps.updateOne({ id: row.id }, { $set: { status: 'failed', code_hash: '' } });
    if (error.refused) await giveBack();
    await logSend({ apiKeyId: apiKey.id, type: 'otp', template: template.name, digits, status: 'failed', reason: error.code || 'ERROR', detail: detailOf(error) });
    error.logged = true;
    throw error;
  }
  return { request_id: row.id, expires_in_seconds: rules.OTP_TTL_SECONDS, resend_after_seconds: rules.OTP_RESEND_SECONDS };
}

/**
 * A code for a test key: stored like a live one (hash, expiry, tries) but marked
 * test, nothing sent, no usage or per-number limit counted. The code is returned.
 */
async function sendTestOtp({ tenant, apiKey, digits, key, template, now }) {
  const code = rules.generateCode();
  const [row] = await MessagingApiOtps.create([{ api_key_id: apiKey.id, phone_key: key, code_hash: 'pending', status: 'sending', test: true, expires_at: new Date(now.getTime() + rules.OTP_TTL_SECONDS * 1000), sent_at: now }]);
  await MessagingApiOtps.updateOne({ id: row.id }, { $set: { code_hash: rules.hashCode({ tenantId: tenant.id, requestId: row.id, digits, code }), status: 'pending' } });
  await MessagingApiOtps.updateMany({ phone_key: key, status: 'pending', test: true, id: { $ne: row.id } }, { $set: { status: 'superseded' } });
  await logSend({ apiKeyId: apiKey.id, type: 'otp', template: template.name, digits, status: 'sent', test: true });
  return { request_id: row.id, expires_in_seconds: rules.OTP_TTL_SECONDS, resend_after_seconds: rules.OTP_RESEND_SECONDS, test: true, code };
}

/** POST /api/v1/otp/verify { request_id, to, code } */
async function verifyOtp({ tenant, apiKey, body, now = new Date() }) {
  const digits = rules.normalisePhone(body?.to);
  const requestId = Number(body?.request_id);
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!digits || !Number.isInteger(requestId) || !new RegExp(`^\\d{${rules.OTP_DIGITS}}$`).test(code)) {
    throw new ApiError(400, 'INVALID_REQUEST', `Send request_id, to and a ${rules.OTP_DIGITS}-digit code.`);
  }
  requireAllowedCountry(digits);
  const row = await MessagingApiOtps.findOne({ id: requestId, phone_key: rules.phoneKey(digits), test: isTestKey(apiKey) ? true : { $ne: true } }, { _id: 0 }).lean();
  const check = rules.checkVerify(row, now);
  if (!check.ok) {
    if (check.expire) await MessagingApiOtps.updateOne({ id: requestId, status: 'pending' }, { $set: { status: 'expired', code_hash: '' } });
    if (check.fail) await MessagingApiOtps.updateOne({ id: requestId, status: 'pending' }, { $set: { status: 'failed', code_hash: '' } });
    throw new ApiError(check.status, check.code, check.message);
  }
  // One conditional increment per try: parallel guesses cannot exceed the limit.
  const tried = await MessagingApiOtps.findOneAndUpdate(
    { id: requestId, status: 'pending', attempts: { $lt: rules.OTP_MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { new: true, projection: { _id: 0 } },
  ).lean();
  if (!tried) throw new ApiError(429, 'OTP_TOO_MANY_ATTEMPTS', 'Too many wrong tries. Request a new code.');
  if (rules.codesMatch(tried.code_hash, rules.hashCode({ tenantId: tenant.id, requestId, digits, code }))) {
    const done = await MessagingApiOtps.updateOne({ id: requestId, status: 'pending' }, { $set: { status: 'verified', verified_at: now, code_hash: '' } });
    if ((done.modifiedCount ?? done.nModified ?? 0) === 1) return isTestKey(apiKey) ? { verified: true, test: true } : { verified: true };
    throw new ApiError(404, 'OTP_NOT_FOUND', 'No pending code for this request.');
  }
  const left = Math.max(0, rules.OTP_MAX_ATTEMPTS - tried.attempts);
  if (left === 0) await MessagingApiOtps.updateOne({ id: requestId, status: 'pending' }, { $set: { status: 'failed', code_hash: '' } });
  throw new ApiError(400, 'OTP_INCORRECT', 'That code is not correct.', { attempts_left: left });
}

/** POST /api/v1/notifications { to, template, language?, parameters?, phone_number_id? } */
async function sendNotification({ tenant, apiKey, body, now = new Date() }) {
  const digits = rules.normalisePhone(body?.to);
  if (!digits) throw new ApiError(400, 'INVALID_PHONE', 'to must be the full number with country code, for example 919876543210.');
  const parameters = rules.cleanParameters(body?.parameters);
  requireAllowedCountry(digits);
  const sender = await senderFor(tenant, body?.phone_number_id);
  await requireWorkspaceMaySend(tenant);
  const template = await templateRow(sender, body?.template, body?.language, 'notification');
  const key = rules.phoneKey(digits);

  const record = await consent.getConsent({ phone: digits });
  if (record && record.status === 'opted_out') {
    await logSend({ apiKeyId: apiKey.id, type: 'notification', template: template.name, digits, status: 'refused', reason: 'RECIPIENT_OPTED_OUT', test: isTestKey(apiKey) });
    const stopped = new ApiError(403, 'RECIPIENT_OPTED_OUT', 'This number asked us to stop. Nothing was sent.');
    stopped.logged = true;
    throw stopped;
  }
  if (isTestKey(apiKey)) {
    await logSend({ apiKeyId: apiKey.id, type: 'notification', template: template.name, digits, status: 'sent', test: true });
    return { status: 'accepted', message_id: `test_${crypto.randomBytes(12).toString('hex')}`, test: true };
  }
  const giveBack = await claimSend({ type: 'notification', key, now, dailyLimit: rules.NOTIFICATION_DAILY_LIMIT_PER_NUMBER, planLimit: planLimitOf(tenant) });
  try {
    const waMsgId = await postTemplate(sender, digits, template, parameters.length ? [{ type: 'body', parameters: parameters.map((text) => ({ type: 'text', text })) }] : []);
    await logSend({ apiKeyId: apiKey.id, type: 'notification', template: template.name, digits, status: 'sent', waMsgId });
    usageAlerts.afterSend(tenant.id); // not awaited: never slows or fails the send
    return { status: 'sent', message_id: waMsgId };
  } catch (error) {
    if (error.refused) await giveBack();
    await logSend({ apiKeyId: apiKey.id, type: 'notification', template: template.name, digits, status: 'failed', reason: error.code || 'ERROR', detail: detailOf(error) });
    error.logged = true;
    throw error;
  }
}

module.exports = { sendOtp: withRefusalLog('otp', sendOtp), verifyOtp, sendNotification: withRefusalLog('notification', sendNotification), senderFor, postTemplate };
