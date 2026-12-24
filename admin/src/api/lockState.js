// Whether App lock has locked this login, for everything outside React too
// (axiosClient.js, realtime.js). The server enforces the lock; this only
// decides what the app shows.

let locked = false;
const listeners = new Set();

export const getLocked = () => locked;
export function subscribeLocked(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function setLocked(next) {
  if (locked === next) return;
  locked = next;
  listeners.forEach((listener) => listener(locked));
}

// 423 is also ACCOUNT_LOCKED (too many wrong login passwords): only this code is the app lock.
export const isAppLocked = (status, body) => status === 423 && body?.code === 'APP_LOCKED';

export const REPORT_MS = 15000;

/**
 * When to report use to the server: at once, then at most every 15 seconds.
 * `now` and `last` are times, `last` the previous report. Returns the wait in ms.
 */
export const reportWait = (last, now) => Math.max(0, last + REPORT_MS - now);
/** A late report only counts when the person was here just now, not before the laptop slept. */
export const stillFresh = (usedAt, now) => now - usedAt < REPORT_MS + 5000;
