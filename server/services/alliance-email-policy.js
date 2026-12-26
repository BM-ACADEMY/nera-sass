// Send rules for AllianceOS campaign email (#522):
// - keyword unsubscribe in replies
// - signed one-click unsubscribe links (RFC 8058)
// - suppression list re-checked right before each send
// - business hours (IST) and a minimum gap between sends
const crypto = require('crypto');

const IST_OFFSET_MIN = 330;

// Whole-word unsubscribe keywords in the first lines of a reply.
const UNSUBSCRIBE_RE = /\b(unsubscribe|unsub|stop|remove me|opt[\s-]?out|do not (contact|email)|don'?t (contact|email))\b/i;

function isUnsubscribeReply(text) {
  const head = String(text || '').split(/\r?\n/).slice(0, 3).join(' ').trim();
  if (!head || head.length > 300) return false;
  return UNSUBSCRIBE_RE.test(head);
}

function unsubscribeSecret() {
  return process.env.ALLIANCE_UNSUBSCRIBE_SECRET || process.env.JWT_SECRET || '';
}

function signUnsubscribeToken(prospectId) {
  const secret = unsubscribeSecret();
  if (!secret || prospectId == null) return null;
  const payload = String(prospectId);
  const mac = crypto.createHmac('sha256', secret).update(`alliance-unsub:${payload}`).digest('base64url').slice(0, 32);
  return `${payload}.${mac}`;
}

// Returns the prospect id, or null when the token is missing, forged or the secret is unset.
function verifyUnsubscribeToken(token) {
  const secret = unsubscribeSecret();
  const [payload, mac] = String(token || '').split('.');
  if (!secret || !/^\d+$/.test(payload || '') || !mac) return null;
  const expected = signUnsubscribeToken(payload).split('.')[1];
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return Number(payload);
}

function unsubscribeUrl(prospectId) {
  const base = String(process.env.PUBLIC_API_URL || '').replace(/\/+$/, '');
  const token = signUnsubscribeToken(prospectId);
  if (!base || !token) return null;
  return `${base}/api/public/alliance/unsubscribe?t=${encodeURIComponent(token)}`;
}

// "10-18" -> { start: 10, end: 18 }. Days: 1=Mon .. 7=Sun, default Mon-Sat.
function businessWindow() {
  const [start, end] = String(process.env.ALLIANCE_EMAIL_HOURS || '10-18').split('-').map(Number);
  const days = String(process.env.ALLIANCE_EMAIL_DAYS || '1,2,3,4,5,6').split(',').map(Number).filter(Boolean);
  return {
    start: Number.isFinite(start) ? start : 10,
    end: Number.isFinite(end) ? end : 18,
    days: days.length ? days : [1, 2, 3, 4, 5, 6],
  };
}

const toIst = (date) => new Date(date.getTime() + IST_OFFSET_MIN * 60000);
const fromIst = (ist) => new Date(ist.getTime() - IST_OFFSET_MIN * 60000);
const istDay = (ist) => ist.getUTCDay() || 7;

function isWithinBusinessHours(date = new Date()) {
  const { start, end, days } = businessWindow();
  const ist = toIst(date);
  const hour = ist.getUTCHours() + ist.getUTCMinutes() / 60;
  return days.includes(istDay(ist)) && hour >= start && hour < end;
}

// The next moment (UTC Date) that is inside business hours; `date` itself if already inside.
function nextBusinessSlot(date = new Date()) {
  if (isWithinBusinessHours(date)) return date;
  const { start, days } = businessWindow();
  const ist = toIst(date);
  for (let add = 0; add <= 8; add += 1) {
    const day = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + add, start, 0, 0));
    if (day > ist && days.includes(istDay(day))) return fromIst(day);
  }
  return new Date(date.getTime() + 24 * 3600 * 1000);
}

function minGapMs() {
  const seconds = Number(process.env.ALLIANCE_EMAIL_MIN_GAP_SECONDS);
  return (Number.isFinite(seconds) && seconds >= 0 ? seconds : 90) * 1000;
}

// Suppression list match by email (case-insensitive) or phone.
async function isOnSuppressionList(AllianceSuppression, { email, phone }) {
  const or = [];
  if (email) or.push({ email: new RegExp(`^${String(email).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  if (phone) or.push({ phone: String(phone) });
  if (!or.length) return false;
  return Boolean(await AllianceSuppression.exists({ $or: or }));
}

module.exports = {
  isUnsubscribeReply,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
  unsubscribeUrl,
  isWithinBusinessHours,
  nextBusinessSlot,
  minGapMs,
  isOnSuppressionList,
};
