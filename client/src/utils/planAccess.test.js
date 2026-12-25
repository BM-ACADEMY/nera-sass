import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardLocked, lockHint, lockOf, pageLocked, SECTION_TEXT, willLock } from './planAccess.js';
import { headline } from './renewals.js';
import { SECTIONS } from '../views/settings/teamPolicy.js';
import { availableFrom, cancelledLine, planLines } from '../views/settings/billingPolicy.js';

const MENU = [{ items: [{ path: '/dashboard', section: 'dashboard' }, { path: '/leads', section: 'leads' }, { path: '/team' }, { path: '/calendar', section: 'plugins' }] }];
const WA = { code: 'whatsapp', name: 'WhatsApp', price_inr: 1999 };
const access = { enforced: true, state: 'active', open: ['dashboard', 'leads'], locked: [{ section: 'plugins', plan: null }, { section: 'campaigns', plan: WA }] };
const DESK = { code: 'desk', name: 'Desk', sort_order: 1, sections: ['leads', 'inbox'], features: ['Shared inbox', '200 AI replies a month'], ai_replies_month: 200, ai_overage_price_paise: 100, seats_included: 1, numbers_included: 1, extra_seat_price_inr: 299, extra_number_price_inr: 499 };
const BIG = { ...DESK, code: 'complete', sort_order: 3, sections: SECTIONS.map((s) => s.key).filter((k) => k !== 'dashboard') };

test('locks come from the server only, and none while plans lock nothing', () => {
  assert.equal(lockOf(access, 'campaigns').plan.code, 'whatsapp');
  assert.equal(lockOf(access, 'leads'), null);
  assert.equal(lockOf(access, undefined), null);
  assert.equal(lockOf(null, 'campaigns'), null);
  assert.equal(lockOf({ ...access, enforced: false }, 'campaigns'), null);
  assert.equal(lockHint(lockOf(access, 'campaigns')), 'Included in the WhatsApp plan');
  assert.equal(lockHint({ plan: null }), 'Not included in your plan');
});

test('a page is locked by its address, also below it', () => {
  assert.equal(pageLocked(MENU, '/calendar/week', access), true);
  assert.equal(pageLocked(MENU, '/leads', access), false);
  assert.equal(pageLocked(MENU, '/team', access), false);
  assert.equal(pageLocked(MENU, '/billing', access), false);
  assert.equal(dashboardLocked(access), false);
  assert.equal(dashboardLocked({ enforced: true, locked: [{ section: 'leads' }, { section: 'reports' }] }), true);
});

test('every section that can lock has its line', () => {
  for (const { key } of SECTIONS) if (key !== 'dashboard') assert.ok(SECTION_TEXT[key], key);
});

test('what locks with a smaller plan: open now, or in the plan that ended; not what staff opened', () => {
  const labels = SECTIONS;
  const plans = [DESK, BIG];
  const open = SECTIONS.map((s) => s.key);
  assert.ok(willLock({ plan: DESK, plans, access: { enforced: true, state: 'trial', open, extras: [] }, labels }).includes('Campaigns'));
  assert.ok(!willLock({ plan: DESK, plans, access: { enforced: true, state: 'trial', open, extras: ['campaigns'] }, labels }).includes('Campaigns'));
  assert.deepEqual(willLock({ plan: BIG, plans, access: { enforced: true, open }, labels }), []);
  assert.ok(willLock({ plan: DESK, plans, subscription: { plan_code: 'complete' }, access: { enforced: true, state: 'ended', open: ['dashboard'] }, labels }).includes('Reports'));
  assert.deepEqual(willLock({ plan: DESK, plans, access: { enforced: false, open }, labels }), []);
});

test('plan cards: one AI line, no extra number, locked sections last; no AI line that cannot be used', () => {
  const off = planLines(DESK).map((row) => row.text);
  assert.deepEqual(off, ['Shared inbox', '200 AI replies a month, then ₹1 each', 'Extra seat ₹299']);
  assert.deepEqual(planLines({ ...DESK, ai_replies_month: 0 }).map((row) => row.text), ['Shared inbox', 'Extra seat ₹299']);
  const on = planLines(DESK, { enforced: true, labels: SECTIONS });
  assert.deepEqual(on.filter((row) => row.included).map((row) => row.text), ['Leads', 'WhatsApp Chat', '1 seat', '1 WhatsApp number', 'Extra seat ₹299']);
  assert.ok(on.some((row) => row.text === 'Campaigns' && !row.included));
  assert.ok(!on.some((row) => /AI repl|extra number/i.test(row.text)));
  assert.ok(planLines(BIG, { enforced: true, labels: SECTIONS }).some((row) => /200 AI replies a month, then/.test(row.text)));
  assert.ok(planLines({ ...DESK, sections: null }, { enforced: true, labels: SECTIONS }).every((row) => row.included));
});

test('a smaller plan is available after the period; a cancelled plan says until when it works', () => {
  const sub = { status: 'active', plan_code: 'complete', current_period_end: '2027-01-05T06:00:00Z' };
  assert.equal(availableFrom(DESK, sub, BIG), '5 Jan 2027');
  assert.equal(availableFrom(BIG, sub, BIG), null);
  assert.equal(availableFrom(DESK, { ...sub, trial: true }, BIG), null);
  assert.equal(availableFrom(DESK, { ...sub, status: 'expired' }, BIG), null);
  assert.equal(cancelledLine({ ...sub, cancelled: true }), 'Cancelled, works until 5 Jan 2027');
  assert.equal(cancelledLine(sub), '');
  assert.equal(headline({ kind: 'subscription', stage: 'days3', days_left: 3, cancelled: true, ends_at: sub.current_period_end }), 'Cancelled, works until 5 Jan 2027');
});
