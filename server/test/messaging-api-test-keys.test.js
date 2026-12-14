/**
 * Messaging API test keys (gnr_test_):
 *   POST /api/api-keys { type }   live (default) or test; anything else 400
 *   test key on /api/v1           same validation, switch and rate limit;
 *                                 Meta never called; no usage, no per-number
 *                                 limits; code returned; test rows kept apart
 *                                 from live rows; log rows marked test
 * In-memory MongoDB; Meta's API is stubbed (axios.post), nothing is sent.
 */
const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const axios = require('axios');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

let app;
const realPost = axios.post;
let calls = [];

const SENDER_A = '111111111111111';
const TO = '919876543210';

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.MFA_ENFORCED = 'false';
  await startTestDb();
  ({ app } = require('../server'));
  axios.post = async (url, body, opts) => {
    if (!String(url).includes('graph.facebook.com')) return realPost(url, body, opts);
    calls.push({ url, body, opts });
    return { data: { messages: [{ id: `wamid.TEST${calls.length}` }] } };
  };
});

test.after(async () => {
  axios.post = realPost;
  await stopTestDb();
});

test.beforeEach(async () => {
  await clearCollections();
  require('../services/apiKeys').resetRateLimits();
  calls = [];
  delete process.env.MESSAGING_API_COUNTRY_CODES;
});

let seq = 0;
async function setup() {
  const models = require('../models');
  const { Users, Tenants, Clients, MetaWhatsappTemplates } = models;
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const sys = (fn) => runAsSystem(fn, 'test');
  await sys(() => Tenants.create({ id: 1, name: 'Workspace 1', status: 'active', language: 'en', timezone: 'Asia/Kolkata', messaging_api: { enabled: true, approved_phone_number_ids: [SENDER_A] } }));
  await sys(() => Tenants.create({ id: 3, name: 'Workspace 3', status: 'active', language: 'en', timezone: 'Asia/Kolkata', messaging_api: null }));
  const owner = async (tenantId) => (await sys(() => Users.create({
    email: `owner${++seq}@acme.test`, name: `Owner ${seq}`, password_hash: 'x', is_active: true, token_version: 0, tenant_id: tenantId, role: 'owner',
  }))).toObject();
  await runAsTenant(1, () => Clients.create({ name: 'Brand A', phone_number_id: SENDER_A, wa_access_token: 'token-1', whatsapp_status: 'verified', wa_business_id: 'WABA1' }));
  for (const [name, category] of [['getnera_otp_code', 'AUTHENTICATION'], ['order_update', 'UTILITY'], ['big_sale', 'MARKETING']]) {
    await sys(() => MetaWhatsappTemplates.create({ template_id: `WABA1-${name}`, waba_id: 'WABA1', name, language: 'en', status: 'APPROVED', category }));
  }
  const tokens = { 1: makeToken(await owner(1)), 3: makeToken(await owner(3)) };
  const create = (tenantId, body) => request(app).post('/api/api-keys').set('Authorization', `Bearer ${tokens[tenantId]}`).send({ name: 'Tests', rate_limit_per_minute: 600, ...body });
  const keyFor = async (tenantId, type, extra = {}) => {
    const res = await create(tenantId, { type, ...extra });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    return res.body.key;
  };
  const post = (path, key, body) => request(app).post(`/api/v1${path}`).set('Authorization', `Bearer ${key}`).send(body);
  const get = (path, key) => request(app).get(`/api/v1${path}`).set('X-API-Key', key);
  const otp = (key, extra = {}) => post('/otp/send', key, { to: TO, template: 'getnera_otp_code', ...extra });
  const verify = (key, body) => post('/otp/verify', key, { to: TO, ...body });
  const notify = (key, extra = {}) => post('/notifications', key, { to: TO, template: 'order_update', parameters: ['Order 42'], ...extra });
  const log = async (query = '') => (await request(app).get(`/api/api-keys/messages${query}`).set('Authorization', `Bearer ${tokens[1]}`)).body.messages;
  return { models, runAsTenant, tokens, create, keyFor, post, get, otp, verify, notify, log };
}

