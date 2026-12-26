/**
 * Plans & prices: staff edits of the full-app and Messaging API plans, and what
 * a price or allowance change means for customers who already paid. Real
 * server.js app, in-memory MongoDB, a stand-in for Razorpay.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

const PASSWORD = 'Founder-pass-1';
const HASH = bcrypt.hashSync(PASSWORD, 4);
const SECRET = 'test-dummy-razorpay-key-secret';
const DAY = 86400000;
let app;

test.before(async () => {
  Object.assign(process.env, {
    NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory', MFA_ENFORCED: 'false',
    RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_SECRET: SECRET, BILLING_PAYMENTS_ENABLED: 'true',
  });
  delete process.env.GST_RATE_PERCENT;
  await startTestDb();
  ({ app } = require('../server'));
});
test.after(stopTestDb);

test('Plans and prices', async (t) => {
  const { Users, Tenants, Plans, ApiPlans, Subscriptions, BillingOrders, Invoices, AuditEvents } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const billing = require('../services/billing');
  const { apiPlans, orders, subscriptions } = billing;
  const gate = require('../services/messagingApiGate');
  const rules = require('../services/messagingApiRules');
  const sys = (fn) => runAsSystem(fn, 'test');
  const bearer = (user) => ({ Authorization: `Bearer ${makeToken(user)}` });
  let calls = 0;
  billing.razorpay.gateway.createOrder = async (input) => { calls += 1; return { id: `order_p_${calls}`, amount: input.amountPaise, currency: 'INR', status: 'created' }; };

  let founder;
  let ops;
  let owner;
  const createUser = async (fields) => (await sys(() => Users.create({ is_active: true, token_version: 0, password_hash: HASH, ...fields }))).toObject();
  t.beforeEach(async () => {
    await clearCollections();
    apiPlans.clearCache();
    await billing.plans.ensureDefaultPlans();
    await apiPlans.ensureDefaultApiPlans();
    founder = await createUser({ tenant_id: null, is_platform_staff: true, staff_role: 'founder', email: 'f@nera.test', name: 'Founder' });
    ops = await createUser({ tenant_id: null, is_platform_staff: true, staff_role: 'ops', email: 'ops@nera.test', name: 'Ops' });
    owner = await createUser({ tenant_id: 1, role: 'owner', email: 'o@acme.test', name: 'Owner' });
    await sys(() => Tenants.create({ id: 1, name: 'Acme', status: 'active', owner_user_id: owner.id, messaging_api: { enabled: true, approved_phone_number_ids: ['12345'] } }));
  });

  const list = async (kind) => (await request(app).get(`/api/admin/billing/${kind === 'api' ? 'api-plans' : 'plans'}`).set(bearer(founder))).body.plans;
  const change = async (kind, code, changes, { user = founder, password = PASSWORD, ...extra } = {}) => {
    const plan = (await list(kind)).find((p) => p.code === code);
    const path = kind === 'api' ? `api-plans/${code}` : `plans/${plan.id}`;
    return request(app).patch(`/api/admin/billing/${path}`).set(bearer(user)).send({ changes, updated_at: plan.updated_at, password, ...extra });
  };
  const ok = async (...args) => { const res = await change(...args); assert.strictEqual(res.status, 200, JSON.stringify(res.body)); return res; };
  const order = (purpose, plan_code) => request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose, plan_code });
  const verify = (orderId) => {
    const paymentId = `pay_${orderId}`;
    const signature = crypto.createHmac('sha256', SECRET).update(`${orderId}|${paymentId}`).digest('hex');
    return request(app).post('/api/billing/orders/verify').set(bearer(owner)).send({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature });
  };
  const pay = async (purpose, code) => {
    const created = await order(purpose, code);
    assert.strictEqual(created.status, 201, JSON.stringify(created.body));
    const verified = await verify(created.body.checkout.order_id);
    assert.strictEqual(verified.status, 200, JSON.stringify(verified.body));
    return created.body.order;
  };
  const tenant = () => sys(() => Tenants.findOne({ id: 1 }, { _id: 0 }).lean());
  const sub = () => runAsTenant(1, () => Subscriptions.findOne({}, { _id: 0 }).lean());
  const held = async () => apiPlans.held(gate.settingsOf(await tenant()));
  const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) <= 5, `${label || ''} ${actual} is not about ${expected}`);
  const halfway = async (kind) => {
    // The paid period started 15 days ago and has 15 left.
    const from = new Date(Date.now() - 15 * DAY);
    const until = new Date(Date.now() + 15 * DAY);
    if (kind === 'api') {
      const periods = (await tenant()).messaging_api.api_plan_periods?.map((p) => ({ ...p, from, until }));
      await sys(() => Tenants.updateOne({ id: 1 }, { $set: { 'messaging_api.api_plan_until': until, ...(periods ? { 'messaging_api.api_plan_periods': periods } : {}) } }));
    } else {
      const periods = (await sub()).periods.map((p) => ({ ...p, from, until }));
      await runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { current_period_start: from, current_period_end: until, periods } }));
    }
  };

  await t.test('permissions, no-store, unknown fields and the password', async () => {
    for (const path of ['plans', 'api-plans', 'plan-history?kind=full', 'plan-history?kind=api']) {
      assert.strictEqual((await request(app).get(`/api/admin/billing/${path}`)).status, 401);
      assert.strictEqual((await request(app).get(`/api/admin/billing/${path}`).set(bearer(owner))).status, 403);
      const res = await request(app).get(`/api/admin/billing/${path}`).set(bearer(ops));
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['cache-control'], 'no-store');
    }
    for (const [kind, code] of [['full', 'desk'], ['api', 'starter']]) {
      assert.strictEqual((await change(kind, code, { price_inr: 5 }, { user: ops })).status, 403);
      assert.strictEqual((await change(kind, code, { price_inr: 5 }, { user: owner })).status, 403);
      assert.strictEqual((await change(kind, code, { price_inr: 5 }, { password: '' })).body.code, 'PASSWORD_REQUIRED');
      assert.strictEqual((await change(kind, code, { price_inr: 5 }, { password: 'nope' })).body.code, 'CONFIRM_FAILED');
      assert.strictEqual((await change(kind, code, { code: 'x' })).status, 400);
      assert.strictEqual((await change(kind, code, { __proto__: null, constructor: 1 })).status, 400);
      assert.strictEqual((await change(kind, code, {})).status, 400);
      assert.strictEqual((await change(kind, code, { price_inr: 5 }, { extra: 1 })).status, 400);
    }
    assert.strictEqual((await request(app).patch('/api/admin/billing/api-plans/huge').set(bearer(founder)).send({ changes: { price_inr: 5 }, updated_at: null, password: PASSWORD })).status, 404);
    assert.deepStrictEqual((await list('api')).map((p) => [p.code, p.price_inr, p.messages_month]), [['starter', 299, 10000], ['growth', 799, 30000], ['scale', 1999, 100000]]);
  });

  await t.test('prices: at least ₹1, at most 2 decimals, real numbers only', async () => {
    for (const price_inr of [0, 0.99, -5, 10.005, '299', null, 1e9]) {
      for (const [kind, code] of [['full', 'desk'], ['api', 'starter']]) assert.strictEqual((await change(kind, code, { price_inr })).status, 400, `${kind} ${price_inr}`);
    }
    assert.strictEqual((await ok('full', 'desk', { price_inr: 799.55 })).body.plan.price_inr, 799.55);
    assert.strictEqual((await ok('api', 'starter', { price_inr: 1 })).body.plan.price_inr, 1);
    await ok('full', 'desk', { extra_seat_price_inr: 0 });
    for (const messages_month of [0, 1.5, '10']) assert.strictEqual((await change('api', 'starter', { messages_month })).status, 400);
  });

  await t.test('a plan someone else changed meanwhile is not overwritten, also when both save at once', async () => {
    for (const [kind, code] of [['full', 'desk'], ['api', 'starter']]) {
      const stale = (await list(kind)).find((p) => p.code === code).updated_at;
      await ok(kind, code, { price_inr: 500 });
      const late = await change(kind, code, { price_inr: 600 }, { updated_at: stale });
      assert.deepStrictEqual([late.status, late.body.code], [409, 'PLAN_CHANGED']);
      const both = await Promise.all([change(kind, code, { price_inr: 700 }), change(kind, code, { price_inr: 701 })]);
      assert.deepStrictEqual(both.map((r) => r.status).sort(), [200, 409]);
    }
  });

  await t.test('history and audit hold the old and new values, never the password', async () => {
    await ok('api', 'growth', { price_inr: 899, name: 'Growth' });
    const [row] = (await request(app).get('/api/admin/billing/plan-history?kind=api').set(bearer(founder))).body.history;
    assert.deepStrictEqual([row.code, row.by, row.changes], ['growth', 'Founder', [{ field: 'price_inr', from: 799, to: 899 }]]);
    assert.strictEqual((await request(app).get('/api/admin/billing/plan-history?kind=toString').set(bearer(founder))).status, 400);
    assert.ok(!JSON.stringify(await sys(() => AuditEvents.find({}).lean())).includes(PASSWORD));
  });

  await t.test('seeding never overwrites an edited API plan, and the rules see a change at once', async () => {
    await ok('api', 'starter', { price_inr: 350, messages_month: 12000 });
    await apiPlans.ensureDefaultApiPlans();
    assert.strictEqual(rules.API_PLANS.starter.price_inr, 350);
    assert.strictEqual(rules.usageSummary({ row: null, month: '2026-12', apiPlanCode: 'starter' }).messages_left, 12000);
    assert.strictEqual(await sys(() => ApiPlans.countDocuments({})), 3);
    assert.strictEqual(await sys(() => Plans.countDocuments({})), 3, 'API plans never appear as full-app plans');
  });

  await t.test('every price list shows the same server prices', async () => {
    await ok('api', 'growth', { price_inr: 888 });
    await ok('api', 'scale', { is_active: false });
    const wanted = [['starter', 299], ['growth', 888]];
    const shape = (rows) => rows.map((p) => [p.code, p.price_inr]);
    assert.deepStrictEqual(shape((await request(app).get('/api/billing/plans').set(bearer(owner))).body.api_plans), wanted);
    assert.deepStrictEqual(shape((await request(app).get('/api/api-keys/usage').set(bearer(owner))).body.api_plans), wanted);
    assert.deepStrictEqual(shape((await request(app).get('/api/public/plans')).body.api_plans), wanted);
  });

  await t.test('upgrade after a price change: the credit is what was paid, not the new price', async () => {
    await pay('subscription', 'desk'); // paid 799
    await halfway('full');
    await ok('full', 'desk', { price_inr: 1599 });
    near((await order('subscription', 'whatsapp')).body.order.base_paise, 199900 - 79900 / 2, 'full app');

    await pay('api_plan', 'starter'); // paid 299
    await halfway('api');
    await ok('api', 'starter', { price_inr: 699 });
    near((await order('api_plan', 'growth')).body.order.base_paise, (79900 - 29900) / 2, 'API');
  });

  await t.test('older rows without a saved price keep the old one when staff change the plan', async () => {
    await pay('subscription', 'desk');
    await halfway('full');
    await runAsTenant(1, () => Subscriptions.updateOne({}, { $unset: { periods: '' } }));
    await ok('full', 'desk', { price_inr: 1599, seats_included: 1, ai_replies_month: 5 });
    near((await order('subscription', 'whatsapp')).body.order.base_paise, 199900 - 79900 / 2, 'full app');
    assert.strictEqual((await subscriptions.active(1)).plan.ai_replies_month, 200);

    await sys(() => Tenants.updateOne({ id: 1 }, { $set: { 'messaging_api.api_plan': 'starter', 'messaging_api.api_plan_until': new Date(Date.now() + 15 * DAY) } }));
    await ok('api', 'starter', { price_inr: 699, messages_month: 100 });
    near((await order('api_plan', 'growth')).body.order.base_paise, (79900 - 29900) / 2, 'API');
    assert.strictEqual((await held()).messages_month, 10000);
  });

  await t.test('a renewal at a new price: each part keeps its own price and messages', async () => {
    await pay('api_plan', 'starter');
    await ok('api', 'starter', { price_inr: 599, messages_month: 5000 });
    await pay('api_plan', 'starter');
    const settings = gate.settingsOf(await tenant());
    assert.deepStrictEqual(settings.api_plan_periods.map((p) => [p.price_paise, p.terms.messages_month]), [[29900, 10000], [59900, 5000]]);
    assert.strictEqual(apiPlans.held(settings).messages_month, 10000);
    assert.strictEqual(apiPlans.held(settings, new Date(Date.now() + 31 * DAY)).messages_month, 5000);
    // 60 days left, half bought at 299 and half at 599.
    near(orders.apiPlanQuote({ settings, next: rules.API_PLANS.growth }).base_paise, 2 * 79900 - 29900 - 59900, 'upgrade');

    await pay('subscription', 'desk');
    await ok('full', 'desk', { price_inr: 999 });
    await pay('subscription', 'desk');
    assert.deepStrictEqual((await sub()).periods.map((p) => p.price_paise), [79900, 99900]);
    assert.strictEqual((await sub()).price_inr, 999);
  });

  await t.test('two upgrades in one period: the second counts from the price of the first', async () => {
    await pay('api_plan', 'starter');
    await halfway('api');
    await pay('api_plan', 'growth');
    await ok('api', 'growth', { price_inr: 1500 });
    near((await order('api_plan', 'scale')).body.order.base_paise, (199900 - 79900) / 2, 'API');
    await pay('subscription', 'desk');
    await halfway('full');
    await pay('subscription', 'whatsapp');
    await ok('full', 'whatsapp', { price_inr: 3000 });
    near((await order('subscription', 'complete')).body.order.base_paise, 399900 - 199900 / 2, 'full app');
  });

  await t.test('an order made before a change completes at its own amount, with its allowance and invoice', async () => {
    for (const [purpose, kind, code] of [['subscription', 'full', 'desk'], ['api_plan', 'api', 'starter']]) {
      const before = (await order(purpose, code)).body;
      await ok(kind, code, { price_inr: 5000, is_active: false, ...(kind === 'api' ? { messages_month: 50 } : { ai_replies_month: 1 }) });
      assert.strictEqual((await verify(before.checkout.order_id)).status, 200);
      const row = await runAsTenant(1, () => BillingOrders.findOne({ id: before.order.id }).lean());
      const base = kind === 'api' ? 29900 : 79900;
      assert.deepStrictEqual([row.status, row.base_paise, row.amount_paise], ['fulfilled', base, Math.round(base * 1.18)]);
      const invoice = await runAsTenant(1, () => Invoices.findOne({ billing_order_id: row.id }).lean());
      assert.strictEqual(invoice.total_paise ?? invoice.amount_paise, Math.round(base * 1.18));
    }
    assert.strictEqual((await sub()).price_inr, 799);
    assert.strictEqual((await subscriptions.active(1)).plan.ai_replies_month, 200);
    assert.deepStrictEqual([(await held()).messages_month, (await held()).price_inr], [10000, 299]);
  });

  await t.test('allowances: a cut waits for the end of the period, a raise applies at once', async () => {
    await pay('api_plan', 'starter');
    await ok('api', 'starter', { messages_month: 200 });
    assert.strictEqual((await held()).messages_month, 10000);
    assert.strictEqual((await request(app).get('/api/api-keys/usage').set(bearer(owner))).body.messages_left, 10000);
    await ok('api', 'starter', { messages_month: 20000 });
    assert.strictEqual((await held()).messages_month, 20000);
    await pay('subscription', 'whatsapp');
    await ok('full', 'whatsapp', { seats_included: 1, ai_replies_month: 10 });
    assert.strictEqual(await billing.seatLimit(1), 2);
    await ok('full', 'whatsapp', { seats_included: 7, ai_replies_month: -1 });
    const { plan } = await subscriptions.active(1);
    assert.deepStrictEqual([plan.seats_included, plan.ai_replies_month], [7, -1]);
  });

  await t.test('prices in another order: Growth cheaper than Starter is still the bigger plan', async () => {
    await pay('api_plan', 'starter');
    await ok('api', 'growth', { price_inr: 99 });
    const up = await order('api_plan', 'growth');
    assert.deepStrictEqual([up.status, up.body.order.base_paise, up.body.order.upgrade], [201, 100, true]);
    await pay('api_plan', 'growth');
    const down = await order('api_plan', 'starter');
    assert.deepStrictEqual([down.status, down.body.code], [409, 'DOWNGRADE_AT_RENEWAL']);
    await pay('subscription', 'whatsapp');
    await ok('full', 'desk', { price_inr: 9000 });
    assert.strictEqual((await order('subscription', 'desk')).body.code, 'DOWNGRADE_AT_RENEWAL');
  });

  await t.test('an inactive plan cannot be bought or renewed online; a running customer keeps it', async () => {
    await pay('api_plan', 'starter');
    await pay('subscription', 'desk');
    await ok('api', 'starter', { is_active: false });
    await ok('full', 'desk', { is_active: false });
    assert.strictEqual((await order('api_plan', 'starter')).status, 400);
    assert.strictEqual((await order('subscription', 'desk')).status, 400);
    assert.strictEqual((await held()).messages_month, 10000);
    assert.ok(await subscriptions.active(1));
    await halfway('api');
    await sys(() => Tenants.updateOne({ id: 1 }, { $set: { 'messaging_api.api_plan_until': new Date(Date.now() + DAY) } }));
    const due = await runAsTenant(1, () => billing.renewals.due());
    assert.strictEqual(due.items.find((i) => i.kind === 'api_plan').price, null);
  });

  await t.test('staff grants, extra days and settings keep the saved price and messages', async () => {
    const post = (path, body) => request(app).post(`/api/admin/tenants/1/messaging-api/plan/${path}`).set(bearer(founder)).send({ note: 'test', ...body });
    assert.strictEqual((await post('grant', { plan_code: 'starter', days: 10 })).status, 200);
    await ok('api', 'starter', { messages_month: 5 });
    assert.strictEqual((await post('extend', { days: 5 })).status, 200);
    const settings = gate.settingsOf(await tenant());
    assert.strictEqual(settings.api_plan_periods.length, 1);
    assert.strictEqual(new Date(settings.api_plan_periods[0].until).getTime(), settings.api_plan_until.getTime());
    await runAsTenant(1, () => require('../models').Clients.create({ id: 10, tenant_id: 1, name: 'Brand 1', phone_number_id: '12345' }));
    const saved = await request(app).put('/api/admin/tenants/1/messaging-api').set(bearer(founder)).send({ enabled: true, approved_phone_number_ids: ['12345'], api_plan: 'starter' });
    assert.strictEqual(saved.status, 200, JSON.stringify(saved.body));
    assert.strictEqual((await held()).messages_month, 10000);
    await pay('subscription', 'desk');
    await ok('full', 'desk', { ai_replies_month: 3 });
    await subscriptions.extendDays({ tenantId: 1, days: 30 });
    assert.strictEqual((await subscriptions.active(1, new Date(Date.now() + 45 * DAY))).plan.ai_replies_month, 200);
  });

  await t.test('two paid orders of one workspace at the same time both count', async () => {
    const [a, b] = [(await order('api_plan', 'starter')).body, (await order('api_plan', 'starter')).body];
    const res = await Promise.all([verify(a.checkout.order_id), verify(b.checkout.order_id)]);
    assert.deepStrictEqual(res.map((r) => r.status), [200, 200]);
    const settings = gate.settingsOf(await tenant());
    near((settings.api_plan_until - Date.now()) / DAY, 60);
    assert.strictEqual(settings.api_plan_periods.length, 2);
  });
});
