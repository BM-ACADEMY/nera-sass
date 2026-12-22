/**
 * Admin Payments page: Razorpay payments of every workspace.
 *   GET /api/admin/billing/payments
 *   GET /api/admin/billing/invoices/:invoiceId
 * In-memory MongoDB, nothing is sent.
 */
const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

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

// Three workspaces: 1 and 3 Full (3 has no stored type), 2 API only.
async function setup() {
  const { Users, Tenants, BillingOrders } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { orders } = require('../services/billing');
  const sys = (fn) => runAsSystem(fn, 'test');
  const user = async (fields) => (await sys(() => Users.create({ is_active: true, token_version: 0, password_hash: 'x', ...fields }))).toObject();
  const staff = (role) => user({ tenant_id: null, is_platform_staff: true, staff_role: role, email: `${role}@nera.test`, name: role });
  const ops = await staff('ops');
  const noRole = await staff('viewer'); // not a known staff role: no permissions
  const owner = await user({ tenant_id: 1, role: 'owner', email: 'owner@acme.test', name: 'Owner' });
  await sys(() => Tenants.create({ id: 1, name: 'Sunrise Dental', status: 'active', messaging_api: { enabled: true }, workspace_type: 'full' }));
  await sys(() => Tenants.create({ id: 2, name: 'Blue (Pay) API', status: 'active', messaging_api: { enabled: true }, workspace_type: 'api_only' }));
  await sys(() => Tenants.create({ id: 3, name: 'Old Shop', status: 'active', messaging_api: { enabled: true } }));
  await sys(() => Tenants.collection.updateOne({ id: 3 }, { $unset: { workspace_type: '' } }));

  const order = (tenantId, key, fields) => runAsTenant(tenantId, async () => (await BillingOrders.create({
    amount_paise: 94282, base_paise: 79900, gst_paise: 14382, gst_rate_percent: 18, razorpay_order_id: `order_${key}`, status: 'created', ...fields,
  })).toObject());
  const pay = async (tenantId, key, fields) => {
    const row = await order(tenantId, key, { purpose: 'api_plan', plan_code: 'growth', meta: { api_plan_days: 30 }, ...fields });
    await runAsTenant(tenantId, () => orders.fulfil(row, { paymentId: `pay_${key}`, source: 'webhook' }));
    return row;
  };
  const get = (u, path) => request(app).get(`/api/admin/billing/${path}`).set({ Authorization: `Bearer ${makeToken(u)}` });
  const list = async (query = '') => {
    const res = await get(ops, `payments${query}`);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    return res.body;
  };
  const keys = async (query) => (await list(query)).payments.map((p) => p.razorpay_order_id.replace('order_', ''));
  return { ops, noRole, owner, order, pay, get, list, keys };
}

async function seed({ order, pay }) {
  await pay(1, 'a1', {});
  await pay(2, 'b1', { plan_code: 'starter', amount_paise: 11800, base_paise: 10000, gst_paise: 1800 });
  await order(1, 'a2', { purpose: 'wallet_topup', status: 'paid', amount_paise: 50000, base_paise: null, gst_paise: 0, razorpay_payment_id: 'pay_a2' });
  await order(2, 'b2', { purpose: 'api_plan', plan_code: 'scale', meta: { upgrade: true } });
  await order(3, 'c1', { purpose: 'subscription', plan_code: 'desk', status: 'failed' });
}

test('Payments: every workspace, newest first, with workspace, invoice and totals of paid money', async () => {
  const t = await setup();
  await seed(t);
  const body = await t.list();
  assert.deepStrictEqual(body.payments.map((p) => p.razorpay_order_id), ['order_c1', 'order_b2', 'order_a2', 'order_b1', 'order_a1']);
  assert.deepStrictEqual([body.total, body.page, body.limit], [5, 1, 50]);
  assert.deepStrictEqual(body.totals, { paid_paise: 94282 + 11800, gst_paise: 14382 + 1800, count_paid: 2 });

  const [c1, b2, a2, b1, a1] = body.payments;
  assert.deepStrictEqual([c1, b2, a2, b1].map((p) => p.status), ['failed', 'unpaid', 'pending', 'paid']);
  assert.deepStrictEqual([c1.workspace_name, c1.workspace_type], ['Old Shop', 'full'], 'no stored type means Full');
  assert.deepStrictEqual([b1.tenant_id, b1.workspace_name, b1.workspace_type], [2, 'Blue (Pay) API', 'api_only']);
  assert.match(a1.invoice_number, /^AV\/\d\d-\d\d\/\d{4}$/);
  assert.match(b1.invoice_number, /^AV\/\d\d-\d\d\/\d{4}$/);
  assert.notStrictEqual(a1.invoice_id, b1.invoice_id);
  assert.deepStrictEqual([a2.invoice_id, a2.invoice_number, a2.base_paise], [null, null, 50000]);
  assert.strictEqual(b2.upgrade, true);
  assert.deepStrictEqual(Object.keys(a1).sort(), ['amount_paise', 'api_plan_days', 'base_paise', 'created_at', 'fulfilled_at', 'fulfilled_by', 'gst_paise', 'id', 'invoice_id', 'invoice_number', 'plan_code', 'purpose', 'razorpay_order_id', 'razorpay_payment_id', 'status', 'tenant_id', 'upgrade', 'workspace_name', 'workspace_type']);
  assert.deepStrictEqual([a1.fulfilled_by, a1.razorpay_payment_id, a1.api_plan_days], ['webhook', 'pay_a1', 30]);
});

