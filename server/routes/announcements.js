/**
 * Announcement banner of the Customer panel (/api/announcements).
 *   GET  /current       the banner for this person in this login, or null
 *   POST /:id/seen      { version }: may it open? Counts the view.
 *   POST /:id/closed    { version }
 *   POST /:id/clicked   { version }: done for good
 */
const express = require('express');
const { auth } = require('../middleware/authMiddleware');
const announcements = require('../services/announcements');

const router = express.Router();
router.use(auth);

const handle = (fn) => async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await fn(req, res);
  } catch (error) {
    console.error('[announcements]', error.message);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  }
};

router.get('/current', handle(async (req, res) => {
  res.json({ announcement: await announcements.current(req) });
}));

router.post('/:id/:event', handle(async (req, res) => {
  const { id, event } = req.params;
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  if (!['seen', 'closed', 'clicked'].includes(event)) return res.status(404).json({ error: 'Not found' });
  if (!/^\d{1,9}$/.test(id) || !Number.isInteger(body.version) || Object.keys(body).length !== 1) return res.status(400).json({ error: 'Send { version }' });
  const which = { id: Number(id), version: body.version };
  if (event === 'seen') return res.json({ show: await announcements.seen(req, which) });
  await announcements.record(req, which, event);
  return res.json({ ok: true });
}));

module.exports = router;
