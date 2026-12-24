/**
 * Messaging API monthly usage counter (#373), on the same setup as
 * messaging-api-routes.test.js.
 *   POST /api/v1/otp/send         approved number and template, India only,
 *                                 resend gap and daily cap hold under parallel
 *                                 requests and without the delivery log,
 *                                 keyed hash, refused sends given back
 *   POST /api/v1/otp/verify       3 tries, expiry, single use, own workspace only
 *   POST /api/v1/notifications    utility only, STOP respected, daily cap
 * In-memory MongoDB; Meta's API is stubbed (axios.post), nothing is sent.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const request = require('supertest');
const axios = require('axios');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

let app;
const realPost = axios.post;
let calls = [];
let metaFails = null; // an HTTP status makes Meta refuse

const SENDER_A = '111111111111111';
const SENDER_B = '222222222222222';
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
    if (metaFails) {
      const error = new Error('Request failed');
      error.response = { status: metaFails, data: { error: { code: 132001, message: 'Template does not exist' } } };
      throw error;
    }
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
  metaFails = null;
  delete process.env.MESSAGING_API_COUNTRY_CODES;
});

let seq = 0;
async function setup() {
  const models = require('../models');
  const { Users, Tenants, Clients, MetaWhatsappTemplates, MessagingApiNumberLimits } = models;
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const sys = (fn) => runAsSystem(fn, 'test');
  const tenant = (id, messagingApi) => sys(() => Tenants.create({
    id, name: `Workspace ${id}`, status: 'active', language: 'en', timezone: 'Asia/Kolkata', messaging_api: messagingApi,
  }));
  const owner = async (tenantId) => (await sys(() => Users.create({
    email: `owner${++seq}@acme.test`, name: `Owner ${seq}`, password_hash: 'x', is_active: true, token_version: 0, tenant_id: tenantId, role: 'owner',
  }))).toObject();
  const brand = (tenantId, phoneNumberId, wabaId) => runAsTenant(tenantId, () => Clients.create({
    name: `Brand ${phoneNumberId}`, phone_number_id: phoneNumberId, wa_access_token: `token-${tenantId}`, whatsapp_status: 'verified', wa_business_id: wabaId,
  }));
  const template = (wabaId, name, category, status = 'APPROVED') => sys(() => MetaWhatsappTemplates.create({
    template_id: `${wabaId}-${name}`, waba_id: wabaId, name, language: 'en', status, category,
  }));

  await tenant(1, { enabled: true, approved_phone_number_ids: [SENDER_A] });
  await tenant(2, { enabled: true, approved_phone_number_ids: [SENDER_B] });
  await tenant(3, null); // never switched on
  await brand(1, SENDER_A, 'WABA1');
  // One brand per workspace (clients is unique on tenant_id). An unlisted
  // number (333…) is refused by the switch before any brand lookup.
  await brand(2, SENDER_B, 'WABA2');
  await template('WABA1', 'getnera_otp_code', 'AUTHENTICATION');
  await template('WABA1', 'order_update', 'UTILITY');
  await template('WABA1', 'big_sale', 'MARKETING');
  await template('WABA2', 'getnera_otp_code', 'AUTHENTICATION');

  const keyFor = async (tenantId) => {
    const res = await request(app).post('/api/api-keys')
      .set('Authorization', `Bearer ${makeToken(await owner(tenantId))}`)
      .send({ name: 'Messaging API tests', rate_limit_per_minute: 600 });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    return res.body.key;
  };
  const keys = { a: await keyFor(1), b: await keyFor(2), off: await keyFor(3) };
  const post = (path, key, body) => request(app).post(`/api/v1${path}`).set('Authorization', `Bearer ${key}`).send(body);
  const otp = (key, extra = {}) => post('/otp/send', key, { to: TO, template: 'getnera_otp_code', ...extra });
  // Moves the resend clock back so the next code is allowed.
  const age = (tenantId) => runAsTenant(tenantId, () => MessagingApiNumberLimits.updateMany({}, { $set: { last_sent_at: new Date(Date.now() - 31000) } }));
  const lastCode = () => calls[calls.length - 1].body.template.components[0].parameters[0].text;
  return { models, sys, runAsTenant, keys, post, otp, age, lastCode };
}


test('usage counter: moves on sends, not on refusals, given back when Meta refuses, per workspace and month', async () => {
  const { keys, otp, post, age } = await setup();
  const get = (key) => request(app).get('/api/v1/usage').set('Authorization', `Bearer ${key}`);

  let u = await get(keys.a);
  assert.strictEqual(u.status, 200, JSON.stringify(u.body));
  assert.deepStrictEqual(u.body.used, { otp: 0, notification: 0, total: 0 });
  assert.strictEqual(u.body.plan, null);

  assert.strictEqual((await otp(keys.a)).status, 200);
  assert.strictEqual((await post('/notifications', keys.a, { to: TO, template: 'order_update' })).status, 200);
  // Refused before sending: not counted.
  assert.strictEqual((await otp(keys.a)).body.code, 'RESEND_TOO_SOON');
  assert.strictEqual((await post('/notifications', keys.a, { to: TO, template: 'big_sale' })).body.code, 'TEMPLATE_NOT_ALLOWED');

  u = await get(keys.a);
  assert.deepStrictEqual(u.body.used, { otp: 1, notification: 1, total: 2 });
  assert.match(u.body.month, /^\d{4}-\d{2}$/);

  // Meta refuses: the claim is given back, the counter does not move.
  metaFails = 400;
  await age(1);
  assert.strictEqual((await otp(keys.a)).status, 502);
  metaFails = null;
  u = await get(keys.a);
  assert.deepStrictEqual(u.body.used, { otp: 1, notification: 1, total: 2 });

  // Another workspace has its own counter.
  assert.deepStrictEqual((await get(keys.b)).body.used, { otp: 0, notification: 0, total: 0 });
});

test('usage counter: parallel sends count exactly once each and a give-back never goes below zero', async () => {
  const { keys, post, runAsTenant, models } = await setup();
  const tos = ['919800000001', '919800000002', '919800000003', '919800000004', '919800000005'];
  const res = await Promise.all(tos.map((to) => post('/notifications', keys.a, { to, template: 'order_update' })));
  assert.ok(res.every((r) => r.status === 200), JSON.stringify(res.map((r) => r.body)));
  const row = await runAsTenant(1, () => models.MessagingApiUsage.findOne({}).lean());
  assert.strictEqual(row.notification, 5);
  assert.strictEqual(row.total, 5);

  const usage = require('../services/messagingApiUsage');
  await runAsTenant(1, () => models.MessagingApiUsage.updateMany({}, { $set: { otp: 0, notification: 0, total: 0 } }));
  const giveBack = await runAsTenant(1, () => usage.count('otp'));
  await runAsTenant(1, giveBack);
  await runAsTenant(1, giveBack); // second give-back is a no-op
  const after = await runAsTenant(1, () => models.MessagingApiUsage.findOne({}).lean());
  assert.strictEqual(after.otp, 0);
  assert.strictEqual(after.total, 0);
});

test('usageSummary: plan limits and included OTPs', () => {
  const rules = require('../services/messagingApiRules');
  const s = rules.usageSummary({ row: { otp: 1200, notification: 300 }, month: '2026-12', apiPlanCode: 'starter', basePlanCode: 'whatsapp' });
  assert.deepStrictEqual(s.plan, { code: 'starter', name: 'Starter', price_inr: 299, messages_month: 10000 });
  assert.strictEqual(s.messages_left, 10000 - 1500);
  assert.strictEqual(s.included_otps, 1000);
  assert.strictEqual(s.included_otps_left, 0);
  assert.strictEqual(rules.usageSummary({ row: null, month: 'x', apiPlanCode: 'scale', basePlanCode: 'complete' }).included_otps, 5000);
  assert.strictEqual(rules.usageSummary({ row: null, month: 'x', apiPlanCode: 'growth', basePlanCode: 'desk' }).plan.messages_month, 30000);
  assert.strictEqual(rules.usageSummary({ row: null, month: 'x', basePlanCode: 'desk' }).included_otps, 0);
  assert.strictEqual(rules.usageSummary({ row: { otp: -3 }, month: 'x' }).used.otp, 0);
  assert.strictEqual(rules.indiaMonth(new Date('2026-12-31T19:00:00Z')), '2027-01');
  const gate = require('../services/messagingApiGate');
  assert.strictEqual(gate.sanitizeSettings({ enabled: true, api_plan: 'growth' }).api_plan, 'growth');
  assert.strictEqual(gate.sanitizeSettings({ enabled: true, api_plan: 'huge' }).api_plan, null);
});
