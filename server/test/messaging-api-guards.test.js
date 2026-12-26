/**
 * #682 (Kamar, 19 Dec): the Messaging API is EXEMPT from sendPolicy
 * (s2-send-policy-audit) because it has its own guards. This file proves
 * every one of them refuses before Meta is called:
 *   opted-out numbers, a paused workspace or WhatsApp connection, the API
 *   plan limit, a resend under 30 s, the daily cap per number, templates that
 *   are not approved or are marketing, and Afra's own number never sending for
 *   an outside customer.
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
    return { data: { messages: [{ id: `wamid.TEST${calls.length}` }] } };
  };
});

test.after(async () => {
  axios.post = realPost;
  delete process.env.PLATFORM_WA_PHONE_NUMBER_ID;
  await stopTestDb();
});

test.beforeEach(async () => {
  await clearCollections();
  require('../services/apiKeys').resetRateLimits();
  calls = [];
  delete process.env.MESSAGING_API_COUNTRY_CODES;
  delete process.env.PLATFORM_WA_PHONE_NUMBER_ID;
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
  await template('WABA1', 'old_code', 'AUTHENTICATION', 'PENDING');
  await template('WABA1', 'rejected_note', 'UTILITY', 'REJECTED');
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
  const notify = (key, extra = {}) => post('/notifications', key, { to: TO, template: 'order_update', ...extra });
  return { models, sys, runAsTenant, keys, post, otp, notify, age, lastCode };
}


test('opted-out numbers are refused (notifications), nothing sent', async () => {
  const { runAsTenant, keys, notify } = await setup();
  const consent = require('../services/consent');
  await runAsTenant(1, () => consent.recordOptOut({ phone: TO, source: 'inbound_keyword', text: 'STOP' }));
  const r = await notify(keys.a);
  assert.strictEqual(r.status, 403);
  assert.strictEqual(r.body.code, 'RECIPIENT_OPTED_OUT');
  assert.strictEqual(calls.length, 0);
});

test('a paused workspace or a paused WhatsApp connection is refused, nothing sent', async () => {
  const { models, sys, runAsTenant, keys, otp, notify } = await setup();
  await sys(() => models.Tenants.updateOne({ id: 1 }, { $set: { sending_paused: true } }));
  assert.strictEqual((await otp(keys.a)).body.code, 'SEND_BLOCKED');
  assert.strictEqual((await notify(keys.a)).body.code, 'SEND_BLOCKED');
  await sys(() => models.Tenants.updateOne({ id: 1 }, { $set: { sending_paused: false, status: 'suspended' } }));
  assert.notStrictEqual((await otp(keys.a)).status, 200);
  await sys(() => models.Tenants.updateOne({ id: 1 }, { $set: { status: 'active' } }));
  await runAsTenant(1, () => models.Clients.updateOne({ phone_number_id: SENDER_A }, { $set: { whatsapp_status: 'disconnected' } }));
  assert.strictEqual((await otp(keys.a)).body.code, 'WHATSAPP_NOT_VERIFIED');
  assert.strictEqual((await notify(keys.a)).body.code, 'WHATSAPP_NOT_VERIFIED');
  assert.strictEqual(calls.length, 0);
});

test('the API plan limit is refused, and a refused send is not counted', async () => {
  const { models, sys, runAsTenant, keys, otp, notify } = await setup();
  const rules = require('../services/messagingApiRules');
  await sys(() => models.Tenants.updateOne({ id: 1 }, { $set: { 'messaging_api.api_plan': 'starter' } }));
  const month = rules.indiaMonth(new Date());
  const limit = rules.API_PLANS.starter.messages_month;
  await runAsTenant(1, () => models.MessagingApiUsage.create({ month, otp: limit, notification: 0, total: limit }));
  const r = await otp(keys.a);
  assert.strictEqual(r.status, 429);
  assert.strictEqual(r.body.code, 'PLAN_LIMIT');
  assert.strictEqual((await notify(keys.a)).body.code, 'PLAN_LIMIT');
  assert.strictEqual(calls.length, 0);
  const row = await runAsTenant(1, () => models.MessagingApiUsage.findOne({ month }).lean());
  assert.strictEqual(row.total, limit, 'usage not moved past the plan');
  // The per-number count was given back: once there is room, the code goes.
  await runAsTenant(1, () => models.MessagingApiUsage.updateOne({ month }, { $set: { otp: limit - 1, total: limit - 1 } }));
  const ok = await otp(keys.a);
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
});

test('a resend under 30 seconds is refused', async () => {
  const { keys, otp } = await setup();
  assert.strictEqual((await otp(keys.a)).status, 200);
  const early = await otp(keys.a);
  assert.strictEqual(early.status, 429);
  assert.strictEqual(early.body.code, 'RESEND_TOO_SOON');
  assert.ok(early.body.retry_after_seconds > 0 && early.body.retry_after_seconds <= 30);
  assert.strictEqual(calls.length, 1);
});

test('the daily cap per number (10 codes) is refused', async () => {
  const { keys, otp, age } = await setup();
  const rules = require('../services/messagingApiRules');
  assert.strictEqual(rules.OTP_DAILY_LIMIT_PER_NUMBER, 10);
  for (let i = 0; i < 10; i += 1) {
    assert.strictEqual((await otp(keys.a)).status, 200);
    await age(1);
  }
  const capped = await otp(keys.a);
  assert.strictEqual(capped.status, 429);
  assert.strictEqual(capped.body.code, 'DAILY_LIMIT');
  assert.strictEqual(calls.length, 10);
});

test('templates that are not approved, or are marketing, are refused', async () => {
  const { keys, otp, notify } = await setup();
  assert.strictEqual((await notify(keys.a, { template: 'big_sale' })).body.code, 'TEMPLATE_NOT_ALLOWED');
  assert.strictEqual((await otp(keys.a, { template: 'big_sale' })).body.code, 'TEMPLATE_NOT_ALLOWED');
  assert.notStrictEqual((await otp(keys.a, { template: 'old_code' })).status, 200, 'pending template');
  assert.notStrictEqual((await notify(keys.a, { template: 'rejected_note' })).status, 200, 'rejected template');
  assert.notStrictEqual((await otp(keys.a, { template: 'no_such_template' })).status, 200, 'unknown template');
  assert.strictEqual(calls.length, 0);
});

test('Afra\'s own number is never used for an outside customer', async () => {
  const { models, sys, keys, otp, notify } = await setup();
  // Workspace 2 (outside customer) lists Afra's number (workspace 1's) as a sender.
  await sys(() => models.Tenants.updateOne({ id: 2 }, { $set: { 'messaging_api.approved_phone_number_ids': [SENDER_B, SENDER_A] } }));
  const r = await otp(keys.b, { phone_number_id: SENDER_A });
  assert.notStrictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual((await notify(keys.b, { phone_number_id: SENDER_A })).status !== 200, true);
  assert.strictEqual(calls.length, 0, 'nothing sent from Afra\'s number');
  // The platform number is never an API sender, for any workspace.
  process.env.PLATFORM_WA_PHONE_NUMBER_ID = SENDER_A;
  const own = await otp(keys.a);
  assert.strictEqual(own.status, 403);
  assert.strictEqual(own.body.code, 'SENDER_NOT_APPROVED');
  // The same when it is picked in WhatsApp Numbers and not in the settings.
  delete process.env.PLATFORM_WA_PHONE_NUMBER_ID;
  const { refreshPlatformNumber } = require('../services/platformInbox');
  await sys(() => models.MetaWhatsappPhoneNumbers.create({ phone_number_id: SENDER_A, waba_id: 'WABA1', platform_inbox: true }));
  await sys(refreshPlatformNumber);
  try {
    assert.strictEqual((await otp(keys.a)).body.code, 'SENDER_NOT_APPROVED');
  } finally {
    await sys(() => models.MetaWhatsappPhoneNumbers.deleteMany({}));
    await sys(refreshPlatformNumber);
  }
  assert.strictEqual(calls.length, 0);
});

test('the sendPolicy audit lists messagingApiSend.js as EXEMPT with a reason, and the reason is in the code', () => {
  const fs = require('fs');
  const path = require('path');
  const audit = fs.readFileSync(path.join(__dirname, 's2-send-policy-audit.test.js'), 'utf8');
  assert.match(audit, /'services\/messagingApiSend\.js': 'Messaging API \(#682\)/);
  const code = fs.readFileSync(path.join(__dirname, '..', 'services', 'messagingApiSend.js'), 'utf8');
  assert.match(code, /Why this file is EXEMPT from sendPolicy/);
});
