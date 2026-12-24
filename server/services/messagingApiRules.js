/**
 * Pure rules of the Messaging API (OTP and notifications): no database, no
 * network. services/messagingApiSend.js applies them.
 */
const crypto = require('crypto');

const OTP_DIGITS = 6;
// OTP numbers are settings (otpLimits.js, api_* keys; the plan numbers by
// default: 5 minutes, 3 tries, 30 s, 10 per phone per day). Read live, so a
// change by staff applies without a release.
const otpLimits = require('./otpLimits');
const live = () => otpLimits.cachedSettings();
const otpTtlSeconds = () => live().api_expiry_minutes * 60;
const otpMaxAttempts = () => live().api_max_attempts;
const otpResendSeconds = () => live().api_resend_seconds;
const otpDailyLimit = () => live().api_per_phone_day;
const NOTIFICATION_DAILY_LIMIT_PER_NUMBER = 10;
const MAX_PARAMS = 10;
const MAX_PARAM_LENGTH = 1024;

class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

/** International number as digits (country code included), 11 to 15 digits, or null. */
function normalisePhone(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const digits = String(value).replace(/[\s()+-]/g, '');
  return /^[1-9]\d{10,14}$/.test(digits) ? digits : null;
}

// The whole number (country code included) keys the per-number limits and the
// code rows, so numbers in different countries never share a limit.
const phoneKey = (digits) => String(digits);

// Countries the Messaging API may send to (MESSAGING_API_COUNTRY_CODES,
// comma-separated, default India only), so the API cannot be used to pump
// paid messages to expensive numbers abroad.
const allowedCountryCodes = () => String(process.env.MESSAGING_API_COUNTRY_CODES || '91')
  .split(',').map((c) => c.replace(/\D/g, '')).filter(Boolean);
const countryAllowed = (digits, codes = allowedCountryCodes()) => codes.some((c) => String(digits).startsWith(c) && String(digits).length - c.length >= 8);

// India time is UTC+05:30 all year: the day the daily limits count.
const indiaDay = (now = new Date()) => new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
const maskPhone = (digits) => `${'*'.repeat(Math.max(0, String(digits).length - 4))}${String(digits).slice(-4)}`;

const generateCode = () => String(crypto.randomInt(0, 10 ** OTP_DIGITS)).padStart(OTP_DIGITS, '0');
// Keyed with the server secret: a six-digit code has only a million values,
// so a plain hash could be reversed from a copy of the database.
function hashCode({ tenantId, requestId, digits, code, secret = process.env.JWT_SECRET }) {
  if (!secret) throw new ApiError(500, 'SERVER_CONFIG', 'Server is not configured.');
  return crypto.createHmac('sha256', secret).update(`messaging-api-otp:${tenantId}:${requestId}:${digits}:${code}`).digest('hex');
}

function codesMatch(expectedHash, givenHash) {
  const a = Buffer.from(String(expectedHash), 'hex');
  const b = Buffer.from(String(givenHash), 'hex');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

/** 'authentication' templates may carry an OTP; 'utility' templates may carry a notification. Nothing else. */
function templateAllowed(row, purpose) {
  if (!row) return { ok: false, code: 'TEMPLATE_NOT_FOUND', message: 'No approved template with that name was found for the sending number.' };
  if (String(row.status || '').toUpperCase() !== 'APPROVED') return { ok: false, code: 'TEMPLATE_NOT_APPROVED', message: 'That template is not approved by Meta yet.' };
  const category = String(row.category || '').toUpperCase();
  const needed = purpose === 'otp' ? 'AUTHENTICATION' : 'UTILITY';
  if (category !== needed) {
    return { ok: false, code: 'TEMPLATE_NOT_ALLOWED', message: purpose === 'otp' ? 'Codes can only be sent with an approved authentication template.' : 'Notifications can only be sent with an approved utility template. Marketing templates are refused.' };
  }
  return { ok: true };
}

/** Body parameters for a notification: up to 10 short strings; line breaks and runs of spaces are flattened (Meta refuses them). */
function cleanParameters(input) {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input) || input.length > MAX_PARAMS) throw new ApiError(400, 'INVALID_PARAMETERS', `parameters must be a list of at most ${MAX_PARAMS} text values.`);
  return input.map((value) => {
    if (typeof value !== 'string' && typeof value !== 'number') throw new ApiError(400, 'INVALID_PARAMETERS', 'Each parameter must be text or a number.');
    const text = String(value).replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim();
    if (!text || text.length > MAX_PARAM_LENGTH) throw new ApiError(400, 'INVALID_PARAMETERS', `Each parameter must be 1 to ${MAX_PARAM_LENGTH} characters.`);
    return text;
  });
}

