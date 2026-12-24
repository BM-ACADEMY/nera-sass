/**
 * Public waitlist for getnera.in (#515): POST /api/public/waitlist.
 * No login. Until Meta approves the Messaging API (about 14-15 Dec), outside
 * businesses join this list instead of connecting. The opt-in tick-box is
 * required; the exact wording shown is stored with the sign-up.
 */
const express = require('express');
const { rateLimit } = require('../utils/rateLimit');
const { WaitlistSignups } = require('../models');
const { notifyStaff } = require('../services/realtime');

const router = express.Router();
const limit = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many sign-ups from this connection. Please try again later.' });

const SOURCES = ['google', 'instagram', 'facebook', 'whatsapp', 'friend', 'event', 'other'];
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'];
const OPT_IN_TEXT = 'I agree that Getnera (Afra Ventures) may contact me on WhatsApp, phone and email about Getnera.';
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

function cleanUtm(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  for (const k of UTM_KEYS) {
    const v = clean(raw[k], 120);
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

function validate(body = {}) {
  const errors = {};
  const name = clean(body.name, 80);
  const business = clean(body.business, 120);
  const email = clean(body.email, 160).toLowerCase();
  let phone = clean(body.phone, 20).replace(/[\s()-]/g, '');
  if (/^\d{10}$/.test(phone)) phone = `91${phone}`;
  phone = phone.replace(/^\+/, '');
  const source = clean(body.source, 20).toLowerCase();
  const sourceDetail = clean(body.source_detail, 120);
  if (name.length < 2) errors.name = 'Please enter your name.';
  if (business.length < 2) errors.business = 'Please enter your business name.';
  if (!/^91[6-9]\d{9}$/.test(phone)) errors.phone = 'Please enter a 10-digit Indian mobile number.';
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.email = 'Please check the email address.';
  if (!SOURCES.includes(source)) errors.source = 'Please tell us how you heard about Getnera.';
  if (body.opt_in !== true) errors.opt_in = 'Please tick the box so we can contact you.';
  const utm = cleanUtm(body.utm);
  const value = { name, business, phone, email, source, source_detail: sourceDetail };
  if (utm) value.utm = utm;
  return { errors, value };
}

router.post('/', limit, express.json({ limit: '10kb' }), async (req, res) => {
  // Honeypot: a hidden field real people never fill.
  if (req.body?.website) return res.status(201).json({ ok: true });
  const { errors, value } = validate(req.body);
  if (Object.keys(errors).length) return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: errors });
  try {
    const existing = await WaitlistSignups.findOne({ phone: value.phone }, { _id: 0, id: 1 }).lean();
    const now = new Date();
    const otp = req.body.plan === 'otp';
    if (existing) {
      if (otp) await WaitlistSignups.updateOne({ id: existing.id, otp_at: null }, { $set: { otp_at: now } });
      return res.status(200).json({ ok: true, already: true });
    }
    if (otp) value.otp_at = now;
    await WaitlistSignups.create([{ ...value, opt_in: true, opt_in_text: OPT_IN_TEXT, opt_in_at: now, created_at: now }]);
    notifyStaff('nav:changed'); // the dot in the admin sidebar
    return res.status(201).json({ ok: true });
  } catch (error) {
    console.error('[public waitlist]', error?.message || error);
    return res.status(500).json({ error: 'Could not save. Please try again.' });
  }
});

module.exports = router;
module.exports.validate = validate;
module.exports.SOURCES = SOURCES;
module.exports.OPT_IN_TEXT = OPT_IN_TEXT;
