/**
 * Public support form on getnera.in/customer-support: POST /api/public/support.
 * No login. Opens a support ticket (channel "website"); every answer goes to
 * the email address on the form (services/supportNotify.js).
 */
const { AsyncResource } = require('async_hooks');
const express = require('express');
const multer = require('multer');
const { rateLimit } = require('../utils/rateLimit');
const { toE164 } = require('../services/supportNotify');
const { MAX_BYTES, typeOf } = require('../services/supportFiles');
const support = require('../services/supportTickets');

const router = express.Router();
const ipLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, message: 'Too many requests from this connection. Please try again in 15 minutes.' });
const emailLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, max: 3, key: (req) => req.supportForm.contact.email,
  message: 'You already sent 3 requests today with this email. Please wait for our reply, or write to support@getnera.in.',
});

// What the form offers, and the ticket type each one becomes.
const TOPICS = {
  "Can't log in": 'account',
  'Billing / payment': 'billing',
  'WhatsApp connection': 'whatsapp',
  'Templates / campaigns': 'technical',
  'Sales / pricing question': 'sales',
  Other: 'other',
};
const FILE_TYPES = ['image/png', 'image/jpeg', 'application/pdf'];
const oneLine = (v) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f]+/g, ' ').trim();
const badForm = (res, fields) => res.status(400).json({ error: 'Please fix the highlighted fields.', fields });

function validate(body = {}) {
  const errors = {};
  const name = oneLine(body.name);
  const email = oneLine(body.email).toLowerCase();
  const business = oneLine(body.business);
  const typedPhone = oneLine(body.phone);
  const topic = oneLine(body.topic);
  // Browsers send line breaks in a form as CRLF; count them as the page does.
  const description = (typeof body.description === 'string' ? body.description : '').replace(/\r\n?/g, '\n').trim();
  // "+91" alone is the prefilled country code: no number given.
  const phone = ['', '91'].includes(typedPhone.replace(/\D/g, '')) ? '' : toE164(typedPhone);

  if (name.length < 2 || name.length > 80) errors.name = 'Enter your full name (2 to 80 characters).';
  if (email.length > 160 || !/^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(email)) errors.email = 'Enter a valid email so we can reply.';
  if (phone === null) errors.phone = 'Check the phone number, or leave it empty.';
  if (business.length > 120) errors.business = 'Business name can be at most 120 characters.';
  if (!['yes', 'no'].includes(body.is_customer)) errors.is_customer = 'Choose Yes or No.';
  if (!Object.hasOwn(TOPICS, topic)) errors.topic = 'Choose what you need help with.';
  if (description.length < 20 || description.length > 2000) errors.description = 'Describe the problem in 20 to 2000 characters.';
  if (body.consent !== 'true') errors.consent = 'Please tick the box so we can contact you.';
  return {
    errors,
    value: { topic, description, contact: { name, email, phone: phone || '', business, isCustomer: body.is_customer === 'yes' } },
  };
}

const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields: 20, fieldSize: 20 * 1024 } }).single('screenshot');
// bind(): see acceptFiles in services/supportFiles.js.
const readForm = (req, res, next) => parser(req, res, AsyncResource.bind((error) => {
  if (error?.code === 'LIMIT_FILE_SIZE') return badForm(res, { screenshot: 'The file can be at most 5 MB.' });
  if (error) return res.status(400).json({ error: 'The form could not be read. Please try again.' });
  return next();
}));

router.post('/', ipLimit, readForm, (req, res, next) => {
  // Honeypot: a hidden field real people never fill. Looks like a success.
  if (req.body?.website) return res.json({ ok: true, ticket_no: `GN-${1000 + Math.floor(Math.random() * 9000)}` });
  const { errors, value } = validate(req.body);
  if (req.file && !FILE_TYPES.includes(typeOf(req.file.buffer))) errors.screenshot = 'Only PNG, JPG and PDF files can be attached.';
  if (Object.keys(errors).length) return badForm(res, errors);
  req.supportForm = value;
  return next();
}, emailLimit, async (req, res) => {
  const { topic, description, contact } = req.supportForm;
  try {
    const ticket = await support.createFromWebsite({
      type: TOPICS[topic],
      subject: `${topic}: ${description.replace(/\s+/g, ' ').slice(0, 60)}`,
      description,
      contact,
      files: req.file ? [req.file] : [],
    });
    return res.json({ ok: true, ticket_no: ticket.ticket_no });
  } catch (error) {
    console.error('[public support]', error?.message || error);
    return res.status(500).json({ error: 'Your request could not be saved. Please try again, or write to support@getnera.in.' });
  }
});

module.exports = router;
module.exports.resetLimits = () => { ipLimit.reset(); emailLimit.reset(); };
