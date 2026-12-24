/**
 * App lock of the Admin panel: a second, separate password for one signed-in
 * session on one device. Everything is on its user_sessions row and ends with
 * it (log out, sign out from another device, or too many wrong passwords).
 *
 *   lock_hash         bcrypt of the app lock password; missing = lock is off
 *   lock_timeout_min  minutes without use before it locks
 *   lock_activity_at  last real use the app reported (server clock)
 *   lock_locked_at    when it locked, null while open
 *   lock_failures     password tries since the last right one
 *
 * middleware/authMiddleware.js asks isLocked() for every staff session it
 * resolves, so a locked session gets 423 APP_LOCKED on every route and socket.
 * The time is compared on each request: a laptop that wakes up is locked at once.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { UserSessions } = require('../models');
const { runAsSystem } = require('./tenantContext');
const sessions = require('./sessions');

const TIMEOUTS = [1, 15, 60, 480]; // minutes
const DEFAULT_TIMEOUT = 15;
const MAX_FAILURES = 5;
const COST = process.env.NODE_ENV === 'test' ? 4 : 12;
const MIN_LENGTH = 6;
const MAX_LENGTH = 128;

const sys = (fn) => runAsSystem(fn, 'app-lock');

class AppLockError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// bcrypt reads only the first 72 bytes and stops at a zero byte. The SHA-256 in
// base64 is always 44 plain characters, so the whole password counts.
const digest = (password) => crypto.createHash('sha256').update(`app-lock:${password}`, 'utf8').digest('base64');

const isOn = (session) => Boolean(session?.lock_hash);
const locksAt = (session) => new Date(session.lock_activity_at || 0).getTime() + session.lock_timeout_min * 60000;
const isLocked = (session, now = Date.now()) => isOn(session) && (Boolean(session.lock_locked_at) || now >= locksAt(session));

/** For the app. Never contains the hash. `available`: this login can use the lock. */
function publicState(session, now = Date.now()) {
  const enabled = isOn(session);
  const locked = isLocked(session, now);
  return {
    available: Boolean(session),
    enabled,
    locked,
    timeout_minutes: enabled ? session.lock_timeout_min : DEFAULT_TIMEOUT,
    locks_in_ms: enabled && !locked ? locksAt(session) - now : null,
  };
}

const live = (session, extra = {}) => ({ id: session.id, revoked_at: null, ...extra });
const update = (filter, set) => sys(() => UserSessions.findOneAndUpdate(filter, { $set: set }, { new: true, projection: { _id: 0 } }).lean());

/** Writes the lock down and drops the session's sockets. Nothing happens when it was used meanwhile. */
async function lock(session) {
  const row = await update(live(session, { lock_hash: session.lock_hash, lock_locked_at: null, lock_activity_at: session.lock_activity_at }), { lock_locked_at: new Date() });
  if (row) sessions.lockSockets([session.id]);
  return row;
}

/** "Lock now": whatever the last use was. */
async function lockAsIs(session) {
  const row = needOn(await update(live(session, { lock_hash: { $nin: [null, ''] } }), { lock_locked_at: new Date() }));
  sessions.lockSockets([session.id]);
  return row;
}

function checkNew(password) {
  if (typeof password !== 'string') throw new AppLockError(400, 'Enter a password.', 'APP_LOCK_PASSWORD');
  const length = Array.from(password).length;
  if (length < MIN_LENGTH || length > MAX_LENGTH) throw new AppLockError(400, `Use ${MIN_LENGTH} to ${MAX_LENGTH} characters.`, 'APP_LOCK_PASSWORD');
}

async function hashNew(user, password) {
  checkNew(password);
  if (await bcrypt.compare(password, user.password_hash || '')) throw new AppLockError(400, 'Choose a password that is different from your login password.', 'APP_LOCK_SAME_PASSWORD');
  return bcrypt.hash(digest(password), COST);
}

async function enable(session, user, password) {
  if (!session) throw new AppLockError(409, 'Log out and sign in again before you turn on app lock.', 'APP_LOCK_SIGN_IN_AGAIN');
  const hash = await hashNew(user, password);
  const row = await update(live(session, { lock_hash: { $in: [null, ''] } }), { lock_hash: hash, lock_timeout_min: DEFAULT_TIMEOUT, lock_activity_at: new Date(), lock_locked_at: null, lock_failures: 0 });
  if (!row) throw new AppLockError(409, 'App lock is already on.', 'APP_LOCK_ON');
  return row;
}

