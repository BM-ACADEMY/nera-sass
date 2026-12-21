/**
 * Public OTP demo for getnera.in (#518): a visitor gets one WhatsApp code on
 * their own phone and types it back.
 *   POST /api/public/otp-demo/send   { phone, opt_in: true }
 *   POST /api/public/otp-demo/verify { phone, code }
 *
 * Rules: opt-in tick-box required (wording stored), India numbers only, one
 * code per number per India-time day (unique index), per-connection rate limit,
 * a daily cap for the whole demo, and the OTP limits of #651 (otpLimits.js:
 * per number, per IP, whole system, code expiry, wrong-code block). Sent from the
 * Getnera platform number with the approved AUTHENTICATION template, never
 * from +91 78269 97187. Off unless OTP_DEMO_ENABLED=true.
 */
const crypto = require('crypto');
const express = require('express');
const { rateLimit } = require('../utils/rateLimit');
const { OtpDemoSends } = require('../models');
const { runAsSystem } = require('../services/tenantContext');
const whatsappOtp = require('../services/whatsappOtp');
const platformInbox = require('../services/platformInbox');
const otpLimits = require('../services/otpLimits');

// Tries for one demo code. Separate from the wrong-code block on the number
// (otpLimits wrong_attempts / block_minutes), which counts across codes.
const MAX_ATTEMPTS = 5;

const router = express.Router();
const sys = (fn) => runAsSystem(fn, 'otp-demo');

const OPT_IN_TEXT = 'I agree that Getnera (Afra Ventures) may send me one verification code on WhatsApp for this demo.';
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'];
// Meta phone_number_id of +91 78269 97187 (AFRA Ventures): never a sender here.
// Extra ids can be added without a release: OTP_FORBIDDEN_SENDER_IDS=id1,id2.
const forbiddenSenderIds = () => [...new Set(['1437780719414090', ...String(process.env.OTP_FORBIDDEN_SENDER_IDS || '').split(',').map((v) => v.trim()).filter(Boolean)])];

function cleanUtm(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  for (const k of UTM_KEYS) {
    const v = String(raw[k] ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

const isEnabled = () => String(process.env.OTP_DEMO_ENABLED || '').toLowerCase() === 'true';
const dailyCap = () => Number(process.env.OTP_DEMO_DAILY_CAP || 100);
const secret = () => process.env.OTP_DEMO_SECRET || process.env.JWT_SECRET || '';
const keyed = (kind, value) => crypto.createHmac('sha256', secret()).update(`otp-demo:${kind}:${value}`).digest('hex');
const sameHash = (a, b) => {
  const x = Buffer.from(String(a || ''), 'hex');
  const y = Buffer.from(String(b || ''), 'hex');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
};

const sendLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, message: 'Too many tries from this connection. Please try again later.' });
const verifyLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: 'Too many tries from this connection. Please try again later.' });

function indiaNumber(value) {
  const n = whatsappOtp.normalizeNumber(value);
  return n && /^91[6-9]\d{9}$/.test(n) ? n : null;
}

function senderAllowed() {
  // Refuse if the platform number is the AFRA support number (Kamar's rule).
  const id = String(platformInbox.platformPhoneId() || '');
  return id !== '' && !forbiddenSenderIds().includes(id);
}

router.use(express.json({ limit: '4kb' }));

router.get('/status', (req, res) => res.json({ enabled: isEnabled() && whatsappOtp.available() }));

