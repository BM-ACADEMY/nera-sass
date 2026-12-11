// One-click unsubscribe for AllianceOS campaign email (#522, RFC 8058).
// GET shows a confirm button (link scanners must not unsubscribe people);
// POST does the unsubscribe — mail clients send POST "List-Unsubscribe=One-Click".
const express = require('express');
const { verifyUnsubscribeToken } = require('../services/alliance-email-policy');
const { unsubscribeProspect } = require('../services/alliance-email-replies');

const router = express.Router();
router.use(express.urlencoded({ extended: false, limit: '2kb' }));

const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head>
<body style="font-family:Arial,sans-serif;max-width:480px;margin:60px auto;padding:0 16px;color:#1f2937;line-height:1.6">${body}<p style="color:#6b7280;font-size:13px;margin-top:32px">GetNera by Afra Ventures</p></body></html>`;

const escapeAttr = (value) => String(value).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

router.get('/', (req, res) => {
  const token = String(req.query.t || '');
  if (verifyUnsubscribeToken(token) == null) return res.status(400).type('html').send(page('Link not valid', '<h2>This link is not valid</h2><p>Reply "unsubscribe" to any of our emails and we will stop.</p>'));
  res.type('html').send(page('Unsubscribe', `<h2>Unsubscribe</h2><p>Stop all emails from us?</p>
<form method="post" action="?t=${encodeURIComponent(token)}"><button type="submit" style="background:#111827;color:#fff;border:0;border-radius:6px;padding:10px 18px;font-size:15px;cursor:pointer">Unsubscribe</button></form>`));
});

router.post('/', async (req, res) => {
  const prospectId = verifyUnsubscribeToken(req.query.t || req.body?.t);
  if (prospectId == null) return res.status(400).type('html').send(page('Link not valid', '<h2>This link is not valid</h2>'));
  try {
    await unsubscribeProspect({ prospectId, source: 'one_click' });
    res.type('html').send(page('Unsubscribed', `<h2>You are unsubscribed</h2><p>You will not get any more emails from us.</p>`));
  } catch (error) {
    console.error('[Alliance unsubscribe]', error.message);
    res.status(500).type('html').send(page('Try again', `<h2>Something went wrong</h2><p>Please try again, or reply "unsubscribe" to our email.</p><form method="post" action="?t=${escapeAttr(encodeURIComponent(String(req.query.t || '')))}"><button type="submit">Try again</button></form>`));
  }
});

module.exports = router;