/** What a verify attempt does, given the stored code row (pure). */
function checkVerify(row, now = new Date()) {
  if (!row || row.status !== 'pending') return { ok: false, status: 404, code: 'OTP_NOT_FOUND', message: 'No pending code for this request.' };
  if (new Date(row.expires_at) <= now) return { ok: false, status: 410, code: 'OTP_EXPIRED', message: 'This code has expired. Request a new one.', expire: true };
  if (Number(row.attempts) >= otpMaxAttempts()) return { ok: false, status: 429, code: 'OTP_TOO_MANY_ATTEMPTS', message: 'Too many wrong tries. Request a new code.', fail: true };
  return { ok: true };
}

/** Seconds left before another code may be sent to the same number (0 = allowed). */
function resendWait(lastSentAt, now = new Date()) {
  if (!lastSentAt) return 0;
  const left = otpResendSeconds() - Math.floor((now.getTime() - new Date(lastSentAt).getTime()) / 1000);
  return left > 0 ? left : 0;
}

// Plain-words reasons for the delivery log (the code is kept next to the words).
const REASON_TEXT = {
  RECIPIENT_OPTED_OUT: 'The number asked us to stop (STOP). Nothing was sent.',
  DAILY_LIMIT: 'This number reached its daily limit.',
  RESEND_TOO_SOON: 'A code was sent to this number too recently.',
  COUNTRY_NOT_ALLOWED: 'Only Indian numbers are allowed for now.',
  TEMPLATE_NOT_FOUND: 'No approved template with that name for the sending number.',
  TEMPLATE_NOT_APPROVED: 'The template is not approved by Meta yet.',
  TEMPLATE_NOT_ALLOWED: 'The template category is not allowed for this kind of message.',
  INVALID_TEMPLATE: 'The template name is not valid.',
  INVALID_PARAMETERS: 'The template parameters are not valid.',
  SEND_BLOCKED: 'This workspace cannot send messages right now.',
  WHATSAPP_NOT_CONNECTED: 'No connected WhatsApp number matches the approved sending numbers.',
  WHATSAPP_NOT_VERIFIED: 'The sending number is not verified yet.',
  SEND_FAILED: 'WhatsApp could not deliver the message.',
  DELIVERY_FAILED: 'WhatsApp accepted the message but could not deliver it (for example the number is not on WhatsApp).',
  ERROR: 'The send failed.',
};
const reasonText = (code) => (code ? (REASON_TEXT[code] || 'The send was refused.') : null);

/** Start of the current India day (UTC+5:30), as a Date. */
function startOfIndiaDay(now = new Date()) {
  const offset = 330 * 60 * 1000;
  const local = new Date(now.getTime() + offset);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - offset);
}


// Messaging API plans: messages a month (OTPs and notifications together).
// Customers pay Meta directly for each message; Getnera adds no markup.
const API_PLANS = Object.freeze({
  starter: Object.freeze({ code: 'starter', name: 'Starter', price_inr: 299, messages_month: 10000 }),
  growth: Object.freeze({ code: 'growth', name: 'Growth', price_inr: 799, messages_month: 30000 }),
  scale: Object.freeze({ code: 'scale', name: 'Scale', price_inr: 1999, messages_month: 100000 }),
});
// OTPs a month included with the main Getnera plan (plans.code).
const INCLUDED_OTPS = Object.freeze({ desk: 0, whatsapp: 1000, complete: 5000 });

// India-time month (YYYY-MM) that the monthly usage counts.
const indiaMonth = (now = new Date()) => indiaDay(now).slice(0, 7);

/** What a workspace has used this month against its plans (pure). */
function usageSummary({ row, month, apiPlanCode = null, basePlanCode = null }) {
  const n = (v) => Math.max(0, Number(v) || 0);
  const otp = n(row?.otp);
  const notification = n(row?.notification);
  const plan = API_PLANS[apiPlanCode] || null;
  const includedOtps = Object.prototype.hasOwnProperty.call(INCLUDED_OTPS, basePlanCode) ? INCLUDED_OTPS[basePlanCode] : 0;
  const total = otp + notification;
  return {
    month,
    used: { otp, notification, total },
    plan: plan ? { code: plan.code, name: plan.name, price_inr: plan.price_inr, messages_month: plan.messages_month } : null,
    messages_left: plan ? Math.max(0, plan.messages_month - total) : null,
    included_otps: includedOtps,
    included_otps_left: Math.max(0, includedOtps - otp),
  };
}

module.exports = {
  API_PLANS, INCLUDED_OTPS, indiaMonth, usageSummary,
  OTP_DIGITS, NOTIFICATION_DAILY_LIMIT_PER_NUMBER,
  // Live setting values (otpLimits.js), read each time.
  get OTP_TTL_SECONDS() { return otpTtlSeconds(); },
  get OTP_MAX_ATTEMPTS() { return otpMaxAttempts(); },
  get OTP_RESEND_SECONDS() { return otpResendSeconds(); },
  get OTP_DAILY_LIMIT_PER_NUMBER() { return otpDailyLimit(); },
  ApiError, normalisePhone, phoneKey, allowedCountryCodes, countryAllowed, indiaDay, maskPhone, generateCode, hashCode, codesMatch, templateAllowed, cleanParameters, checkVerify, resendWait, startOfIndiaDay, reasonText,
};
