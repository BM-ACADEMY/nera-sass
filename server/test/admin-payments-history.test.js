/**
 * Admin workspace page: payment history with invoices, and API plans granted
 * or extended by staff.
 *   GET  /api/admin/tenants/:id/billing?orders_limit=
 *   GET  /api/admin/tenants/:id/billing/invoices/:invoiceId
 *   POST /api/admin/tenants/:id/messaging-api/plan/grant | extend
 * In-memory MongoDB, nothing is sent.
 */
const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

const DAY = 86400000;
let app;

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.MFA_ENFORCED = 'false';
  await startTestDb();
  ({ app } = require('../server'));
});

test.after(async () => { await stopTestDb(); });
test.beforeEach(async () => { await clearCollections(); });

async function setup() {
  const { Users, Tenants, Clients, BillingOrders, AuditEvents } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { orders } = require('../services/billing');
  const sys = (fn) => runAsSystem(fn, 'test');
  const user = async (fields) => (await sys(() => Users.create({ is_active: true, token_version: 0, password_hash: 'x', ...fields }))).toObject();
  const staff = (role) => user({ tenant_id: null, is_platform_staff: true, staff_role: role, email: `${role}@nera.test`, name: role });
  const founder = await staff('founder');
  const ops = await staff('ops');
  const noRole = await staff('viewer'); // not a known staff role: no permissions
  const owner = await user({ tenant_id: 1, role: 'owner', email: 'owner@acme.test', name: 'Owner' });
  const api = (extra = {}) => ({ enabled: true, approved_phone_number_ids: ['111111111111111'], api_plan: null, ...extra });
  await sys(() => Tenants.create({ id: 1, name: 'Workspace 1', status: 'active', timezone: 'Asia/Kolkata', messaging_api: api() }));
  await sys(() => Tenants.create({ id: 2, name: 'Workspace 2', status: 'active', timezone: 'Asia/Kolkata', messaging_api: api({ enabled: false }) }));
  await runAsTenant(1, () => Clients.create({ id: 10, tenant_id: 1, name: 'Brand 1', phone_number_id: '111111111111111' }));

  let n = 0;
  const order = (tenantId, fields) => runAsTenant(tenantId, async () => {
    n += 1;
    return (await BillingOrders.create({ amount_paise: 94282, base_paise: 79900, gst_paise: 14382, gst_rate_percent: 18, razorpay_order_id: `order_${n}`, status: 'created', ...fields })).toObject();
  });
  // An API plan paid the real way: the order is fulfilled, the plan set and the invoice issued.
  const payApiPlan = async (tenantId, planCode, source = 'checkout') => {
    const row = await order(tenantId, { purpose: 'api_plan', plan_code: planCode, meta: { api_plan_days: 30 } });
    await runAsTenant(tenantId, () => orders.fulfil(row, { paymentId: `pay_${row.id}`, source }));
    return row;
  };
  const as = (u) => ({ Authorization: `Bearer ${makeToken(u)}` });
  const get = (u, path) => request(app).get(`/api/admin/tenants/${path}`).set(as(u));
  const post = (u, path, body) => request(app).post(`/api/admin/tenants/${path}`).set(as(u)).send(body);
  const setApi = (value) => sys(() => Tenants.updateOne({ id: 1 }, { $set: { messaging_api: api(value) } }));
  const events = (event) => sys(() => AuditEvents.find({ event }).lean());
  return { founder, ops, noRole, owner, order, payApiPlan, get, post, setApi, events, as };
}

const near = (value, expected) => assert.ok(Math.abs(new Date(value).getTime() - expected) < 60000, `${value} vs ${new Date(expected).toISOString()}`);

test('Billing view: plan and API plan orders carry their invoice; top-ups and unpaid orders do not', async () => {
  const { ops, order, payApiPlan, get } = await setup();
  const { runAsTenant } = require('../services/tenantContext');
  const billing = require('../services/billing');
  await billing.plans.ensureDefaultPlans();
  const plan = await billing.plans.planByCode('desk');
  const sub = await order(1, { purpose: 'subscription', plan_id: plan.id, plan_code: 'desk' });
  await runAsTenant(1, () => billing.orders.fulfil(sub, { paymentId: 'pay_sub', source: 'webhook' }));
  await payApiPlan(1, 'growth');
  await order(1, { purpose: 'wallet_topup', status: 'paid', gst_paise: 0, razorpay_payment_id: 'pay_top' });
  await order(1, { purpose: 'api_plan', plan_code: 'scale', meta: { upgrade: true } });
  await payApiPlan(2, 'starter');

  const res = await get(ops, '1/billing');
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  const [unpaid, topup, apiPlan, subscription] = res.body.orders;
  assert.strictEqual(res.body.orders.length, 4, 'only this workspace');
  assert.match(subscription.invoice_number, /^AV\/\d\d-\d\d\/\d{4}$/);
  assert.match(apiPlan.invoice_number, /^AV\/\d\d-\d\d\/\d{4}$/);
  assert.notStrictEqual(apiPlan.invoice_id, subscription.invoice_id);
  assert.deepStrictEqual([subscription.fulfilled_by, subscription.razorpay_payment_id], ['webhook', 'pay_sub']);
  assert.deepStrictEqual([apiPlan.fulfilled_by, apiPlan.gst_paise, apiPlan.api_plan_days], ['checkout', 14382, 30]);
  assert.deepStrictEqual([topup.invoice_id, topup.invoice_number, topup.status], [null, null, 'paid']);
  assert.deepStrictEqual([unpaid.invoice_id, unpaid.upgrade, unpaid.status], [null, true, 'created']);
});

