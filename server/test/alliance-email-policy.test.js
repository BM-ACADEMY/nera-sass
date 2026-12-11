const test = require('node:test');
const assert = require('node:assert');

process.env.ALLIANCE_UNSUBSCRIBE_SECRET = 'test-secret';
process.env.PUBLIC_API_URL = 'https://api.example.test/';
delete process.env.ALLIANCE_EMAIL_HOURS;
delete process.env.ALLIANCE_EMAIL_DAYS;

const policy = require('../services/alliance-email-policy');

test('keyword unsubscribe replies are detected', () => {
  for (const text of ['unsubscribe', 'STOP', 'Please remove me from this list', 'opt out', 'Do not email me again', 'stop\n\nOn Mon wrote: ...']) {
    assert.equal(policy.isUnsubscribeReply(text), true, text);
  }
  for (const text of ['', 'Interested, send details', 'What is the price?', 'Nonstop growth sounds good']) {
    assert.equal(policy.isUnsubscribeReply(text), false, text);
  }
});

test('unsubscribe tokens verify and reject forgeries', () => {
  const token = policy.signUnsubscribeToken(42);
  assert.equal(policy.verifyUnsubscribeToken(token), 42);
  assert.equal(policy.verifyUnsubscribeToken(token.replace(/^42/, '43')), null);
  assert.equal(policy.verifyUnsubscribeToken('42.xxxx'), null);
  assert.equal(policy.verifyUnsubscribeToken(''), null);
  assert.match(policy.unsubscribeUrl(42), /^https:\/\/api\.example\.test\/api\/public\/alliance\/unsubscribe\?t=42\./);
});

test('no signing secret means no link (fail closed)', () => {
  const saved = { a: process.env.ALLIANCE_UNSUBSCRIBE_SECRET, j: process.env.JWT_SECRET };
  delete process.env.ALLIANCE_UNSUBSCRIBE_SECRET; delete process.env.JWT_SECRET;
  try {
    assert.equal(policy.unsubscribeUrl(1), null);
    assert.equal(policy.verifyUnsubscribeToken('1.abc'), null);
  } finally {
    process.env.ALLIANCE_UNSUBSCRIBE_SECRET = saved.a;
    if (saved.j) process.env.JWT_SECRET = saved.j;
  }
});

test('business hours are 10:00-18:00 IST, Mon-Sat', () => {
  // Fri 11 Dec 2026 11:00 IST = 05:30 UTC
  assert.equal(policy.isWithinBusinessHours(new Date('2026-12-11T05:30:00Z')), true);
  // Fri 20:00 IST = 14:30 UTC -> next is Sat 10:00 IST = 04:30 UTC
  assert.equal(policy.isWithinBusinessHours(new Date('2026-12-11T14:30:00Z')), false);
  assert.equal(policy.nextBusinessSlot(new Date('2026-12-11T14:30:00Z')).toISOString(), '2026-12-12T04:30:00.000Z');
  // Sunday 12:00 IST -> Monday 10:00 IST
  assert.equal(policy.isWithinBusinessHours(new Date('2026-12-13T06:30:00Z')), false);
  assert.equal(policy.nextBusinessSlot(new Date('2026-12-13T06:30:00Z')).toISOString(), '2026-12-14T04:30:00.000Z');
  // 07:00 IST same day -> 10:00 IST
  assert.equal(policy.nextBusinessSlot(new Date('2026-12-14T01:30:00Z')).toISOString(), '2026-12-14T04:30:00.000Z');
});

test('send gap defaults to 90 seconds', () => {
  delete process.env.ALLIANCE_EMAIL_MIN_GAP_SECONDS;
  assert.equal(policy.minGapMs(), 90000);
});

test('suppression list is matched by email case-insensitively', async () => {
  let seen;
  const fake = { exists: async (q) => { seen = q; return { _id: 1 }; } };
  assert.equal(await policy.isOnSuppressionList(fake, { email: 'A.B@x.com' }), true);
  assert.ok(seen.$or[0].email.test('a.b@X.COM'));
  assert.ok(!seen.$or[0].email.test('aXb@x.com'));
  assert.equal(await policy.isOnSuppressionList(fake, {}), false);
});