test('POST /api/api-keys: type live (default) or test, prefix follows the type, other types refused', async () => {
  const { create, keyFor, get, tokens } = await setup();
  const live = await keyFor(1, undefined);
  const test1 = await keyFor(1, 'test');
  assert.match(live, /^gnr_live_[A-Za-z0-9_-]{43}$/);
  assert.match(test1, /^gnr_test_[A-Za-z0-9_-]{43}$/);
  assert.strictEqual((await create(1, { type: 'sandbox' })).status, 400);

  const list = await request(app).get('/api/api-keys').set('Authorization', `Bearer ${tokens[1]}`);
  const types = list.body.keys.map((k) => [k.type, k.key_prefix.slice(0, 9)]).sort();
  assert.deepStrictEqual(types, [['live', 'gnr_live_'], ['test', 'gnr_test_']]);
  assert.ok(!JSON.stringify(list.body).includes(test1));

  // Both kinds authenticate, with either header; /account tells them apart.
  assert.strictEqual((await get('/account', test1)).body.api_key.type, 'test');
  assert.strictEqual((await get('/account', live)).body.api_key.type, 'live');
  // A key whose prefix was swapped is not the same key.
  assert.strictEqual((await get('/account', test1.replace('gnr_test_', 'gnr_live_'))).status, 401);
  assert.strictEqual((await get('/account', 'gnr_demo_' + test1.slice(9))).status, 401);
});

test('test key /otp/send: no Meta call, code returned, no usage or per-number limits, log marked test', async () => {
  const { models, runAsTenant, keyFor, otp, get, log } = await setup();
  const rules = require('../services/messagingApiRules');
  const key = await keyFor(1, 'test');

  const res = await otp(key);
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.strictEqual(res.body.test, true);
  assert.match(res.body.code, /^\d{6}$/);
  assert.ok(res.body.request_id);
  assert.strictEqual(res.body.expires_in_seconds, rules.OTP_TTL_SECONDS);
  assert.strictEqual(calls.length, 0, 'Meta never called');

  // Well past the daily cap and the resend gap: never limited.
  for (let i = 0; i < rules.OTP_DAILY_LIMIT_PER_NUMBER + 2; i += 1) assert.strictEqual((await otp(key)).status, 200);
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(await runAsTenant(1, () => models.MessagingApiNumberLimits.countDocuments({})), 0);
  const usage = await get('/usage', key);
  assert.strictEqual(usage.status, 200, JSON.stringify(usage.body));
  assert.strictEqual(usage.body.used.total, 0);

  // Code stored as a hash and marked test.
  const row = await runAsTenant(1, () => models.MessagingApiOtps.findOne({ id: res.body.request_id }).lean());
  assert.strictEqual(row.test, true);
  assert.ok(!JSON.stringify(row).includes(res.body.code));

  const rows = await log();
  assert.ok(rows.length >= 1 && rows.every((r) => r.test === true && r.status === 'sent' && r.type === 'otp'));
});

test('test key: same validation and switch as live', async () => {
  const { keyFor, otp, notify, post } = await setup();
  const key = await keyFor(1, 'test');
  assert.strictEqual((await otp(key, { to: '14155550100' })).body.code, 'COUNTRY_NOT_ALLOWED');
  assert.strictEqual((await otp(key, { template: 'order_update' })).body.code, 'TEMPLATE_NOT_ALLOWED');
  assert.strictEqual((await otp(key, { phone_number_id: '333333333333333' })).body.code, 'SENDER_NOT_APPROVED');
  assert.strictEqual((await otp(key, { to: 'abc' })).body.code, 'INVALID_PHONE');
  assert.strictEqual((await notify(key, { template: 'big_sale' })).body.code, 'TEMPLATE_NOT_ALLOWED');
  assert.strictEqual((await notify(key, { parameters: 'nope' })).body.code, 'INVALID_PARAMETERS');
  assert.strictEqual((await post('/otp/verify', key, { to: TO, request_id: 1, code: '12' })).body.code, 'INVALID_REQUEST');
  // A workspace that is not switched on is refused for test keys too.
  const off = await keyFor(3, 'test');
  assert.strictEqual((await otp(off)).body.code, 'MESSAGING_API_NOT_ENABLED');
  assert.strictEqual(calls.length, 0);
});