test('Billing view: orders_limit defaults to 20 and stops at 100', async () => {
  const { ops, order, get } = await setup();
  for (let i = 0; i < 103; i += 1) await order(1, { purpose: 'wallet_topup' });
  const count = async (query) => (await get(ops, `1/billing${query}`)).body.orders.length;
  assert.strictEqual(await count(''), 20);
  assert.strictEqual(await count('?orders_limit=5'), 5);
  assert.strictEqual(await count('?orders_limit=100000'), 100);
  assert.strictEqual(await count('?orders_limit=abc'), 20);
  assert.strictEqual(await count('?orders_limit=-3'), 1);
});

test('Admin invoice page: own workspace only, safe headers, billing permission needed', async () => {
  const { ops, noRole, owner, payApiPlan, get } = await setup();
  await payApiPlan(1, 'growth');
  await payApiPlan(2, 'starter');
  const id1 = (await get(ops, '1/billing')).body.orders[0].invoice_id;
  const id2 = (await get(ops, '2/billing')).body.orders[0].invoice_id;

  const page = await get(ops, `1/billing/invoices/${id1}`);
  assert.strictEqual(page.status, 200);
  assert.match(page.headers['content-type'], /text\/html/);
  assert.match(page.text, /TAX INVOICE/);
  assert.match(page.text, /Growth API plan/);
  assert.strictEqual(page.headers['cache-control'], 'no-store');
  assert.strictEqual(page.headers['x-content-type-options'], 'nosniff');
  assert.strictEqual(page.headers['content-security-policy'], "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");

  assert.strictEqual((await get(ops, `1/billing/invoices/${id2}`)).status, 404, 'an invoice of another workspace');
  assert.strictEqual((await get(ops, '1/billing/invoices/abc')).status, 404);
  assert.strictEqual((await get(ops, `999/billing/invoices/${id1}`)).status, 404);
  assert.strictEqual((await get(noRole, `1/billing/invoices/${id1}`)).status, 403);
  assert.strictEqual((await get(owner, `1/billing/invoices/${id1}`)).status, 403);
});

test('Grant: sets the plan and end date, no payment, audited; needs the API on, a plan, days and a note', async () => {
  const { founder, get, post, events } = await setup();
  const { BillingOrders, Invoices } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const body = { plan_code: 'growth', days: 45, note: 'Pilot customer' };
  const grant = (changes, id = 1) => post(founder, `${id}/messaging-api/plan/grant`, { ...body, ...changes });

  assert.strictEqual((await grant({ plan_code: 'huge' })).status, 400);
  assert.strictEqual((await grant({ plan_code: 'constructor' })).status, 400);
  for (const days of [0, 367, 1.5, 'x', undefined]) assert.strictEqual((await grant({ days })).status, 400, `days ${days}`);
  for (const note of [undefined, ' ab ', 'x'.repeat(301)]) assert.strictEqual((await grant({ note })).status, 400);
  const off = await grant({}, 2);
  assert.strictEqual(off.status, 409);
  assert.strictEqual(off.body.code, 'MESSAGING_API_NOT_ENABLED');
  assert.strictEqual((await grant({}, 999)).status, 404);
  assert.strictEqual((await events('MESSAGING_API_PLAN_GRANTED')).length, 0);

  const ok = await grant({});
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
  assert.strictEqual(ok.body.api_plan, 'growth');
  assert.strictEqual(ok.body.api_plan_source, 'granted');
  near(ok.body.api_plan_until, Date.now() + 45 * DAY);

  const view = (await get(founder, '1/messaging-api')).body;
  assert.strictEqual(view.messaging_api.api_plan, 'growth');
  assert.strictEqual(view.messaging_api.api_plan_until, ok.body.api_plan_until);
  assert.strictEqual(view.messaging_api.changed_by, founder.id);
  assert.deepStrictEqual(view.messaging_api.approved_phone_number_ids, ['111111111111111']);
  assert.strictEqual(view.api_plan_source, 'granted');

  const [event] = await events('MESSAGING_API_PLAN_GRANTED');
  assert.strictEqual(event.tenant_id, 1);
  assert.strictEqual(event.actor_user_id, founder.id);
  assert.deepStrictEqual([event.meta.api_plan, event.meta.days, event.meta.note], ['growth', 45, 'Pilot customer']);
  assert.strictEqual(await runAsSystem(() => BillingOrders.countDocuments({}), 'test'), 0);
  assert.strictEqual(await runAsSystem(() => Invoices.countDocuments({}), 'test'), 0);
});

