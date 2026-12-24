import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocked, isAppLocked, reportWait, setLocked, stillFresh, subscribeLocked } from './lockState.js';
import { shouldEndSession } from './sessionPolicy.js';

test('a locked app is not a sign-out and not a locked account', () => {
  assert.equal(isAppLocked(423, { code: 'APP_LOCKED' }), true);
  assert.equal(isAppLocked(423, { code: 'ACCOUNT_LOCKED' }), false);
  assert.equal(isAppLocked(403, { code: 'APP_LOCKED' }), false);
  assert.equal(shouldEndSession(423, { code: 'APP_LOCKED' }), false);
  assert.equal(shouldEndSession(403, { code: 'APP_LOCK_WRONG' }), false);
  assert.equal(shouldEndSession(401, { code: 'APP_LOCK_SESSION_ENDED' }), true);
});

test('use is reported at once, then at most every 15 seconds, and never for time before a sleep', () => {
  assert.equal(reportWait(0, 1e6), 0);
  assert.equal(reportWait(1e6, 1e6 + 5000), 10000);
  assert.equal(stillFresh(1e6, 1e6 + 14000), true);
  assert.equal(stillFresh(1e6, 1e6 + 3600000), false);
});

test('listeners hear a change once', () => {
  const heard = [];
  const stop = subscribeLocked((v) => heard.push(v));
  setLocked(true); setLocked(true); setLocked(false);
  stop(); setLocked(true);
  assert.deepEqual(heard, [true, false]);
  assert.equal(getLocked(), true);
});
