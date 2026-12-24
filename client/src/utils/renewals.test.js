import test from 'node:test';
import assert from 'node:assert';
import { byUrgency, daysLeftLabel, headline, markSeen, newEndDate, parseSeen, ringFraction, seenKey, shouldShow, toneOf } from './renewals.js';

const plan = (stage, days_left, extra = {}) => ({ kind: 'subscription', stage, days_left, trial: false, ends_at: '2026-12-30T00:00:00Z', ...extra });

test('the headline names the days left, and a trial never says plan', () => {
  assert.strictEqual(headline(plan('days7', 7)), 'Your plan expires in 7 days');
  assert.strictEqual(headline(plan('days3', 3)), 'Your plan expires in 3 days');
  assert.strictEqual(headline(plan('day1', 1)), 'Your plan expires in 1 day');
  assert.strictEqual(headline(plan('today', 0)), 'Your plan expires today');
  assert.strictEqual(headline(plan('expired', 0)), 'Your plan has expired');
  assert.strictEqual(headline(plan('days3', 2, { kind: 'api_plan' })), 'Your API plan expires in 2 days');
  assert.strictEqual(headline(plan('days3', 3, { trial: true })), 'Your trial ends in 3 days');
  assert.strictEqual(headline(plan('expired', 0, { trial: true })), 'Your trial has ended');
  assert.strictEqual(daysLeftLabel(plan('today', 0)), 'Last day');
});

test('colours: teal, amber, red', () => {
  assert.deepStrictEqual(['days7', 'days3', 'day1', 'today', 'expired'].map(toneOf), ['teal', 'amber', 'amber', 'red', 'red']);
});

test('the ring is empty once expired', () => {
  assert.strictEqual(ringFraction(plan('expired', 0)), 0);
  assert.strictEqual(ringFraction(plan('days3', 3)), 0.1);
  assert.strictEqual(ringFraction(plan('days7', 7, { trial: true })), 1);
});

test('each stage shows once a day per user and workspace', () => {
  const items = [plan('days3', 3)];
  assert.strictEqual(shouldShow([], null, '2026-12-24'), false);
  assert.strictEqual(shouldShow(items, null, '2026-12-24'), true);
  const stored = markSeen(items, null, '2026-12-24');
  assert.strictEqual(shouldShow(items, stored, '2026-12-24'), false, 'hidden for the rest of the day');
  assert.strictEqual(shouldShow(items, stored, '2026-12-25'), true, 'back the next day');
  assert.strictEqual(shouldShow([plan('expired', 0)], stored, '2026-12-24'), true, 'a new stage on the same day shows');
  assert.strictEqual(shouldShow([...items, plan('today', 0, { kind: 'api_plan' })], stored, '2026-12-24'), true, 'another plan shows');
  assert.notStrictEqual(seenKey(1, 2), seenKey(1, 3));
  assert.notStrictEqual(seenKey(1, 2), seenKey(2, 2));
  assert.strictEqual(parseSeen('broken{'), null);
});

test('the most urgent plan leads, and the new end date comes from the right place', () => {
  const later = plan('days7', 6, { ends_at: '2026-12-30T00:00:00Z' });
  const sooner = plan('day1', 1, { kind: 'api_plan', ends_at: '2026-12-25T00:00:00Z' });
  assert.deepStrictEqual(byUrgency([later, sooner]), [sooner, later]);
  assert.strictEqual(newEndDate('api_plan', { api_plan: { api_plan_until: 'A' }, subscription: null }), 'A');
  assert.strictEqual(newEndDate('subscription', { subscription: { current_period_end: 'B' } }), 'B');
  assert.strictEqual(newEndDate('subscription', {}), null);
});
