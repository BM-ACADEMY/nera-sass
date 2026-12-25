/**
 * Renewal reminder and payment history:
 *   GET /api/billing/renewals   stages in India time, trial, both plans, who may ask
 *   GET /api/api-keys/usage     a lapsed API plan is told apart from "never bought"
 *   GET /api/billing/orders, /invoices, /invoice-details   permissions and shape
 * In-memory MongoDB; Razorpay is never called.
 */
const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

let app;
test.before(async () => {
  Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory', MFA_ENFORCED: 'false' });
  delete process.env.BILLING_REQUIRE_PLAN;
  await startTestDb();
  ({ app } = require('../server'));
});
test.after(stopTestDb);
test.beforeEach(clearCollections);

const DAY = 24 * 60 * 60 * 1000;

test('stageOf counts days in India time', () => {
  const { stageOf } = require('../services/billing/renewals');
  const now = new Date('2026-12-24T17:00:00Z'); // 22:30 on 24 Dec in India
  const at = (iso) => stageOf(iso, now);
  assert.deepStrictEqual(at('2026-12-24T18:00:00Z'), { stage: 'today', days_left: 0 }, '23:30 the same India day');
  assert.deepStrictEqual(at('2026-12-24T18:45:00Z'), { stage: 'day1', days_left: 1 }, '00:15 is the next India day');
  assert.deepStrictEqual(at('2026-12-26T06:00:00Z'), { stage: 'days3', days_left: 2 });
  assert.deepStrictEqual(at('2026-12-27T06:00:00Z'), { stage: 'days3', days_left: 3 });
  assert.deepStrictEqual(at('2026-12-28T06:00:00Z'), { stage: 'days7', days_left: 4 });
  assert.deepStrictEqual(at('2026-12-31T06:00:00Z'), { stage: 'days7', days_left: 7 });
  assert.strictEqual(at('2027-01-01T06:00:00Z'), null, '8 days away');
  assert.deepStrictEqual(at('2026-12-24T16:59:59Z'), { stage: 'expired', days_left: 0 });
});