test('Payments: filters by status, type, workspace type, workspace and search; totals follow', async () => {
  const t = await setup();
  await seed(t);
  const { keys } = t;
  assert.deepStrictEqual(await keys('?status=paid'), ['b1', 'a1']);
  assert.deepStrictEqual(await keys('?status=pending'), ['a2']);
  assert.deepStrictEqual(await keys('?status=unpaid'), ['b2']);
  assert.deepStrictEqual(await keys('?status=failed'), ['c1']);
  assert.strictEqual((await keys('?status=all&purpose=all&workspace_type=all')).length, 5);
  assert.deepStrictEqual(await keys('?purpose=subscription'), ['c1']);
  assert.deepStrictEqual(await keys('?purpose=wallet_topup'), ['a2']);
  assert.deepStrictEqual(await keys('?purpose=api_plan&status=unpaid'), ['b2']);
  assert.deepStrictEqual(await keys('?workspace_type=api_only'), ['b2', 'b1']);
  assert.deepStrictEqual(await keys('?workspace_type=full'), ['c1', 'a2', 'a1']);
  assert.deepStrictEqual(await keys('?tenant_id=1'), ['a2', 'a1']);
  assert.deepStrictEqual(await keys('?tenant_id=1&workspace_type=api_only'), [], 'both filters apply');
  assert.deepStrictEqual(await keys('?q=PAY_A1'), ['a1']);
  assert.deepStrictEqual(await keys('?q=order_b2'), ['b2']);
  assert.deepStrictEqual(await keys('?q=sunrise'), ['a2', 'a1']);
  assert.deepStrictEqual(await keys(`?q=${encodeURIComponent('(pay)')}`), ['b2', 'b1'], 'the search is plain text');
  assert.deepStrictEqual(await keys('?q=sunrise&tenant_id=2'), []);
  assert.deepStrictEqual((await t.list('?tenant_id=2')).totals, { paid_paise: 11800, gst_paise: 1800, count_paid: 1 });
  assert.deepStrictEqual((await t.list('?status=unpaid')).totals, { paid_paise: 0, gst_paise: 0, count_paid: 0 });
});

test('Payments: from and to are whole days in India', async () => {
  const { order, keys } = await setup();
  const at = (key, time) => order(1, key, { purpose: 'wallet_topup', created_at: new Date(time) });
  await at('before', '2026-12-19T23:59:59+05:30');
  await at('start', '2026-12-20T00:00:00+05:30');
  await at('end', '2026-12-21T23:59:59+05:30');
  await at('after', '2026-12-22T00:00:00+05:30');
  assert.deepStrictEqual(await keys('?from=2026-12-20&to=2026-12-21'), ['end', 'start']);
  assert.deepStrictEqual(await keys('?from=2026-12-22'), ['after']);
  assert.deepStrictEqual(await keys('?to=2026-12-19'), ['before']);
});

test('Payments: pages; totals cover the whole filter; at most 100 a page', async () => {
  const { order, list, keys } = await setup();
  for (let i = 1; i <= 103; i += 1) await order(1, String(i), { purpose: 'wallet_topup', status: 'fulfilled', amount_paise: 100, gst_paise: 0 });
  assert.strictEqual((await keys('')).length, 50);
  assert.deepStrictEqual(await keys('?limit=2&page=2'), ['101', '100']);
  const last = await list('?page=3');
  assert.deepStrictEqual([last.payments.length, last.total, last.page, last.totals.paid_paise], [3, 103, 3, 10300]);
  const most = await list('?limit=5000');
  assert.deepStrictEqual([most.payments.length, most.limit], [100, 100]);
  assert.deepStrictEqual(await keys('?page=9'), []);
});

test('Payments: a filter that is not valid is refused, never ignored', async () => {
  const { ops, get } = await setup();
  for (const query of ['status=fulfilled', 'purpose=x', 'workspace_type=x', 'tenant_id=abc', 'tenant_id=0', 'from=20-12-2026', 'to=2026-02-31', 'page=0', 'limit=-1']) {
    assert.strictEqual((await get(ops, `payments?${query}`)).status, 400, query);
  }
});

test('Payments and invoices: refused without platform.billing.view', async () => {
  const { ops, noRole, owner, pay, get, list } = await setup();
  await pay(2, 'b1', {});
  const id = (await list()).payments[0].invoice_id;
  for (const u of [noRole, owner]) {
    assert.strictEqual((await get(u, 'payments')).status, 403);
    assert.strictEqual((await get(u, `invoices/${id}`)).status, 403);
  }
  assert.strictEqual((await request(app).get('/api/admin/billing/payments')).status, 401);

  const page = await get(ops, `invoices/${id}`);
  assert.strictEqual(page.status, 200);
  assert.match(page.headers['content-type'], /text\/html/);
  assert.match(page.text, /TAX INVOICE/);
  assert.strictEqual(page.headers['cache-control'], 'no-store');
  assert.strictEqual(page.headers['x-content-type-options'], 'nosniff');
  assert.strictEqual(page.headers['content-security-policy'], "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
  assert.strictEqual((await get(ops, 'invoices/999999')).status, 404);
  assert.strictEqual((await get(ops, 'invoices/abc')).status, 404);
});
