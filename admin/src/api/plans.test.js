import test from 'node:test';
import assert from 'node:assert/strict';
import { diff, featureWarnings, orderWarnings, sectionOrderWarnings, sectionWarnings, showValue, toForm, withGst } from '../components/plans/planFields.js';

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

test('sections: an untouched plan stays as it is; a plan without sections opens everything and says so', () => {
  const form = toForm('full', desk);
  assert.equal(form.sections, null);
  assert.equal(showValue('full', 'sections', null), 'Everything');
  assert.match(sectionWarnings(desk)[0], /opens everything/);
  assert.deepEqual(diff('full', desk, { ...form, sections: ['inbox', 'leads'] }).changes, { sections: ['leads', 'inbox'] });
  const saved = { ...desk, sections: ['inbox', 'leads'] };
  assert.deepEqual(diff('full', saved, toForm('full', saved)).changes, {});
  assert.deepEqual(diff('full', saved, { ...toForm('full', saved), sections: [] }).changes, { sections: [] });
  assert.equal(showValue('full', 'sections', saved.sections), 'Leads, WhatsApp Chat');
});

test('section warnings: a bigger plan with less, and AI replies without AI Brain', () => {
  const plans = [{ code: 'desk', name: 'Desk', sections: ['leads', 'inbox'] }, { code: 'whatsapp', name: 'WhatsApp', sections: ['leads', 'inbox', 'ai_brain'] }];
  assert.deepEqual(sectionOrderWarnings(plans), []);
  assert.match(sectionOrderWarnings(plans, { code: 'whatsapp', sections: ['leads'] })[0], /WhatsApp Chat/);
  assert.equal(sectionOrderWarnings([{ ...plans[0], sections: null }, plans[1]]).length, 1);
  assert.equal(sectionWarnings({ ...desk, sections: ['leads'] }).length, 1);
  assert.equal(sectionWarnings({ ...desk, sections: ['leads'], ai_replies_month: 0 }).length, 0);
  assert.equal(sectionWarnings({ ...desk, sections: ['ai_brain'], ai_replies_month: 0 }).length, 1);
});