test('Renewals and payment history', async (t) => {
  const { Users, Tenants, Subscriptions, BillingOrders, Invoices } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const plans = require('../services/billing/plans');
  const orders = require('../services/billing/orders');
  const gate = require('../services/messagingApiGate');
  const sys = (fn) => runAsSystem(fn, 'test');
  const bearer = (u) => ({ Authorization: `Bearer ${makeToken(u)}` });
  const user = async (tenantId, role) => (await sys(() => Users.create({
    tenant_id: tenantId, role, email: `${role}${tenantId}@shop.test`, name: role, password_hash: bcrypt.hashSync('Original-Pass-1', 4), is_active: true, token_version: 0,
  }))).toObject();
  const inDays = (n) => new Date(Date.now() + n * DAY);

  async function seed({ type = 'full', api = null, sub = null } = {}) {
    await plans.ensureDefaultPlans();
    await sys(() => Tenants.create({ id: 1, name: 'Shop', status: 'active', workspace_type: type, ...(api ? { messaging_api: { enabled: true, approved_phone_number_ids: [], ...api } } : {}) }));
    if (sub) {
      const plan = await plans.planByCode(sub.code || 'whatsapp');
      await runAsTenant(1, () => Subscriptions.create({
        plan_id: plan.id, plan_code: plan.code, plan_name: plan.name, price_inr: plan.price_inr, status: 'active', current_period_start: inDays(-20), ...sub,
      }));
    }
    return { owner: await user(1, 'owner'), admin: await user(1, 'admin'), staff: await user(1, 'staff') };
  }
  const renewals = async (u) => (await request(app).get('/api/billing/renewals').set(bearer(u)));

  await t.test('R1. A lapsed API plan: usage names the last plan and its end, and nothing is active again', async () => {
    const until = inDays(-2);
    const { owner } = await seed({ type: 'api_only', api: { api_plan: 'growth', api_plan_until: until } });
    const usage = (await request(app).get('/api/api-keys/usage').set(bearer(owner))).body;
    assert.strictEqual(usage.plan, null);
    assert.strictEqual(usage.plan_until, null);
    assert.deepStrictEqual(usage.last_plan, { code: 'growth', name: 'Growth' });
    assert.strictEqual(new Date(usage.last_plan_until).getTime(), until.getTime());
    const { body } = await renewals(owner);
    assert.strictEqual(body.items.length, 1);
    assert.strictEqual(body.items[0].stage, 'expired');
    assert.strictEqual(body.items[0].plan_code, 'growth');
    assert.deepStrictEqual(body.items[0].price, { base_paise: 79900, gst_paise: 14382, total_paise: 94282, gst_rate_percent: 18 });
  });

  await t.test('R2. Never bought, active, and set by staff without an end date are not "last plans"', async () => {
    const settings = (messaging_api) => gate.settingsOf({ messaging_api });
    for (const api of [{ enabled: true }, { enabled: true, api_plan: 'starter' }, { enabled: true, api_plan: 'starter', api_plan_until: inDays(10) }]) {
      assert.strictEqual(settings(api).last_api_plan, undefined);
      assert.strictEqual(settings(api).last_api_plan_until, undefined);
    }
    const { owner } = await seed({ type: 'api_only', api: { api_plan: 'starter' } });
    assert.deepStrictEqual((await renewals(owner)).body.items, []);
  });

  await t.test('R3. A full workspace gets its plan and its API plan together; an API-only one never its app plan', async () => {
    const { owner } = await seed({ api: { api_plan: 'starter', api_plan_until: inDays(1) }, sub: { current_period_end: inDays(3) } });
    const { items, payments_enabled: paymentsEnabled } = (await renewals(owner)).body;
    assert.deepStrictEqual(items.map((i) => [i.kind, i.stage, i.days_left]), [['subscription', 'days3', 3], ['api_plan', 'day1', 1]]);
    assert.strictEqual(typeof paymentsEnabled, 'boolean');
    assert.ok(items[0].stops.some((s) => /Team logins go from 2 to 1/.test(s)));
    assert.ok(items[0].stops.some((s) => /1,000 free OTPs/.test(s)));
    assert.ok(!items[0].stops.some((s) => /AI/.test(s)), 'AI replies go on unless a plan is required');
    assert.ok(!items[1].stops.some((s) => /sending/i.test(s)), 'the API does not stop sending, so it is not claimed');
    process.env.BILLING_REQUIRE_PLAN = 'true';
    try {
      assert.ok((await renewals(owner)).body.items[0].stops.includes('AI replies stop.'));
    } finally { delete process.env.BILLING_REQUIRE_PLAN; }
    await sys(() => Tenants.updateOne({ id: 1 }, { $set: { workspace_type: 'api_only' } }));
    assert.deepStrictEqual((await renewals(owner)).body.items.map((i) => i.kind), ['api_plan']);
  });

  await t.test('R4. A trial says so; a cancelled plan says until when it works; far away, long over and switched-off plans stay quiet', async () => {
    const { owner } = await seed({ sub: { code: 'complete', trial: true, current_period_end: inDays(2) } });
    const [item] = (await renewals(owner)).body.items;
    assert.strictEqual(item.trial, true);
    assert.ok(item.stops.includes('AI replies stop.'));
    const set = (sub) => runAsTenant(1, () => Subscriptions.updateOne({}, { $set: sub }));
    await set({ trial: false, current_period_end: inDays(20) });
    assert.deepStrictEqual((await renewals(owner)).body.items, []);
    await set({ status: 'cancelled', cancelled_at: new Date(), current_period_end: inDays(2) });
    const [cancelled] = (await renewals(owner)).body.items;
    assert.strictEqual(cancelled.cancelled, true);
    assert.strictEqual(cancelled.stage, 'days3');
    assert.deepStrictEqual(cancelled.locks, [], 'plans lock nothing while PLAN_ACCESS_MODE is off');
    await set({ status: 'expired', current_period_end: inDays(-3) });
    assert.strictEqual((await renewals(owner)).body.items[0].cancelled, true);
    await set({ current_period_end: inDays(-9) });
    assert.deepStrictEqual((await renewals(owner)).body.items, []);
    await sys(() => Tenants.updateOne({ id: 1 }, { $set: { messaging_api: { enabled: false, api_plan: 'starter', api_plan_until: inDays(1) } } }));
    assert.deepStrictEqual((await renewals(owner)).body.items, []);
  });

  await t.test('R5. Only people who manage billing get the reminder', async () => {
    const { owner, admin, staff } = await seed({ sub: { current_period_end: inDays(1) } });
    assert.strictEqual((await renewals(owner)).status, 200);
    assert.strictEqual((await renewals(admin)).status, 403);
    assert.strictEqual((await renewals(staff)).status, 403);
    assert.strictEqual((await request(app).get('/api/billing/renewals')).status, 401);
  });

  await t.test('R6. Orders and invoices of an API-only workspace: shape and permissions', async () => {
    const { owner, admin, staff } = await seed({ type: 'api_only', api: {} });
    await sys(() => Tenants.create({ id: 2, name: 'Other', status: 'active' }));
    const row = { purpose: 'api_plan', plan_code: 'growth', amount_paise: 94282, base_paise: 79900, gst_paise: 14382 };
    const paid = await runAsTenant(1, () => BillingOrders.create({ ...row, razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', status: 'fulfilled' }));
    await runAsTenant(1, () => BillingOrders.create({ ...row, razorpay_order_id: 'order_2', status: 'created' }));
    await runAsTenant(2, () => BillingOrders.create({ ...row, razorpay_order_id: 'order_3', razorpay_payment_id: 'pay_3', status: 'fulfilled' }));
    const invoice = await runAsTenant(1, () => Invoices.create({ invoice_number: 'AV/26-27/0001', billing_order_id: paid.id, total_paise: 94282, lines: [], seller: {}, buyer: {} }));

    const list = await request(app).get('/api/billing/orders').set(bearer(owner));
    assert.strictEqual(list.status, 200);
    assert.deepStrictEqual(list.body.orders.map((o) => [o.razorpay_order_id, o.status, o.plan_name, o.razorpay_payment_id, o.invoice_id, o.invoice_number]), [
      ['order_2', 'created', 'Growth API plan', null, null, null],
      ['order_1', 'fulfilled', 'Growth API plan', 'pay_1', invoice.id, 'AV/26-27/0001'],
    ]);
    for (const path of ['/orders', '/invoices', `/invoices/${invoice.id}`, '/invoice-details']) {
      assert.strictEqual((await request(app).get(`/api/billing${path}`).set(bearer(admin))).status, 200, `admin ${path}`);
      assert.strictEqual((await request(app).get(`/api/billing${path}`).set(bearer(staff))).status, 403, `staff ${path}`);
    }
    const details = { legal_name: 'Shop Pvt Ltd' };
    assert.strictEqual((await request(app).put('/api/billing/invoice-details').set(bearer(admin)).send(details)).status, 403);
    assert.strictEqual((await request(app).put('/api/billing/invoice-details').set(bearer(owner)).send(details)).status, 200);
  });

  await t.test('R7. A failed payment shows as failed, and a later success on the same order still counts', async () => {
    await seed({ type: 'api_only', api: {} });
    const razorpay = require('../services/billing/razorpay');
    const real = { configured: razorpay.webhookConfigured, verify: razorpay.verifyWebhookSignature };
    Object.assign(razorpay, { webhookConfigured: () => true, verifyWebhookSignature: () => true });
    try {
      const order = await runAsTenant(1, () => BillingOrders.create({ purpose: 'api_plan', plan_code: 'starter', amount_paise: 35282, base_paise: 29900, gst_paise: 5382, razorpay_order_id: 'order_9', status: 'created' }));
      const event = (name, id) => ({ rawBody: '', signature: '', event: { event: name, payload: { payment: { entity: { id, order_id: 'order_9', amount: 35282, currency: 'INR', status: name === 'payment.failed' ? 'failed' : 'captured' } } } } });
      const stored = () => runAsTenant(1, () => BillingOrders.findOne({ id: order.id }).lean());
      await orders.handleWebhook(event('payment.failed', 'pay_bad'));
      assert.deepStrictEqual([(await stored()).status, (await stored()).razorpay_payment_id], ['failed', 'pay_bad']);
      await orders.handleWebhook(event('payment.captured', 'pay_good'));
      assert.deepStrictEqual([(await stored()).status, (await stored()).razorpay_payment_id], ['fulfilled', 'pay_good']);
      await orders.handleWebhook(event('payment.failed', 'pay_late'));
      assert.deepStrictEqual([(await stored()).status, (await stored()).razorpay_payment_id], ['fulfilled', 'pay_good'], 'a late failure changes nothing');
    } finally { Object.assign(razorpay, { webhookConfigured: real.configured, verifyWebhookSignature: real.verify }); }
  });
});
