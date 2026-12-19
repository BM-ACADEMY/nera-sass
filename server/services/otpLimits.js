/**
 * OTP limits for WhatsApp codes sent from the Getnera platform number
 * (two-step sign-in and setup codes, services/whatsappOtp.js, and the public
 * demo, routes/publicOtpDemo.js). Kamar's numbers of 18 Dec (#651):
 *
 *   per_phone_hour   3    codes to one number in an hour
 *   per_phone_day    5    codes to one number in a day (India time)
 *   resend_seconds   60   wait before another code to the same number
 *   expiry_minutes   5    how long a code works
 *   wrong_attempts   5    wrong codes for one number, then it is blocked
 *   block_minutes    30   how long that block lasts
 *   per_ip_hour      10   codes asked for from one IP in an hour
 *   per_ip_day       30   codes asked for from one IP in a day
 *   system_day       500  codes for the whole system in a day; then sending
 *                         stops and staff are alerted (support@getnera.in,
 *                         or OTP_ALERT_EMAIL)
 *
 * Messaging API OTPs (customers' own numbers) have their own settings, the
 * plan numbers: api_expiry_minutes 5, api_max_attempts 3,
 * api_resend_seconds 30, api_per_phone_day 10 (messagingApiRules.js).
 *
 * Every number is a setting (collection otp_limit_settings, admin
 * GET/PUT /api/admin/otp-limits), so staff change it without a release.
 * Changes apply within SETTINGS_CACHE_MS.
 *
 * A send is counted BEFORE the code goes out: the event row is written first
 * and the counts are read after, so parallel requests cannot all slip under a
 * limit (one that pushes a count over the limit removes its own row and is
 * refused). giveBack() removes the row when nothing was sent.
 * Numbers and IPs are stored only as keyed hashes.
 */
const crypto = require('crypto');
const { OtpLimitSettings, OtpSendEvents, OtpPhoneBlocks } = require('../models');
const { runAsSystem } = require('./tenantContext');

const sys = (fn) => runAsSystem(fn, 'otp-limits');

// Kamar's numbers. A server can start from other values with
// OTP_LIMIT_<NAME> (for example OTP_LIMIT_SYSTEM_DAY=800); a value saved by
// staff in otp_limit_settings always wins.
const KAMAR_DEFAULTS = Object.freeze({
  per_phone_hour: 3,
  per_phone_day: 5,
  resend_seconds: 60,
  expiry_minutes: 5,
  wrong_attempts: 5,
  block_minutes: 30,
  per_ip_hour: 10,
  per_ip_day: 30,
  system_day: 500,
  // Messaging API OTPs that customers send from their own number (the plan
  // numbers, Kamar 19 Dec). Separate from the login limits above.
  api_expiry_minutes: 5,
  api_max_attempts: 3,
  api_resend_seconds: 30,
  api_per_phone_day: 10,
});
// Smallest and largest value staff may set for each limit.
const RANGES = Object.freeze({
  per_phone_hour: [1, 100],
  per_phone_day: [1, 500],
  resend_seconds: [0, 3600],
  expiry_minutes: [1, 60],
  wrong_attempts: [1, 50],
  block_minutes: [1, 1440],
  per_ip_hour: [1, 10000],
  per_ip_day: [1, 100000],
  system_day: [1, 1000000],
  api_expiry_minutes: [1, 60],
  api_max_attempts: [1, 20],
  api_resend_seconds: [0, 3600],
  api_per_phone_day: [1, 1000],
});
const LABELS = Object.freeze({
  per_phone_hour: 'Codes to one phone number per hour',
  per_phone_day: 'Codes to one phone number per day',
  resend_seconds: 'Seconds to wait before a new code to the same number',
  expiry_minutes: 'Minutes a code stays valid',
  wrong_attempts: 'Wrong codes before the number is blocked',
  block_minutes: 'Minutes a number stays blocked',
  per_ip_hour: 'Codes asked for from one IP per hour',
  per_ip_day: 'Codes asked for from one IP per day',
  system_day: 'Codes for the whole system per day (then sending stops and staff are alerted)',
  api_expiry_minutes: 'Messaging API: minutes a code stays valid',
  api_max_attempts: 'Messaging API: wrong tries per code',
  api_resend_seconds: 'Messaging API: seconds before a new code to the same number',
  api_per_phone_day: 'Messaging API: codes to one phone number per day',
});
function defaults() {
  const out = {};
  for (const [key, v] of Object.entries(KAMAR_DEFAULTS)) {
    const env = Number(process.env[`OTP_LIMIT_${key.toUpperCase()}`]);
    const [min, max] = RANGES[key];
    out[key] = Number.isInteger(env) && env >= min && env <= max ? env : v;
  }
  return Object.freeze(out);
}
const ALERT_MARK = 'system_cap_alert_day';
const SETTINGS_CACHE_MS = 15 * 1000;
const HOUR = 60 * 60 * 1000;

