import test from 'node:test';
import assert from 'node:assert/strict';
import { diff, featureWarnings, orderWarnings, showValue, toForm, withGst } from '../components/plans/planFields.js';

const desk = {
  code: 'desk', name: 'Desk', price_inr: 799, ai_replies_month: 200, ai_overage_price_paise: 100, seats_included: 1, numbers_included: 1,
  extra_seat_price_inr: 299, extra_number_price_inr: 499, description: '', features: ['200 AI replies a month', '1 seat'], is_active: true,
};

test('an untouched form has no changes; edits come back as server values', () => {
  const form = toForm('full', desk);
  assert.deepEqual(diff('full', desk, form), { changes: {}, errors: {} });
  assert.deepEqual(diff('full', desk, { ...form, price_inr: '899.50', ai_overage_price_paise: '0.5', ai_replies_month: '-1', extra_seat_price_inr: '0' }).changes,
    { price_inr: 899.5, ai_overage_price_paise: 50, ai_replies_month: -1, extra_seat_price_inr: 0 });
});

test('bad prices and counts are refused', () => {
  const form = toForm('full', desk);
  for (const price_inr of ['0', '0.99', '1.234', '-1', '', 'abc', '1e3']) assert.ok(diff('full', desk, { ...form, price_inr }).errors.price_inr, price_inr);
  for (const seats_included of ['0', '1.5', '']) assert.ok(diff('full', desk, { ...form, seats_included }).errors.seats_included);
});

test('GST beside the price', () => {
  assert.deepEqual(withGst('799', 18), { gst: 143.82, total: 942.82 });
  assert.equal(withGst('x', 18), null);
});

test('warnings: a feature text with another number, and a bigger plan that is cheaper', () => {
  assert.deepEqual(featureWarnings(desk), []);
  assert.equal(featureWarnings({ ...desk, ai_replies_month: 250, seats_included: 2 }).length, 2);
  assert.equal(featureWarnings({ ...desk, ai_replies_month: -1 }).length, 1);
  const plans = [{ code: 'starter', name: 'Starter', price_inr: 299 }, { code: 'growth', name: 'Growth', price_inr: 799 }];
  assert.deepEqual(orderWarnings(plans, plans[1]), []);
  assert.equal(orderWarnings(plans, { ...plans[1], price_inr: 99 }).length, 1);
});

test('values as text', () => {
  assert.equal(showValue('full', 'ai_overage_price_paise', 50), '₹0.50');
  assert.equal(showValue('full', 'ai_replies_month', -1), 'No limit');
  assert.equal(showValue('api', 'is_active', false), 'No');
});
