/**
 * The switch for the Getnera Messaging API (OTP, notifications).
 *
 * Off by default for every workspace. Only founder staff turn it on, per
 * workspace, and each workspace has its own list of approved sending numbers
 * (WhatsApp phone number ids). A number that is not on the list can never send
 * through the API, even for a workspace that is switched on. This keeps the
 * first release to Afra's own number and test numbers until Meta's App Review
 * is approved and outside customers are let in on purpose.
 *
 * Stored on the tenant as `messaging_api`:
 *   { enabled, approved_phone_number_ids: [...], api_plan, api_plan_until,
 *     api_plan_periods, api_plan_granted_at, changed_at, changed_by }
 * api_plan is starter | growth | scale (messagingApiRules.API_PLANS) or null.
 */
const MAX_NUMBERS = 20;
const API_PLAN_CODES = ['starter', 'growth', 'scale'];
const cleanPlan = (value) => (API_PLAN_CODES.includes(value) ? value : null);

// api_plan_until: set when the plan was paid online (Razorpay, 30 days a
// payment) or granted by staff for a number of days (api_plan_granted_at says
// when). A plan staff picked in the settings has none and does not lapse.
// A lapsed plan is never active again by itself: api_plan is null, and
// last_api_plan / last_api_plan_until only say what ended and when, so the
// panel can tell "expired" from "never bought".
function settingsOf(tenant, now = new Date()) {
  const raw = tenant && tenant.messaging_api;
  const ids = raw && Array.isArray(raw.approved_phone_number_ids) ? raw.approved_phone_number_ids.map(String) : [];
  const until = raw && raw.api_plan_until ? new Date(raw.api_plan_until) : null;
  const lapsed = Boolean(until && !Number.isNaN(until.getTime()) && until <= now);
  const lastPlan = lapsed ? cleanPlan(raw.api_plan) : null;
  return {
    enabled: Boolean(raw && raw.enabled === true),
    approved_phone_number_ids: ids,
    api_plan: lapsed ? null : cleanPlan(raw && raw.api_plan),
    api_plan_until: until && !Number.isNaN(until.getTime()) ? until : null,
    // What was paid for the running plan (billing/paidPeriods.js).
    ...(!lapsed && raw && Array.isArray(raw.api_plan_periods) && raw.api_plan_periods.length ? { api_plan_periods: raw.api_plan_periods } : {}),
    ...(lastPlan ? { last_api_plan: lastPlan, last_api_plan_until: until } : {}),
  };
}

const isEnabled = (tenant) => settingsOf(tenant).enabled;

/** True only when the workspace is switched on AND this number is on its list. */
function senderApproved(tenant, phoneNumberId) {
  const settings = settingsOf(tenant);
  const id = String(phoneNumberId || '').trim();
  return settings.enabled && id !== '' && settings.approved_phone_number_ids.includes(id);
}

/** For the send endpoints: throws a 403 unless the sending number is approved. */
function assertSenderApproved(tenant, phoneNumberId) {
  if (senderApproved(tenant, phoneNumberId)) return;
  const error = new Error('This sending number is not approved for the Messaging API.');
  error.status = 403;
  error.code = 'SENDER_NOT_APPROVED';
  throw error;
}

/** Cleans what staff send: a real boolean and up to 20 distinct numeric phone number ids. */
function sanitizeSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const seen = new Set();
  const ids = [];
  for (const value of Array.isArray(input.approved_phone_number_ids) ? input.approved_phone_number_ids : []) {
    const id = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
    if (/^\d{5,30}$/.test(id) && !seen.has(id)) { seen.add(id); ids.push(id); }
    if (ids.length >= MAX_NUMBERS) break;
  }
  return { enabled: input.enabled === true, approved_phone_number_ids: ids, api_plan: cleanPlan(input.api_plan) };
}

/** Express middleware for /api/v1 routes after the key check (req.tenant is set). */
function requireMessagingApi(req, res, next) {
  if (isEnabled(req.tenant)) return next();
  return res.status(403).json({ error: 'The Messaging API is not enabled for this workspace.', code: 'MESSAGING_API_NOT_ENABLED' });
}

module.exports = { API_PLAN_CODES, MAX_NUMBERS, settingsOf, isEnabled, senderApproved, assertSenderApproved, sanitizeSettings, requireMessagingApi };