test('Extend: adds to what is left, counts from now when lapsed, refused without an end date; audited', async () => {
  const { founder, post, setApi, events } = await setup();
  const extend = (body = { days: 10, note: 'Service issue' }) => post(founder, '1/messaging-api/plan/extend', body);

  let res = await extend();
  assert.deepStrictEqual([res.status, res.body.code], [409, 'NO_API_PLAN']);
  await setApi({ api_plan: 'growth' });
  res = await extend();
  assert.deepStrictEqual([res.status, res.body.code], [409, 'API_PLAN_NO_END_DATE']);
  assert.strictEqual((await events('MESSAGING_API_PLAN_EXTENDED')).length, 0);

  const until = Date.now() + 5 * DAY;
  await setApi({ api_plan: 'growth', api_plan_until: new Date(until) });
  assert.strictEqual((await extend({ days: 10 })).status, 400, 'a note is required');
  assert.strictEqual((await extend({ days: 0, note: 'Service issue' })).status, 400);
  res = await extend();
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.strictEqual(new Date(res.body.api_plan_until).getTime(), until + 10 * DAY);

  await setApi({ api_plan: 'growth', api_plan_until: new Date(Date.now() - 40 * DAY) });
  res = await extend();
  assert.strictEqual(res.body.api_plan, 'growth', 'the plan runs again');
  near(res.body.api_plan_until, Date.now() + 10 * DAY);

  const logged = await events('MESSAGING_API_PLAN_EXTENDED');
  assert.strictEqual(logged.length, 2);
  assert.ok(logged.every((e) => e.actor_user_id === founder.id && e.meta.days === 10 && e.meta.note === 'Service issue'));
});

test('Extend: two at once never lose days', async () => {
  const { founder, post, get, setApi } = await setup();
  const until = Date.now() + 5 * DAY;
  await setApi({ api_plan: 'growth', api_plan_until: new Date(until) });
  const results = await Promise.all([1, 2].map(() => post(founder, '1/messaging-api/plan/extend', { days: 10, note: 'Two clicks' })));
  const done = results.filter((r) => r.status === 200).length;
  assert.ok(done >= 1 && results.every((r) => [200, 409].includes(r.status)));
  const view = (await get(founder, '1/messaging-api')).body;
  assert.strictEqual(new Date(view.messaging_api.api_plan_until).getTime(), until + done * 10 * DAY);
});

test('Plan source: paid, then granted over it, then paid again; staff plan has no end date', async () => {
  const { founder, payApiPlan, get, post, as } = await setup();
  const source = async () => (await get(founder, '1/messaging-api')).body.api_plan_source;
  const save = (plan) => request(app).put('/api/admin/tenants/1/messaging-api').set(as(founder)).send({ enabled: true, approved_phone_number_ids: ['111111111111111'], api_plan: plan });
  assert.strictEqual(await source(), null);
  await payApiPlan(1, 'growth');
  assert.strictEqual(await source(), 'paid');
  assert.strictEqual((await post(founder, '1/messaging-api/plan/extend', { days: 3, note: 'Goodwill' })).body.api_plan_source, 'paid');

  assert.strictEqual((await post(founder, '1/messaging-api/plan/grant', { plan_code: 'growth', days: 60, note: 'Free now' })).status, 200);
  assert.strictEqual(await source(), 'granted');
  await save('growth'); // saving other settings keeps the end date and where it came from
  assert.strictEqual(await source(), 'granted');
  await payApiPlan(1, 'growth');
  assert.strictEqual(await source(), 'paid');

  await save('scale');
  assert.strictEqual(await source(), 'staff');
  assert.strictEqual((await get(founder, '1/messaging-api')).body.messaging_api.api_plan_until, null);
});

test('PUT: picking a plan that has ended gives it again with no end date', async () => {
  const { founder, get, setApi, as } = await setup();
  await setApi({ api_plan: 'growth', api_plan_until: new Date(Date.now() - DAY) });
  await request(app).put('/api/admin/tenants/1/messaging-api').set(as(founder)).send({ enabled: true, approved_phone_number_ids: ['111111111111111'], api_plan: 'growth' });
  const { messaging_api: saved } = (await get(founder, '1/messaging-api')).body;
  assert.deepStrictEqual([saved.api_plan, saved.api_plan_until], ['growth', null]);
});

test('Grant and extend: refused without platform.messaging_api.manage', async () => {
  const { ops, noRole, owner, post, setApi, get, founder } = await setup();
  const until = new Date(Date.now() + 5 * DAY);
  await setApi({ api_plan: 'growth', api_plan_until: until });
  for (const u of [ops, noRole, owner]) {
    assert.strictEqual((await post(u, '1/messaging-api/plan/grant', { plan_code: 'scale', days: 5, note: 'nope nope' })).status, 403);
    assert.strictEqual((await post(u, '1/messaging-api/plan/extend', { days: 5, note: 'nope nope' })).status, 403);
  }
  const { messaging_api: same } = (await get(founder, '1/messaging-api')).body;
  assert.deepStrictEqual([same.api_plan, new Date(same.api_plan_until).getTime()], ['growth', until.getTime()]);
});
