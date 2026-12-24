/**
 * Embedded Signup over HTTP (Task 1B): real server.js app, in-memory MongoDB,
 * dummy credentials, stubbed Meta. Covers who may connect, tenant isolation,
 * the encrypted token, our own numbers, retries and two brands at once.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const axios = require('axios');
const mongoose = require('mongoose');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

const SIGNUP_ENV = { NERA_ES_APP_ID: '1823481688909030', NERA_ES_APP_SECRET: 'test-dummy-secret', NERA_ES_CONFIG_ID: '999999' };
const CUSTOMER_TOKEN = 'test-dummy-customer-token-4321';
const WABA = '2000000001';
const PHONE = '3000000001';
const INPUT = { code: 'one-time-code', waba_id: WABA, phone_number_id: PHONE };
const GRAPH = /^https:\/\/graph\.facebook\.com\/[^/]+\//;
const PLATFORM_ENVS = ['PLATFORM_WA_PHONE_NUMBER_ID', 'WA_PHONE_NUMBER_ID', 'ALLIANCE_WA_PHONE_NUMBER_ID', 'PLATFORM_WA_BUSINESS_ACCOUNT_ID', 'WA_BUSINESS_ACCOUNT_ID'];

let app;
let meta;
const real = { get: axios.get, post: axios.post };
const metaError = (message) => Object.assign(new Error(message), { response: { data: { error: { message } } } });

async function metaCall(method, url, body, config) {
  assert.match(url, GRAPH, 'only Meta is called');
  const path = url.replace(GRAPH, '');
  meta.calls.push({ method, path, body, auth: config?.headers?.Authorization || null });
  if (path === 'oauth/access_token') return { data: { access_token: CUSTOMER_TOKEN } };
  if (path === 'debug_token') {
    const ids = { target_ids: [WABA, '2000000002'] };
    return { data: { data: { is_valid: true, app_id: SIGNUP_ENV.NERA_ES_APP_ID, granular_scopes: [{ scope: 'whatsapp_business_management', ...ids }, { scope: 'whatsapp_business_messaging', ...ids }] } } };
  }
  assert.equal(config?.headers?.Authorization, `Bearer ${CUSTOMER_TOKEN}`, `${path} uses the customer's own token`);
  if (path.endsWith('/phone_numbers')) {
    if (meta.slow) await new Promise((resolve) => setTimeout(resolve, 200));
    return { data: { data: meta.phones } };
  }
  if (path.endsWith('/subscribed_apps')) { if (meta.failSubscribe) throw metaError('Subscribe refused'); return { data: { success: true } }; }
  if (path.endsWith('/register')) { if (meta.failRegister) throw metaError('Register refused'); return { data: { success: true } }; }
  throw new Error(`Unstubbed Meta call: ${method} ${path}`);
}

test.before(async () => {
  Object.assign(process.env, {
    NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory',
    N8N_WEBHOOK_URL: '', N8N_NEW_LEAD_WEBHOOK_URL: '', N8N_PAYMENT_SUCCESS_WEBHOOK_URL: '', N8N_API_URL: '',
  });
  await startTestDb();
  ({ app } = require('../server'));
  axios.get = (url, config) => metaCall('GET', url, null, config);
  axios.post = (url, body, config) => metaCall('POST', url, body, config);
});
test.after(async () => {
  Object.assign(axios, real);
  for (const key of Object.keys(SIGNUP_ENV)) delete process.env[key];
  await stopTestDb();
});
test.beforeEach(async () => {
  await clearCollections();
  Object.assign(process.env, SIGNUP_ENV);
  for (const key of PLATFORM_ENVS) process.env[key] = '';
  meta = { calls: [], phones: [{ id: PHONE, display_phone_number: '+91 90000 00001', verified_name: 'Shop', status: 'PENDING' }] };
});

const models = () => require('../models');
const sys = (fn) => require('../services/tenantContext').runAsSystem(fn, 'test');
const bearer = (user) => ({ Authorization: `Bearer ${makeToken(user, { mfa: true })}` });
const newUser = async (fields) => (await sys(() => models().Users.create({ password_hash: bcrypt.hashSync('Original-Pass-1', 4), is_active: true, token_version: 0, ...fields }))).toObject();
async function workspace(id, brandFields = {}) {
  await sys(() => models().Tenants.create({ id, name: `Workspace ${id}`, status: 'active' }));
  const brand = await require('../services/tenantContext').runAsTenant(id, async () => (await models().Clients.create({ name: `Brand ${id}`, ...brandFields })).toObject());
  return { brand, owner: await newUser({ tenant_id: id, role: 'owner', email: `owner${id}@acme.test`, name: 'owner' }) };
}
const raw = (id) => mongoose.connection.collection('clients').findOne({ id }, { projection: { _id: 0 } });
const complete = (brand, user, body = INPUT) => request(app).post(`/api/clients/${brand.id}/meta-embedded-signup/complete`).set(bearer(user)).send(body);
const metaWrites = () => meta.calls.filter((c) => c.method === 'POST');

test('R1. An owner connects: customer token stored encrypted, nothing secret returned, inventory linked', async () => {
  const { brand, owner } = await workspace(10);
  await sys(() => models().MetaWhatsappPhoneNumbers.create({ phone_number_id: PHONE, waba_id: WABA }));
  const res = await complete(brand, owner);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.connected, true);
  const row = await raw(brand.id);
  assert.equal(row.phone_number_id, PHONE);
  assert.equal(row.wa_business_id, WABA);
  assert.equal(row.whatsapp_status, 'verified');
  assert.equal(row.wa_access_token, undefined, 'no plain-text token');
  assert.ok(!JSON.stringify(row).includes(CUSTOMER_TOKEN), 'token is not readable in the database');
  assert.equal(require('../utils/crypto').decrypt(row.wa_access_token_enc), CUSTOMER_TOKEN);
  const pin = metaWrites().find((c) => c.path.endsWith('/register')).body.pin;
  assert.match(pin, /^\d{6}$/);
  assert.equal(require('../utils/crypto').decrypt(row.wa_two_step_pin_enc), pin);
  const list = await request(app).get('/api/clients').set(bearer(owner));
  for (const body of [res.body, list.body]) {
    const text = JSON.stringify(body);
    for (const secret of [CUSTOMER_TOKEN, row.wa_access_token_enc, row.wa_two_step_pin_enc, SIGNUP_ENV.NERA_ES_APP_SECRET]) assert.ok(!text.includes(secret));
  }
  const phone = await sys(() => models().MetaWhatsappPhoneNumbers.findOne({ phone_number_id: PHONE }).lean());
  assert.equal(phone.client_id, brand.id);
});

test('R2. Off without the settings; other roles and other workspaces are refused; Meta is not called', async () => {
  const { brand } = await workspace(10);
  const other = await workspace(20);
  for (const role of ['admin', 'manager', 'agent']) {
    const res = await complete(brand, await newUser({ tenant_id: 10, role, email: `${role}@acme.test`, name: role }));
    assert.equal(res.status, 403, role);
  }
  assert.equal((await complete(brand, other.owner)).status, 404);
  for (const key of Object.keys(SIGNUP_ENV)) process.env[key] = '';
  const off = await complete(other.brand, other.owner);
  assert.equal(off.status, 503);
  assert.equal(off.body.code, 'SECURE_SIGNUP_PENDING');
  assert.equal(meta.calls.length, 0);
  assert.equal((await raw(brand.id)).phone_number_id, undefined);
});

test('R3. Our own numbers and accounts are refused before anything changes', async (t) => {
  const { MetaWhatsappPhoneNumbers, MetaWhatsappAccounts } = models();
  const cases = {
    'phone in settings': async () => { process.env.PLATFORM_WA_PHONE_NUMBER_ID = PHONE; },
    'account in settings': async () => { process.env.WA_BUSINESS_ACCOUNT_ID = WABA; },
    'admin WhatsApp number': () => MetaWhatsappPhoneNumbers.create({ phone_number_id: PHONE, waba_id: 'x', platform_inbox: true }),
    'account of the admin number': () => MetaWhatsappPhoneNumbers.create({ phone_number_id: 'other', waba_id: WABA, platform_inbox: true }),
    'same digits as the admin number': () => MetaWhatsappPhoneNumbers.create({ phone_number_id: 'other', waba_id: 'x', display_phone_number: '919000000001', platform_inbox: true }),
    'account owned by our portfolio': () => MetaWhatsappAccounts.create({ waba_id: WABA, ownership_type: 'owned' }),
  };
  for (const [name, arrange] of Object.entries(cases)) {
    await t.test(name, async () => {
      await clearCollections();
      for (const key of PLATFORM_ENVS) process.env[key] = '';
      meta.calls.length = 0;
      const { brand, owner } = await workspace(10);
      await sys(arrange);
      const res = await complete(brand, owner);
      assert.equal(res.status, 403, JSON.stringify(res.body));
      assert.equal(res.body.code, 'PLATFORM_NUMBER');
      assert.equal(metaWrites().length, 0);
      assert.equal((await raw(brand.id)).wa_access_token_enc, undefined);
    });
  }
  await t.test('a customer account shared with our portfolio is allowed', async () => {
    await clearCollections();
    const { brand, owner } = await workspace(10);
    await sys(() => MetaWhatsappAccounts.create({ waba_id: WABA, ownership_type: 'client' }));
    assert.equal((await complete(brand, owner)).status, 200);
  });
});

for (const step of ['failRegister', 'failSubscribe']) {
  test(`R4. ${step}: saved as pending, can be retried, same PIN, then verified and locked`, async () => {
    const { brand, owner } = await workspace(10);
    meta[step] = true;
    const first = await complete(brand, owner);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.connected, false);
    assert.equal(first.body.status, 'verification_pending');
    assert.match(first.body.error, /refused/);
    meta[step] = false;
    const again = await complete(brand, owner);
    assert.equal(again.body.connected, true, JSON.stringify(again.body));
    const pins = metaWrites().filter((c) => c.path.endsWith('/register')).map((c) => c.body.pin);
    assert.equal(pins.length, 2);
    assert.equal(pins[0], pins[1], 'the retry uses the same PIN');
    assert.equal((await raw(brand.id)).whatsapp_verification_error, null);
    const third = await complete(brand, owner);
    assert.equal(third.status, 409);
    assert.equal(third.body.code, 'ALREADY_CONNECTED');
  });
}

test('R5. A number connected another way is never replaced, even while pending', async () => {
  const { brand, owner } = await workspace(10, { phone_number_id: 'p-old', whatsapp_status: 'verification_pending' });
  const res = await complete(brand, owner);
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'ALREADY_CONNECTED');
  assert.equal(meta.calls.length, 0);
  assert.equal((await raw(brand.id)).phone_number_id, 'p-old');
});

test('R6. A retry with another number releases the first one', async () => {
  const { brand, owner } = await workspace(10);
  await sys(() => models().MetaWhatsappPhoneNumbers.create({ phone_number_id: PHONE, waba_id: WABA }));
  meta.failRegister = true;
  await complete(brand, owner);
  meta.failRegister = false;
  meta.phones = [{ id: '3000000002', display_phone_number: '+91 90000 00002', status: 'CONNECTED' }];
  const res = await complete(brand, owner, { ...INPUT, phone_number_id: '3000000002' });
  assert.equal(res.body.connected, true, JSON.stringify(res.body));
  const row = await raw(brand.id);
  assert.equal(row.phone_number_id, '3000000002');
  assert.equal(row.wa_two_step_pin_enc, null, 'the first number\'s PIN is dropped');
  assert.equal((await sys(() => models().MetaWhatsappPhoneNumbers.findOne({ phone_number_id: PHONE }).lean())).client_id, null);
});

test('R7. Two workspaces connecting one number at once: exactly one gets it', async () => {
  const a = await workspace(10);
  const b = await workspace(20);
  meta.slow = true;
  const results = await Promise.all([complete(a.brand, a.owner), complete(b.brand, b.owner)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409], JSON.stringify(results.map((r) => r.body)));
  assert.equal(await mongoose.connection.collection('clients').countDocuments({ phone_number_id: PHONE }), 1);
});

test('R8. Two clicks in one workspace: the second does not run the signup again', async () => {
  const { brand, owner } = await workspace(10);
  meta.slow = true;
  const results = await Promise.all([complete(brand, owner), complete(brand, owner)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal(meta.calls.filter((c) => c.path === 'oauth/access_token').length, 1);
});

test('R9. Staff cannot assign over a customer-owned number; unassign clears every signup field', async () => {
  const { brand, owner } = await workspace(10);
  await sys(() => models().MetaWhatsappPhoneNumbers.create({ phone_number_id: PHONE, waba_id: WABA }));
  await complete(brand, owner);
  const founder = await newUser({ tenant_id: null, is_platform_staff: true, staff_role: 'founder', email: 'founder@nera.test', name: 'founder' });
  const url = `/api/admin/meta/whatsapp/phone-numbers/${PHONE}`;
  const before = await raw(brand.id);
  const assign = await request(app).post(`${url}/assign`).set(bearer(founder)).send({ client_id: brand.id });
  assert.equal(assign.status, 409);
  assert.equal(assign.body.code, 'CUSTOMER_OWNED');
  assert.deepEqual(await raw(brand.id), before);
  // Also when the inventory row carries no link.
  await sys(() => models().MetaWhatsappPhoneNumbers.updateOne({ phone_number_id: PHONE }, { $set: { client_id: null } }));
  const un = await request(app).post(`${url}/unassign`).set(bearer(founder)).send({ password: 'Original-Pass-1' });
  assert.equal(un.status, 200, JSON.stringify(un.body));
  const row = await raw(brand.id);
  for (const key of ['phone_number_id', 'wa_access_token_enc', 'wa_connection_source', 'wa_meta_app_id', 'wa_two_step_pin_enc']) assert.equal(row[key], null, key);
});

test('R10. The number page offers a retry to the owner only while the signup is unfinished', async () => {
  const { brand, owner } = await workspace(10);
  await sys(() => models().MetaWhatsappPhoneNumbers.create({ phone_number_id: PHONE, waba_id: WABA }));
  const agent = await newUser({ tenant_id: 10, role: 'agent', email: 'agent@acme.test', name: 'agent' });
  const canRetry = async (user) => (await request(app).get('/api/whatsapp/overview').set(bearer(user))).body.can_retry_connect;
  meta.failSubscribe = true;
  await complete(brand, owner);
  assert.equal(await canRetry(owner), true);
  assert.equal(await canRetry(agent), false);
  meta.failSubscribe = false;
  await complete(brand, owner);
  assert.equal(await canRetry(owner), false);
});

test('R11. Manual WhatsApp setup uses the number\'s own PIN and stays pending while the webhook fails', async () => {
  const { brand, owner } = await workspace(10);
  meta.failRegister = true;
  await complete(brand, owner);
  meta.failRegister = false;
  meta.failSubscribe = true;
  const res = await request(app).post(`/api/clients/${brand.id}/whatsapp-setup`).set(bearer(owner));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /Subscribe refused/);
  const pins = metaWrites().filter((c) => c.path.endsWith('/register')).map((c) => c.body.pin);
  assert.equal(pins[0], pins[1]);
  assert.equal((await raw(brand.id)).whatsapp_status, 'verification_pending');
});