class OtpLimitError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

// India time is UTC+05:30 all year.
function startOfIndiaDay(now = new Date()) {
  const offset = 330 * 60 * 1000;
  const local = new Date(now.getTime() + offset);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - offset);
}
const indiaDayNumber = (now = new Date()) => Number(new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10).replace(/-/g, ''));

// No built-in fallback: the server already refuses to start without JWT_SECRET.
function secret() {
  const value = process.env.OTP_LIMIT_SECRET || process.env.JWT_SECRET;
  if (!value) throw new Error('OTP limits need OTP_LIMIT_SECRET or JWT_SECRET');
  return value;
}
const keyed = (kind, value) => crypto.createHmac('sha256', secret()).update(`otp-limits:${kind}:${value}`).digest('hex');
const phoneKey = (digits) => keyed('phone', String(digits || '').replace(/\D/g, ''));
const ipKey = (ip) => (ip ? keyed('ip', String(ip).replace(/^::ffff:/, '')) : null);

// ── Settings ─────────────────────────────────────────────
let cache = null;
let cacheAt = 0;

async function getSettings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cacheAt < SETTINGS_CACHE_MS) return cache;
  const rows = await sys(() => OtpLimitSettings.find({ key: { $in: Object.keys(KAMAR_DEFAULTS) } }, { _id: 0, key: 1, value: 1 }).lean());
  const out = { ...defaults() };
  for (const r of rows) {
    const [min, max] = RANGES[r.key];
    const v = Number(r.value);
    if (Number.isInteger(v) && v >= min && v <= max) out[r.key] = v;
  }
  cache = Object.freeze(out);
  cacheAt = Date.now();
  return cache;
}

function clearCache() { cache = null; cacheAt = 0; }

// The last settings read (or the defaults), for code that cannot wait.
const cachedSettings = () => cache || defaults();

/** Checks and saves a change from staff: { key: wholeNumber, ... }. Unknown keys or bad values throw 400. */
async function updateSettings(patch, { by = null } = {}) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new OtpLimitError(400, 'INVALID_SETTINGS', 'Send the limits to change as { name: number }.');
  const keys = Object.keys(patch);
  if (!keys.length) throw new OtpLimitError(400, 'INVALID_SETTINGS', 'Nothing to change.');
  for (const key of keys) {
    if (!RANGES[key]) throw new OtpLimitError(400, 'UNKNOWN_SETTING', `Unknown OTP limit: ${key}.`);
    const v = Number(patch[key]);
    const [min, max] = RANGES[key];
    if (!Number.isInteger(v) || v < min || v > max) throw new OtpLimitError(400, 'INVALID_VALUE', `${key} must be a whole number from ${min} to ${max}.`);
  }
  for (const key of keys) {
    await sys(() => OtpLimitSettings.updateOne({ key }, { $set: { value: Number(patch[key]), updated_by: by, updated_at: new Date() } }, { upsert: true }));
  }
  clearCache();
  return getSettings({ fresh: true });
}