test('test key: per-key rate limit applies', async () => {
  const { keyFor, get } = await setup();
  const key = await keyFor(1, 'test', { rate_limit_per_minute: 2 });
  assert.strictEqual((await get('/account', key)).status, 200);
  assert.strictEqual((await get('/account', key)).status, 200);
  const limited = await get('/account', key);
  assert.strictEqual(limited.status, 429);
  assert.strictEqual(limited.body.code, 'RATE_LIMITED');
});

test('test key /otp/verify: works on test codes, 3 tries, test and live rows never cross', async () => {
  const { keyFor, otp, verify } = await setup();
  const testKey = await keyFor(1, 'test');
  const liveKey = await keyFor(1, 'live');

  let sent = (await otp(testKey)).body;
  const wrong = sent.code === '000000' ? '111111' : '000000';
  assert.strictEqual((await verify(testKey, { request_id: sent.request_id, code: wrong })).body.attempts_left, 2);
  assert.strictEqual((await verify(testKey, { request_id: sent.request_id, code: wrong })).body.attempts_left, 1);
  assert.strictEqual((await verify(testKey, { request_id: sent.request_id, code: wrong })).body.attempts_left, 0);
  assert.strictEqual((await verify(testKey, { request_id: sent.request_id, code: sent.code })).body.code, 'OTP_NOT_FOUND');

  sent = (await otp(testKey)).body;
  // A live key cannot verify a test code.
  assert.strictEqual((await verify(liveKey, { request_id: sent.request_id, code: sent.code })).body.code, 'OTP_NOT_FOUND');
  assert.deepStrictEqual((await verify(testKey, { request_id: sent.request_id, code: sent.code })).body, { verified: true, test: true });
  assert.strictEqual((await verify(testKey, { request_id: sent.request_id, code: sent.code })).status, 404);

  // A live code is not touched by test sends, and a test key cannot verify it.
  const live = (await otp(liveKey)).body;
  assert.strictEqual(live.test, undefined);
  assert.strictEqual(live.code, undefined, 'live never returns the code');
  const liveCode = calls[calls.length - 1].body.template.components[0].parameters[0].text;
  await otp(testKey); // would supersede a pending code if rows were shared
  assert.strictEqual((await verify(testKey, { request_id: live.request_id, code: liveCode })).body.code, 'OTP_NOT_FOUND');
  assert.deepStrictEqual((await verify(liveKey, { request_id: live.request_id, code: liveCode })).body, { verified: true });
});

test('test key /notifications: fake accepted answer, nothing sent, STOP still respected, no daily cap', async () => {
  const { runAsTenant, keyFor, notify, log } = await setup();
  const rules = require('../services/messagingApiRules');
  const key = await keyFor(1, 'test');

  const res = await notify(key);
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.strictEqual(res.body.status, 'accepted');
  assert.strictEqual(res.body.test, true);
  assert.match(res.body.message_id, /^test_[0-9a-f]{24}$/);
  for (let i = 0; i < rules.NOTIFICATION_DAILY_LIMIT_PER_NUMBER + 1; i += 1) assert.strictEqual((await notify(key)).status, 200);
  assert.strictEqual(calls.length, 0);

  const consent = require('../services/consent');
  await runAsTenant(1, () => consent.recordOptOut({ phone: '918888877777', source: 'inbound_keyword', text: 'STOP' }));
  assert.strictEqual((await notify(key, { to: '918888877777' })).body.code, 'RECIPIENT_OPTED_OUT');

  const refused = await log('?status=refused');
  assert.deepStrictEqual(refused.map((r) => [r.reason, r.test]), [['RECIPIENT_OPTED_OUT', true]]);
  // A live key on the same number still has its full daily allowance.
  const liveKey = await keyFor(1, 'live');
  assert.strictEqual((await notify(liveKey)).body.status, 'sent');
  assert.strictEqual(calls.length, 1);
  const sentLive = (await log('?status=sent')).filter((r) => !r.test);
  assert.strictEqual(sentLive.length, 1);
});
