/**
 * Staff view of the Messaging API switch (admin workspace page):
 *   GET /api/admin/tenants/:id/messaging-api   settings, changed_at/by, this month's usage
 *   PUT /api/admin/tenants/:id/messaging-api   founder only, number required to switch on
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
test.beforeEach(async () => {
  await clearCollections();
  delete process.env.PLATFORM_WA_PHONE_NUMBER_ID;
  await refreshPlatform();
});

// Reloads the "Use for admin WhatsApp" pick from the (test) database.
const refreshPlatform = () => require('../services/tenantContext').runAsSystem(() => require('../services/platformInbox').refreshPlatformNumber(), 'test');

async function setup() {
  const { Users, Tenants, Clients, MessagingApiUsage } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const sys = (fn) => runAsSystem(fn, 'test');
  const user = async (fields) => (await sys(() => Users.create({ is_active: true, token_version: 0, password_hash: 'x', ...fields }))).toObject();
  const founder = await user({ tenant_id: null, is_platform_staff: true, staff_role: 'founder', email: 'founder@nera.test', name: 'Founder' });
  const ops = await user({ tenant_id: null, is_platform_staff: true, staff_role: 'ops', email: 'ops@nera.test', name: 'Ops' });
  await sys(() => Tenants.create({ id: 1, name: 'Workspace 1', status: 'active', timezone: 'Asia/Kolkata' }));
  await sys(() => Tenants.create({ id: 2, name: 'Workspace 2', status: 'active', timezone: 'Asia/Kolkata' }));
  const month = require('../services/messagingApiRules').indiaMonth();
  await runAsTenant(1, () => MessagingApiUsage.create({ month, otp: 7, notification: 3, total: 10 }));
  await runAsTenant(2, () => MessagingApiUsage.create({ month, otp: 99, notification: 0, total: 99 }));
  const as = (u) => ({ Authorization: `Bearer ${makeToken(u)}` });
  const connect = (tenantId, phoneNumberId) => runAsTenant(tenantId, () => Clients.create({ id: tenantId * 10, tenant_id: tenantId, name: `Brand ${tenantId}`, phone_number_id: phoneNumberId, whatsapp_number: `91900000000${tenantId}` }));
  const put = (tenantId, body, user = founder) => request(app).put(`/api/admin/tenants/${tenantId}/messaging-api`).set(as(user)).send({ api_plan: 'starter', ...body });
  const saved = async (tenantId) => (await sys(() => Tenants.findOne({ id: tenantId }).lean())).messaging_api;
  return { founder, ops, as, month, sys, connect, put, saved };
}

test('GET messaging-api: founder sees settings and own-month usage of that workspace only', async () => {
  const { founder, as, month, connect } = await setup();
  await connect(1, '111111111111111');
  let res = await request(app).get('/api/admin/tenants/1/messaging-api').set(as(founder));
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.deepStrictEqual(res.body.messaging_api, { enabled: false, approved_phone_number_ids: [], api_plan: null, api_plan_until: null, changed_at: null, changed_by: null, changed_by_name: null });
  assert.strictEqual(res.body.usage.month, month);
  assert.deepStrictEqual(res.body.usage.used, { otp: 7, notification: 3, total: 10 });
  assert.strictEqual(res.body.usage.plan, null);
  assert.deepStrictEqual(res.body.api_plans.map((p) => p.code), ['starter', 'growth', 'scale']);

  const put = await request(app).put('/api/admin/tenants/1/messaging-api').set(as(founder))
    .send({ enabled: true, approved_phone_number_ids: ['111111111111111'], api_plan: 'growth' });
  assert.strictEqual(put.status, 200, JSON.stringify(put.body));

  res = await request(app).get('/api/admin/tenants/1/messaging-api').set(as(founder));
  assert.strictEqual(res.body.messaging_api.enabled, true);
  assert.strictEqual(res.body.messaging_api.api_plan, 'growth');
  assert.strictEqual(res.body.messaging_api.changed_by, founder.id);
  assert.strictEqual(res.body.messaging_api.changed_by_name, 'Founder');
  assert.ok(res.body.messaging_api.changed_at);
  assert.strictEqual(res.body.usage.plan.code, 'growth');
  assert.strictEqual(res.body.usage.messages_left, 30000 - 10);
});

test('GET messaging-api: other staff are refused, unknown workspace is 404', async () => {
  const { founder, ops, as } = await setup();
  assert.strictEqual((await request(app).get('/api/admin/tenants/1/messaging-api').set(as(ops))).status, 403);
  assert.strictEqual((await request(app).put('/api/admin/tenants/1/messaging-api').set(as(ops)).send({ enabled: false })).status, 403);
  assert.strictEqual((await request(app).get('/api/admin/tenants/999/messaging-api').set(as(founder))).status, 404);
});

test('PUT messaging-api: switching on needs a number; switching off keeps plan and numbers', async () => {
  const { founder, as, connect } = await setup();
  const put = (body) => request(app).put('/api/admin/tenants/1/messaging-api').set(as(founder)).send(body);
  assert.strictEqual((await put({ enabled: true, approved_phone_number_ids: [] })).status, 400);
  await connect(1, '111111111111111');
  assert.strictEqual((await put({ enabled: true, approved_phone_number_ids: ['111111111111111'], api_plan: 'scale' })).status, 200);
  const off = await put({ enabled: false, approved_phone_number_ids: ['111111111111111'], api_plan: 'scale' });
  assert.strictEqual(off.status, 200);
  assert.strictEqual(off.body.messaging_api.enabled, false);
  assert.strictEqual(off.body.messaging_api.api_plan, 'scale');
  assert.deepStrictEqual(off.body.messaging_api.approved_phone_number_ids, ['111111111111111']);
});

test('Connected WhatsApp number: listed on GET and used when switching on with none listed', async () => {
  const { founder, as } = await setup();
  const { Clients } = require('../models');
  const { runAsTenant } = require('../services/tenantContext');
  await runAsTenant(2, () => Clients.create({ id: 20, tenant_id: 2, name: 'Brand 2', phone_number_id: '1423662627506348', whatsapp_number: '919360512347' }));
  const get = await request(app).get('/api/admin/tenants/2/messaging-api').set(as(founder));
  assert.deepStrictEqual(get.body.connected_numbers, [{ phone_number_id: '1423662627506348', whatsapp_number: '919360512347', name: 'Brand 2' }]);
  const none = await request(app).get('/api/admin/tenants/1/messaging-api').set(as(founder));
  assert.deepStrictEqual(none.body.connected_numbers, []);
  const on = await request(app).put('/api/admin/tenants/2/messaging-api').set(as(founder)).send({ enabled: true, approved_phone_number_ids: [], api_plan: 'starter' });
  assert.strictEqual(on.status, 200, JSON.stringify(on.body));
  assert.deepStrictEqual(on.body.messaging_api.approved_phone_number_ids, ['1423662627506348']);
});

const A = '111111111111111';
const B = '222222222222222';

test('PUT messaging-api: ops staff cannot save numbers', async () => {
  const { ops, connect, put, saved } = await setup();
  await connect(1, A);
  assert.strictEqual((await put(1, { enabled: true, approved_phone_number_ids: [A] }, ops)).status, 403);
  assert.ok(!(await saved(1)));
});

test('PUT messaging-api: another workspace\'s number, an unknown one, or a mix is refused and nothing is saved', async () => {
  const { connect, put, saved } = await setup();
  await connect(1, A);
  await connect(2, B);
  for (const ids of [[B], ['999999999999999'], [A, B]]) {
    for (const enabled of [true, false]) {
      const res = await put(1, { enabled, approved_phone_number_ids: ids });
      assert.strictEqual(res.status, 400, JSON.stringify(res.body));
      assert.strictEqual(res.body.code, 'NUMBER_NOT_IN_WORKSPACE');
      assert.ok(!res.body.error.includes(A), 'only the wrong numbers are named');
    }
  }
  assert.ok(!(await saved(1)));
  const own = await put(1, { enabled: true, approved_phone_number_ids: [A] });
  assert.strictEqual(own.status, 200, JSON.stringify(own.body));
  assert.deepStrictEqual((await saved(1)).approved_phone_number_ids, [A]);
  assert.strictEqual((await put(999, { enabled: true, approved_phone_number_ids: [A] })).status, 404);
});

test('PUT messaging-api: Afra\'s own number is refused, from the server settings or picked in WhatsApp Numbers', async () => {
  const { sys, connect, put, saved } = await setup();
  const { MetaWhatsappPhoneNumbers } = require('../models');
  await connect(1, A);
  const refused = async () => {
    const listed = await put(1, { enabled: true, approved_phone_number_ids: [A] });
    assert.strictEqual(listed.status, 400, JSON.stringify(listed.body));
    assert.strictEqual(listed.body.code, 'PLATFORM_NUMBER');
    // None listed: it is not filled in from the connected numbers either.
    assert.strictEqual((await put(1, { enabled: true, approved_phone_number_ids: [] })).status, 400);
    assert.ok(!(await saved(1)));
  };
  process.env.PLATFORM_WA_PHONE_NUMBER_ID = A;
  await refused();
  delete process.env.PLATFORM_WA_PHONE_NUMBER_ID;
  await sys(() => MetaWhatsappPhoneNumbers.create({ phone_number_id: A, waba_id: 'WABA_P', platform_inbox: true }));
  await refreshPlatform();
  await refused();
});

test('PUT messaging-api: switching off works after the number was disconnected; switching on again does not', async () => {
  const { sys, connect, put, saved } = await setup();
  const { Clients } = require('../models');
  await connect(1, A);
  assert.strictEqual((await put(1, { enabled: true, approved_phone_number_ids: [A] })).status, 200);
  await sys(() => Clients.updateOne({ id: 10 }, { $set: { phone_number_id: null } }));
  assert.strictEqual((await put(1, { enabled: false, approved_phone_number_ids: [A] })).status, 200);
  assert.strictEqual((await saved(1)).enabled, false);
  assert.strictEqual((await put(1, { enabled: true, approved_phone_number_ids: [A] })).body.code, 'NUMBER_NOT_IN_WORKSPACE');
});