/**
 * Checks the app lock password. The try is counted before the comparison, in
 * one atomic step, so parallel guesses cannot get more than MAX_FAILURES tries.
 * At the limit only this session ends; the account itself is never locked.
 * On success writes `set` together with the reset counter.
 */
async function withPassword(session, password, set) {
  if (!isOn(session)) throw new AppLockError(409, 'App lock is off.', 'APP_LOCK_OFF');
  if (typeof password !== 'string' || !password) throw new AppLockError(400, 'Enter your app lock password.', 'APP_LOCK_PASSWORD');
  const counted = await sys(() => UserSessions.findOneAndUpdate(
    live(session, { lock_hash: session.lock_hash, lock_failures: { $lt: MAX_FAILURES } }),
    { $inc: { lock_failures: 1 } },
    { new: true, projection: { _id: 0, lock_failures: 1 } },
  ).lean());
  if (counted && await bcrypt.compare(digest(password), session.lock_hash)) {
    const row = await update(live(session, { lock_hash: session.lock_hash }), { ...set, lock_failures: 0 });
    if (row) return row;
  } else if (counted && counted.lock_failures < MAX_FAILURES) {
    const left = MAX_FAILURES - counted.lock_failures;
    throw new AppLockError(403, `That password is not correct. ${left} ${left === 1 ? 'try' : 'tries'} left.`, 'APP_LOCK_WRONG');
  }
  // Out of tries, or the session or its password changed under this request.
  const current = await sys(() => UserSessions.findOne(live(session), { _id: 0, lock_hash: 1 }).lean());
  if (current && current.lock_hash !== session.lock_hash) throw new AppLockError(409, 'App lock was changed in another tab. Try again.', 'APP_LOCK_CHANGED');
  const ended = await sessions.endSession(session.id, 'app_lock_failures');
  const error = new AppLockError(401, 'Too many wrong passwords. Sign in again.', 'APP_LOCK_SESSION_ENDED');
  error.endedNow = ended;
  throw error;
}

const unlock = (session, password) => withPassword(session, password, { lock_locked_at: null, lock_activity_at: new Date() });
const disable = (session, password) => withPassword(session, password, { lock_hash: null, lock_locked_at: null });

async function changePassword(session, user, current, next) {
  checkNew(next);
  await withPassword(session, current, {});
  return update(live(session, { lock_hash: session.lock_hash }), { lock_hash: await hashNew(user, next), lock_activity_at: new Date() });
}

const needOn = (row) => {
  if (!row) throw new AppLockError(409, 'App lock is off or locked.', 'APP_LOCK_OFF');
  return row;
};
const open = (session) => live(session, { lock_hash: { $nin: [null, ''] }, lock_locked_at: null });

async function setTimeoutMinutes(session, minutes) {
  if (!TIMEOUTS.includes(minutes)) throw new AppLockError(400, 'Choose 1 minute, 15 minutes, 1 hour or 8 hours.', 'APP_LOCK_TIMEOUT');
  return needOn(session && await update(open(session), { lock_timeout_min: minutes, lock_activity_at: new Date() }));
}

/** Mouse, key or touch use the app reported. Only an open session gets here. */
const recordActivity = async (session) => needOn(session && await update(open(session), { lock_activity_at: new Date() }));

/** Locks the sessions of `ids` (connected sockets) whose time is up; they sent no request that would have noticed it. */
async function sweep(ids) {
  if (!ids.length) return;
  const rows = await sys(() => UserSessions.find({ id: { $in: ids }, lock_hash: { $nin: [null, ''] } }, { _id: 0 }).lean());
  for (const row of rows.filter((r) => isLocked(r))) {
    if (row.lock_locked_at) sessions.lockSockets([row.id]); // a socket that connected while it was being locked
    else await lock(row);
  }
}

module.exports = { AppLockError, TIMEOUTS, MAX_FAILURES, isOn, isLocked, publicState, lock, lockAsIs, enable, disable, unlock, changePassword, setTimeoutMinutes, recordActivity, sweep };