async function describeSettings() {
  const values = await getSettings({ fresh: true });
  const base = defaults();
  return Object.keys(KAMAR_DEFAULTS).map((key) => ({ key, label: LABELS[key], value: values[key], default: base[key], min: RANGES[key][0], max: RANGES[key][1] }));
}

// ── Phone block after wrong codes ────────────────────────
async function blockedFor(digits, now = new Date()) {
  const row = await sys(() => OtpPhoneBlocks.findOne({ phone_key: phoneKey(digits) }, { _id: 0, blocked_until: 1 }).lean());
  if (!row?.blocked_until) return 0;
  const left = Math.ceil((new Date(row.blocked_until).getTime() - now.getTime()) / 1000);
  return left > 0 ? left : 0;
}

async function assertNotBlocked(digits, now = new Date()) {
  const left = await blockedFor(digits, now);
  if (left > 0) {
    const minutes = Math.ceil(left / 60);
    throw new OtpLimitError(429, 'OTP_NUMBER_BLOCKED', `Too many wrong codes for this number. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, { retry_after_seconds: left });
  }
}

/** Counts one wrong code for this number; returns true when it blocked the number. */
async function recordWrong(digits, now = new Date()) {
  const { wrong_attempts: limit, block_minutes: minutes } = await getSettings();
  const key = phoneKey(digits);
  try {
    await sys(() => OtpPhoneBlocks.updateOne({ phone_key: key }, { $setOnInsert: { wrong: 0, blocked_until: null } }, { upsert: true }));
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  // A block that is over starts a fresh count.
  await sys(() => OtpPhoneBlocks.updateOne({ phone_key: key, blocked_until: { $ne: null, $lte: now } }, { $set: { wrong: 0, blocked_until: null } }));
  const row = await sys(() => OtpPhoneBlocks.findOneAndUpdate({ phone_key: key }, { $inc: { wrong: 1 }, $set: { updated_at: now } }, { new: true, projection: { _id: 0, wrong: 1 } }).lean());
  if (Number(row?.wrong || 0) < limit) return false;
  await sys(() => OtpPhoneBlocks.updateOne({ phone_key: key }, { $set: { wrong: 0, blocked_until: new Date(now.getTime() + minutes * 60000) } }));
  return true;
}

/** A correct code clears the wrong-code count for the number. */
async function clearWrong(digits) {
  await sys(() => OtpPhoneBlocks.updateOne({ phone_key: phoneKey(digits), blocked_until: null }, { $set: { wrong: 0 } }));
}

// ── System cap alert ─────────────────────────────────────
let alertHook = null;
function setAlertHook(fn) { alertHook = fn; }

async function alertSystemCap(cap, now) {
  const day = indiaDayNumber(now);
  // Once a day: the first request that marks today sends the alert.
  const marked = await sys(() => OtpLimitSettings.updateOne(
    { key: ALERT_MARK, $or: [{ value: null }, { value: { $lt: day } }] },
    { $set: { value: day, updated_at: now } },
  ));
  if ((marked.modifiedCount ?? 0) !== 1) {
    const exists = await sys(() => OtpLimitSettings.findOne({ key: ALERT_MARK }, { _id: 0 }).lean());
    if (exists) return false;
    try {
      await sys(() => OtpLimitSettings.create({ key: ALERT_MARK, value: day }));
    } catch (error) {
      if (error.code === 11000) return false;
      throw error;
    }
  }
  const text = `Getnera stopped sending WhatsApp OTP codes: the whole-system limit of ${cap} codes for today (India time) is reached. Codes start again after midnight, or raise system_day in Admin > OTP limits.`;
  console.error(`[otp-limits] ${text}`);
  try {
    if (alertHook) await alertHook({ cap, text });
    // Kamar, 19 Dec: the alert goes to support@getnera.in.
    const to = process.env.OTP_ALERT_EMAIL || 'support@getnera.in';
    if (to) await require('./notify').send({ to, subject: 'Getnera: daily OTP limit reached, sending stopped', text });
  } catch (error) {
    console.error('[otp-limits] alert not sent:', error.message);
  }
  return true;
}

// ── Taking a send ────────────────────────────────────────
/**
 * Takes one code send for `phone` (digits) asked for from `ip`.
 * Throws OtpLimitError (429) when any limit is reached; otherwise returns a
 * slot whose giveBack() undoes the count (call it when nothing was sent).
 */
async function take({ phone, ip = null, kind = null, now = new Date() }) {
  const s = await getSettings();
  await assertNotBlocked(phone, now);
  const pKey = phoneKey(phone);
  const iKey = ipKey(ip);
  const dayStart = startOfIndiaDay(now);
  const hourStart = new Date(now.getTime() - HOUR);

  // Resend gap: the newest earlier send to this number.
  const last = await sys(() => OtpSendEvents.findOne({ phone_key: pKey }, { _id: 0, at: 1 }).sort({ at: -1 }).lean());
  if (last) {
    const wait = Math.ceil((new Date(last.at).getTime() + s.resend_seconds * 1000 - now.getTime()) / 1000);
    if (wait > 0) throw new OtpLimitError(429, 'OTP_RESEND_WAIT', `Please wait ${wait} seconds before asking for a new code.`, { retry_after_seconds: wait });
  }

  const [row] = await sys(() => OtpSendEvents.create([{ phone_key: pKey, ip_key: iKey, kind, at: now }]));
  const giveBack = () => sys(() => OtpSendEvents.deleteOne({ id: row.id }));
  const count = (filter) => sys(() => OtpSendEvents.countDocuments(filter));
  const refuse = async (code, message, extra = {}) => {
    await giveBack();
    throw new OtpLimitError(429, code, message, extra);
  };
  // Counts include this send (rows up to and including it).
  const upTo = { $lte: now };
  // A parallel request to the same number that got in first wins the gap.
  if (await count({ phone_key: pKey, id: { $lt: row.id }, at: { $gt: new Date(now.getTime() - s.resend_seconds * 1000) } }) > 0) {
    await refuse('OTP_RESEND_WAIT', `Please wait ${s.resend_seconds} seconds before asking for a new code.`, { retry_after_seconds: s.resend_seconds });
  }
  if (await count({ at: { $gte: dayStart, ...upTo } }) > s.system_day) {
    await alertSystemCap(s.system_day, now);
    await refuse('OTP_SYSTEM_LIMIT', 'Verification codes are paused for today. Please try again later or use another method.');
  }
  if (await count({ phone_key: pKey, at: { $gt: hourStart, ...upTo } }) > s.per_phone_hour) {
    await refuse('OTP_PHONE_HOUR_LIMIT', `This number already got ${s.per_phone_hour} codes in the last hour. Try again later.`);
  }
  if (await count({ phone_key: pKey, at: { $gte: dayStart, ...upTo } }) > s.per_phone_day) {
    await refuse('OTP_PHONE_DAY_LIMIT', `This number already got ${s.per_phone_day} codes today. Try again tomorrow.`);
  }
  if (iKey) {
    if (await count({ ip_key: iKey, at: { $gt: hourStart, ...upTo } }) > s.per_ip_hour) {
      await refuse('OTP_IP_HOUR_LIMIT', 'Too many codes asked for from this connection in the last hour. Try again later.');
    }
    if (await count({ ip_key: iKey, at: { $gte: dayStart, ...upTo } }) > s.per_ip_day) {
      await refuse('OTP_IP_DAY_LIMIT', 'Too many codes asked for from this connection today. Try again tomorrow.');
    }
  }
  return { id: row.id, giveBack, settings: s };
}

module.exports = {
  KAMAR_DEFAULTS, RANGES, LABELS, OtpLimitError,
  getSettings, cachedSettings, updateSettings, describeSettings, clearCache,
  take, assertNotBlocked, blockedFor, recordWrong, clearWrong,
  setAlertHook, phoneKey, ipKey, startOfIndiaDay,
};
