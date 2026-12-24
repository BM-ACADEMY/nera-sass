/**
 * App lock of the Admin panel (/api/app-lock), staff only. Rules:
 * services/appLock.js. While locked only GET / and POST /unlock answer here
 * (and POST /api/auth/logout); everything else is refused with 423 APP_LOCKED.
 *
 *   GET  /          { enabled, locked, timeout_minutes, locks_in_ms, available, name, staff_role }
 *   POST /enable    { password }
 *   POST /password  { current_password, password }
 *   POST /disable   { current_password }
 *   POST /timeout   { timeout_minutes }
 *   POST /lock      {}
 *   POST /unlock    { password }
 *   POST /activity  {}   the person used mouse, keys or touch
 */
const express = require('express');
const { Users } = require('../models');
const { staffAuth } = require('../middleware/authMiddleware');
const { runAsSystem } = require('../services/tenantContext');
const { rateLimit } = require('../utils/rateLimit');
const appLock = require('../services/appLock');
const audit = require('../services/audit');

const router = express.Router();
const staff = staffAuth();
const staffLockedToo = staffAuth(null, { allowLocked: true });
const key = (req) => `app-lock:${req.user.id}`;
// Setting a password compares it with the login password: limited, so it cannot be used to guess that one.
const setLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, key, message: 'Too many attempts. Wait a few minutes and try again.' });
const unlockLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, key: (req) => `app-unlock:${req.authSession?.id ?? req.user.id}`, message: 'Too many attempts. Wait a few minutes and try again.' });

const { EVENTS } = audit;
const log = (event, req, summary) => audit.record(event, { req, targetType: 'user_session', targetId: req.authSession?.id, summary });
const answer = (res, req, session) => res.json({ ...appLock.publicState(session), name: req.user.name, staff_role: req.user.staff_role });
const loadUser = (req) => runAsSystem(() => Users.findOne({ id: req.user.id }, { _id: 0, password_hash: 1 }).lean(), 'app-lock');

// `fields`: exactly what the body holds.
const handle = (fields, fn) => async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    if (Object.keys(body).some((name) => !fields.includes(name))) return res.status(400).json({ error: 'Unknown field' });
    return await fn(req, res, body);
  } catch (error) {
    if (error.code === 'APP_LOCK_WRONG') await log(EVENTS.APP_LOCK_FAILED, req, 'Wrong app lock password');
    if (error.endedNow) await log(EVENTS.APP_LOCK_SESSION_ENDED, req, `Session ended after ${appLock.MAX_FAILURES} wrong app lock passwords`);
    if (error instanceof appLock.AppLockError) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('[app-lock]', error.message);
    return res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  }
};

router.get('/', staffLockedToo, handle([], async (req, res) => answer(res, req, req.authSession)));

router.post('/unlock', staffLockedToo, unlockLimit, handle(['password'], async (req, res, body) => {
  answer(res, req, await appLock.unlock(req.authSession, body.password));
}));

router.post('/enable', staff, setLimit, handle(['password'], async (req, res, body) => {
  const row = await appLock.enable(req.authSession, await loadUser(req), body.password);
  await log(EVENTS.APP_LOCK_ENABLED, req, 'App lock turned on');
  answer(res, req, row);
}));

router.post('/password', staff, setLimit, handle(['current_password', 'password'], async (req, res, body) => {
  const row = await appLock.changePassword(req.authSession, await loadUser(req), body.current_password, body.password);
  if (!row) throw new appLock.AppLockError(409, 'App lock was changed in another tab. Try again.', 'APP_LOCK_CHANGED');
  await log(EVENTS.APP_LOCK_PASSWORD_CHANGED, req, 'App lock password changed');
  answer(res, req, row);
}));

router.post('/disable', staff, unlockLimit, handle(['current_password'], async (req, res, body) => {
  const row = await appLock.disable(req.authSession, body.current_password);
  await log(EVENTS.APP_LOCK_DISABLED, req, 'App lock turned off');
  answer(res, req, row);
}));

router.post('/timeout', staff, handle(['timeout_minutes'], async (req, res, body) => {
  answer(res, req, await appLock.setTimeoutMinutes(req.authSession, body.timeout_minutes));
}));

router.post('/activity', staff, handle([], async (req, res) => {
  answer(res, req, await appLock.recordActivity(req.authSession));
}));

router.post('/lock', staff, handle([], async (req, res) => {
  if (!appLock.isOn(req.authSession)) throw new appLock.AppLockError(409, 'App lock is off.', 'APP_LOCK_OFF');
  answer(res, req, await appLock.lockAsIs(req.authSession));
}));

router.resetLimitsForTests = () => { setLimit.reset(); unlockLimit.reset(); };

module.exports = router;