router.post('/send', sendLimit, async (req, res) => {
  if (req.body?.website) return res.status(200).json({ ok: true }); // honeypot
  if (!isEnabled() || !whatsappOtp.available() || !secret() || !senderAllowed()) {
    return res.status(503).json({ error: 'The demo is not open right now.', code: 'DEMO_OFF' });
  }
  if (req.body?.opt_in !== true) return res.status(400).json({ error: 'Please tick the box to get the code.', field: 'opt_in' });
  const to = indiaNumber(req.body?.phone);
  if (!to) return res.status(400).json({ error: 'Please enter a 10-digit Indian mobile number.', field: 'phone' });

  const day = whatsappOtp.indiaDay();
  const sentToday = await sys(() => OtpDemoSends.countDocuments({ day }));
  if (sentToday >= dailyCap()) return res.status(429).json({ error: 'Today’s demo codes are used up. Please try again tomorrow.', code: 'DEMO_DAILY_CAP' });

  let slot;
  try {
    slot = await otpLimits.take({ phone: to, ip: req.ip, kind: 'demo' });
  } catch (error) {
    if (error instanceof otpLimits.OtpLimitError) return res.status(error.status).json({ error: error.message, code: error.code, ...error.extra });
    throw error;
  }
  const CODE_MINUTES = slot.settings.expiry_minutes;

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const phoneHash = keyed('phone', to);
  const utm = cleanUtm(req.body?.utm);
  const now = new Date();
  let row;
  try {
    row = await sys(() => OtpDemoSends.create({
      phone_hash: phoneHash,
      phone_masked: whatsappOtp.maskNumber(to),
      day,
      code_hash: keyed('code', `${phoneHash}:${code}`),
      expires_at: new Date(now.getTime() + CODE_MINUTES * 60000),
      ...(utm ? { utm } : {}),
      opt_in: true,
      opt_in_text: OPT_IN_TEXT,
      opt_in_at: now,
    }));
  } catch (error) {
    await slot.giveBack();
    if (error.code === 11000) return res.status(429).json({ error: 'This number already got its demo code today. Try again tomorrow.', code: 'ONE_PER_DAY' });
    console.error('[otp-demo] save failed:', error.message);
    return res.status(500).json({ error: 'Could not start the demo. Please try again.' });
  }

  try {
    const sent = await platformInbox.sendAuthCode({ to, payload: whatsappOtp.authTemplatePayload(code) });
    await sys(() => OtpDemoSends.updateOne({ id: row.id }, { $set: { wa_message_id: sent.wa_message_id } }));
    return res.status(201).json({ ok: true, sent_to: whatsappOtp.maskNumber(to), expires_in: CODE_MINUTES * 60 });
  } catch (error) {
    // The reason comes from Meta and never contains the code.
    console.error('[otp-demo] not sent:', error.message);
    // Meta refused (nothing went out): give the day's send back.
    if (error.refused) {
      await sys(() => OtpDemoSends.deleteOne({ id: row.id }));
      await slot.giveBack();
    }
    return res.status(502).json({ error: 'The WhatsApp code could not be sent. Check the number has WhatsApp and try again.', code: 'SEND_FAILED' });
  }
});

router.post('/verify', verifyLimit, async (req, res) => {
  if (!isEnabled() || !secret()) return res.status(503).json({ error: 'The demo is not open right now.', code: 'DEMO_OFF' });
  const to = indiaNumber(req.body?.phone);
  const code = String(req.body?.code || '').replace(/\D/g, '');
  if (!to || code.length !== 6) return res.status(400).json({ error: 'Enter the 6-digit code from WhatsApp.' });
  try {
    await otpLimits.assertNotBlocked(to);
  } catch (error) {
    if (error instanceof otpLimits.OtpLimitError) return res.status(error.status).json({ error: error.message, code: error.code, ...error.extra });
    throw error;
  }
  const phoneHash = keyed('phone', to);
  const row = await sys(() => OtpDemoSends.findOneAndUpdate(
    { phone_hash: phoneHash, day: whatsappOtp.indiaDay(), verified_at: null, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { new: true },
  ).lean());
  if (!row) return res.status(400).json({ error: 'No active code for this number. Request a new one tomorrow.', code: 'NO_CODE' });
  if (new Date(row.expires_at) < new Date()) return res.status(400).json({ error: 'This code has expired.', code: 'EXPIRED' });
  if (!sameHash(row.code_hash, keyed('code', `${phoneHash}:${code}`))) {
    await otpLimits.recordWrong(to);
    const left = MAX_ATTEMPTS - row.attempts;
    return res.status(400).json({ error: left > 0 ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Wrong code. No tries left.', code: 'WRONG_CODE' });
  }
  await sys(() => OtpDemoSends.updateOne({ id: row.id }, { $set: { verified_at: new Date() } }));
  await otpLimits.clearWrong(to);
  return res.json({ ok: true, verified: true });
});

module.exports = router;
module.exports.OPT_IN_TEXT = OPT_IN_TEXT;
module.exports.indiaNumber = indiaNumber;
