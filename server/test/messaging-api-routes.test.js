/**
 * Messaging API routes (PR #71 review fixes): one test per route.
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

test('POST /api/v1/otp/send: approved number and template, India only, limits hold under parallel requests', async () => {
  const { models, runAsTenant, keys, otp, age, lastCode } = await setup();
  const rules = require('../services/messagingApiRules');

  // Refused before anything is sent.
  assert.strictEqual((await otp(keys.off)).body.code, 'MESSAGING_API_NOT_ENABLED');
  assert.strictEqual((await otp(keys.a, { to: '14155550100' })).body.code, 'COUNTRY_NOT_ALLOWED');
  assert.strictEqual((await otp(keys.a, { template: 'order_update' })).body.code, 'TEMPLATE_NOT_ALLOWED');
  assert.strictEqual((await otp(keys.a, { phone_number_id: '333333333333333' })).body.code, 'SENDER_NOT_APPROVED');
  assert.strictEqual(calls.length, 0);

  // Sent from the approved number with the authentication template.
  const ok = await otp(keys.a);
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
  assert.ok(ok.body.request_id);
  assert.strictEqual(calls.length, 1);
  assert.ok(calls[0].url.endsWith(`/${SENDER_A}/messages`));
  assert.strictEqual(calls[0].body.template.name, 'getnera_otp_code');
  const code = lastCode();
  assert.match(code, /^\d{6}$/);
  assert.ok(!JSON.stringify(ok.body).includes(code), 'code never returned');

  // Keyed hash: not the plain SHA-256 of the same parts.
  const row = await runAsTenant(1, () => models.MessagingApiOtps.findOne({ id: ok.body.request_id }).lean());
  const plain = crypto.createHash('sha256').update(`1:${ok.body.request_id}:${TO}:${code}`).digest('hex');
  assert.notStrictEqual(row.code_hash, plain);
  assert.ok(!JSON.stringify(row).includes(code));

  // Resend gap: refused with the wait, nothing sent.
  const early = await otp(keys.a);
  assert.strictEqual(early.status, 429);
  assert.strictEqual(early.body.code, 'RESEND_TOO_SOON');
  assert.ok(early.body.retry_after_seconds > 0);
  assert.strictEqual(calls.length, 1);

  // Parallel requests: exactly one gets through.
  await age(1);
  const burst = await Promise.all(Array.from({ length: 5 }, () => otp(keys.a)));
  assert.strictEqual(burst.filter((r) => r.status === 200).length, 1, burst.map((r) => r.status).join(','));
  assert.strictEqual(burst.filter((r) => r.status === 429).length, 4);
  assert.strictEqual(calls.length, 2);

  // Meta refuses: 502, and the send is given back (can retry at once).
  await age(1);
  metaFails = 400;
  assert.strictEqual((await otp(keys.a)).status, 502);
  metaFails = null;
  assert.strictEqual((await otp(keys.a)).status, 200);

  // The daily cap holds even when the delivery log cannot be written.
  const realCreate = models.MessagingApiMessages.create;
  models.MessagingApiMessages.create = async () => { throw new Error('log down'); };
  try {
    for (let sent = 3; sent < rules.OTP_DAILY_LIMIT_PER_NUMBER; sent += 1) {
      await age(1);
      assert.strictEqual((await otp(keys.a)).status, 200);
    }
    await age(1);
    const capped = await otp(keys.a);
    assert.strictEqual(capped.status, 429);
    assert.strictEqual(capped.body.code, 'DAILY_LIMIT');
  } finally {
    models.MessagingApiMessages.create = realCreate;
  }
  // The cap is per workspace.
  assert.strictEqual((await otp(keys.b)).status, 200);
});

test('POST /api/v1/otp/verify: 3 tries, expiry, single use, own workspace only', async () => {
  const { models, runAsTenant, keys, post, otp, age, lastCode } = await setup();
  const verify = (key, body) => post('/otp/verify', key, { to: TO, ...body });

  let sent = await otp(keys.a);
  let code = lastCode();
  const wrong = code === '000000' ? '111111' : '000000';
  assert.deepStrictEqual((await verify(keys.a, { request_id: sent.body.request_id, code: wrong })).body.attempts_left, 2);
  assert.deepStrictEqual((await verify(keys.a, { request_id: sent.body.request_id, code: wrong })).body.attempts_left, 1);
  assert.deepStrictEqual((await verify(keys.a, { request_id: sent.body.request_id, code: wrong })).body.attempts_left, 0);
  assert.strictEqual((await verify(keys.a, { request_id: sent.body.request_id, code })).status, 404);

  await age(1);
  sent = await otp(keys.a);
  code = lastCode();
  // Another workspace cannot use it.
  assert.strictEqual((await verify(keys.b, { request_id: sent.body.request_id, code })).status, 404);
  assert.deepStrictEqual((await verify(keys.a, { request_id: sent.body.request_id, code })).body, { verified: true });
  assert.strictEqual((await verify(keys.a, { request_id: sent.body.request_id, code })).status, 404);

  await age(1);
  sent = await otp(keys.a);
  code = lastCode();
  await runAsTenant(1, () => models.MessagingApiOtps.updateOne({ id: sent.body.request_id }, { $set: { expires_at: new Date(Date.now() - 1000) } }));
  const expired = await verify(keys.a, { request_id: sent.body.request_id, code });
  assert.strictEqual(expired.status, 410);
  assert.strictEqual(expired.body.code, 'OTP_EXPIRED');

  assert.strictEqual((await verify(keys.a, { request_id: sent.body.request_id, code: '12ab' })).status, 400);
  // India only on verify too.
  assert.strictEqual((await verify(keys.a, { request_id: sent.body.request_id, code, to: '14155550100' })).body.code, 'COUNTRY_NOT_ALLOWED');
});

test('POST /api/v1/notifications: utility only, STOP respected, daily cap', async () => {
  const { runAsTenant, keys, post } = await setup();
  const rules = require('../services/messagingApiRules');
  const notify = (key, extra = {}) => post('/notifications', key, { to: TO, template: 'order_update', parameters: ['Order 42', 'shipped'], ...extra });

  assert.strictEqual((await notify(keys.a, { template: 'big_sale' })).body.code, 'TEMPLATE_NOT_ALLOWED');
  assert.strictEqual((await notify(keys.a, { to: '447700900123' })).body.code, 'COUNTRY_NOT_ALLOWED');

  const ok = await notify(keys.a);
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
  assert.strictEqual(ok.body.status, 'sent');
  assert.deepStrictEqual(calls[0].body.template.components[0].parameters.map((p) => p.text), ['Order 42', 'shipped']);

  for (let i = 1; i < rules.NOTIFICATION_DAILY_LIMIT_PER_NUMBER; i += 1) assert.strictEqual((await notify(keys.a)).status, 200);
  const capped = await notify(keys.a);
  assert.strictEqual(capped.status, 429);
  assert.strictEqual(capped.body.code, 'DAILY_LIMIT');

  // A number that sent STOP gets nothing.
  const consent = require('../services/consent');
  await runAsTenant(1, () => consent.recordOptOut({ phone: '918888877777', source: 'inbound_keyword', text: 'STOP' }));
  const stopped = await notify(keys.a, { to: '918888877777' });
  assert.strictEqual(stopped.status, 403);
  assert.strictEqual(stopped.body.code, 'RECIPIENT_OPTED_OUT');
});

test('GET /api/api-keys/messages: delivery log shows a reason for every send that did not go out, numbers masked', async () => {
  const { models, runAsTenant, keys, post, otp } = await setup();
  const ownerToken = async (tenantId) => makeToken((await runAsTenant(tenantId, () => models.Users.findOne({ role: 'owner' }).lean())));
  const list = async (tenantId, query = '') => request(app).get(`/api/api-keys/messages${query}`).set('Authorization', `Bearer ${await ownerToken(tenantId)}`);
  const notify = (key, extra = {}) => post('/notifications', key, { to: TO, template: 'order_update', parameters: ['Order 42'], ...extra });

  // A good send, a refused template, a country refusal, a STOP, and a send Meta refused.
  assert.strictEqual((await notify(keys.a)).status, 200);
  assert.strictEqual((await notify(keys.a, { template: 'big_sale' })).body.code, 'TEMPLATE_NOT_ALLOWED');
  assert.strictEqual((await notify(keys.a, { to: '447700900123' })).body.code, 'COUNTRY_NOT_ALLOWED');
  const consent = require('../services/consent');
  await runAsTenant(1, () => consent.recordOptOut({ phone: '918888877777', source: 'inbound_keyword', text: 'STOP' }));
  assert.strictEqual((await notify(keys.a, { to: '918888877777' })).body.code, 'RECIPIENT_OPTED_OUT');
  metaFails = 400;
  assert.strictEqual((await notify(keys.a, { to: '919000000001' })).body.code, 'SEND_FAILED');
  metaFails = null;
  // A bad request with no usable number leaves nothing to mask: not logged.
  assert.strictEqual((await notify(keys.a, { to: 'abc' })).body.code, 'INVALID_PHONE');

  const res = await list(1);
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  const rows = res.body.messages;
  assert.strictEqual(rows.length, 5, JSON.stringify(rows));
  const by = (reason) => rows.find((r) => r.reason === reason);
  assert.strictEqual(rows.find((r) => r.status === 'sent').phone, '********3210');
  assert.strictEqual(by('TEMPLATE_NOT_ALLOWED').status, 'refused');
  assert.strictEqual(by('COUNTRY_NOT_ALLOWED').phone, '********0123');
  assert.strictEqual(by('RECIPIENT_OPTED_OUT').status, 'refused');
  const failed = by('SEND_FAILED');
  assert.strictEqual(failed.status, 'failed');
  assert.strictEqual(failed.detail, 'WhatsApp error 132001');
  assert.ok(failed.reason_text && failed.reason_text.length > 0, 'a failed send shows a reason in words');
  assert.ok(rows.every((r) => r.api_key === 'Messaging API tests' && r.type === 'notification' && r.template));
  // No full number, code or message text anywhere in the answer.
  const text = JSON.stringify(res.body);
  assert.ok(!text.includes(TO) && !text.includes('918888877777') && !text.includes('Order 42'));

  // A code refused for the resend gap is logged too, with the reason.
  assert.strictEqual((await otp(keys.a)).status, 200);
  assert.strictEqual((await otp(keys.a)).body.code, 'RESEND_TOO_SOON');
  const again = await list(1, '?status=refused&type=otp');
  assert.deepStrictEqual(again.body.messages.map((r) => r.reason), ['RESEND_TOO_SOON']);

  // Filters, paging, validation.
  const page = await list(1, '?limit=2');
  assert.strictEqual(page.body.messages.length, 2);
  assert.ok(page.body.next_before);
  const next = await list(1, `?limit=100&before=${page.body.next_before}`);
  assert.ok(next.body.messages.every((r) => r.id < page.body.next_before));
  assert.strictEqual((await list(1, '?status=bogus')).status, 400);
  assert.strictEqual((await list(1, '?limit=0')).status, 400);

  // Another workspace sees none of it; a missing login is refused.
  assert.strictEqual((await list(2)).body.messages.length, 0);
  assert.strictEqual((await request(app).get('/api/api-keys/messages')).status, 401);
});

test('delivery receipts: a message WhatsApp accepted but could not deliver turns its log row to failed, with the reason', async () => {
  const { models, runAsTenant, keys, post } = await setup();
  const receipts = require('../services/messagingApiReceipts');
  const ownerToken = async (tenantId) => makeToken((await runAsTenant(tenantId, () => models.Users.findOne({ role: 'owner' }).lean())));
  const list = async (tenantId) => (await request(app).get('/api/api-keys/messages').set('Authorization', `Bearer ${await ownerToken(tenantId)}`)).body.messages;

  const sent = await post('/notifications', keys.a, { to: TO, template: 'order_update', parameters: ['Order 42'] });
  assert.strictEqual(sent.status, 200, JSON.stringify(sent.body));
  const wamid = sent.body.message_id;
  assert.strictEqual((await list(1))[0].status, 'sent');

  const errors = [{ code: 131026, title: 'Message undeliverable', message: 'Message undeliverable', error_data: { details: 'Receiver is incapable of receiving this message' } }];
  // Only a "failed" receipt changes the row; delivered or read leave it alone.
  assert.strictEqual(await runAsTenant(1, () => receipts.recordDeliveryFailure({ wamid, status: 'delivered' })), 0);
  // Another workspace's webhook cannot touch this workspace's row.
  assert.strictEqual(await runAsTenant(2, () => receipts.recordDeliveryFailure({ wamid, status: 'failed', errors })), 0);
  assert.strictEqual((await list(1))[0].status, 'sent');

  assert.strictEqual(await runAsTenant(1, () => receipts.recordDeliveryFailure({ wamid, status: 'failed', errors })), 1);
  const [row] = await list(1);
  assert.strictEqual(row.status, 'failed');
  assert.strictEqual(row.reason, 'DELIVERY_FAILED');
  assert.strictEqual(row.detail, 'WhatsApp error 131026: Message undeliverable');
  assert.ok(/could not deliver/.test(row.reason_text), row.reason_text);
  assert.strictEqual(row.phone, '********3210');
  // The same receipt twice changes nothing more; the details of the person (error_data) are not kept.
  assert.strictEqual(await runAsTenant(1, () => receipts.recordDeliveryFailure({ wamid, status: 'failed', errors })), 0);
  assert.ok(!JSON.stringify(await list(1)).includes('incapable'));
});

test('GET /api/api-keys/messages: number, key and date filters, numbered pages with a total', async () => {
  const { models, runAsTenant, keys, post } = await setup();
  const ownerToken = async (tenantId) => makeToken((await runAsTenant(tenantId, () => models.Users.findOne({ role: 'owner' }).lean())));
  const token = await ownerToken(1);
  const list = (query = '') => request(app).get(`/api/api-keys/messages${query}`).set('Authorization', `Bearer ${token}`);
  const notify = (to) => post('/notifications', keys.a, { to, template: 'order_update', parameters: ['x'] });
  for (const to of [TO, '919000000001', '919000000002']) assert.strictEqual((await notify(to)).status, 200);

  // Number: the last digits or the whole number; never echoes the full number.
  const byLast = await list('?phone=3210');
  assert.deepStrictEqual(byLast.body.messages.map((r) => r.phone), ['********3210']);
  assert.strictEqual((await list(`?phone=${TO}`)).body.messages.length, 1);
  assert.strictEqual((await list('?phone=12ab')).status, 400);

  // Key.
  const [key] = (await request(app).get('/api/api-keys').set('Authorization', `Bearer ${token}`)).body.keys;
  assert.strictEqual((await list(`?api_key_id=${key.id}`)).body.messages.length, 3);
  assert.strictEqual((await list(`?api_key_id=${key.id + 999}`)).body.messages.length, 0);
  assert.strictEqual((await list('?api_key_id=x')).status, 400);

  // Dates (India time, "to" inclusive).
  await runAsTenant(1, () => models.MessagingApiMessages.updateOne({ phone_masked: '********3210' }, { $set: { created_at: new Date('2026-01-10T10:00:00+05:30') } }));
  assert.strictEqual((await list('?from=2026-01-10&to=2026-01-10')).body.messages.length, 1);
  assert.strictEqual((await list('?to=2026-01-09')).body.messages.length, 0);
  assert.strictEqual((await list('?from=2026-01-11')).body.messages.length, 2);
  assert.strictEqual((await list('?from=10-01-2026')).status, 400);

  // Numbered pages carry the total of the filtered rows.
  const p1 = await list('?page=1&limit=2');
  assert.strictEqual(p1.body.total, 3);
  assert.strictEqual(p1.body.messages.length, 2);
  const p2 = await list('?page=2&limit=2');
  assert.strictEqual(p2.body.messages.length, 1);
  assert.ok(p2.body.messages[0].id < p1.body.messages[1].id);
  assert.strictEqual((await list('?page=0')).status, 400);
  assert.strictEqual((await list('?page=1&before=5')).status, 400);
});

test('GET /api/api-keys/usage and GET /api/tenant: this month against the plan, and the switch for the sidebar', async () => {
  const { models, runAsTenant, keys, post, sys } = await setup();
  const ownerToken = async (tenantId) => makeToken((await runAsTenant(tenantId, () => models.Users.findOne({ role: 'owner' }).lean())));
  await sys(() => models.Tenants.updateOne({ id: 1 }, { $set: { 'messaging_api.api_plan': 'growth' } }));
  assert.strictEqual((await post('/notifications', keys.a, { to: TO, template: 'order_update', parameters: ['x'] })).status, 200);

  const token1 = await ownerToken(1);
  const res = await request(app).get('/api/api-keys/usage').set('Authorization', `Bearer ${token1}`);
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.strictEqual(res.body.enabled, true);
  assert.deepStrictEqual(res.body.used, { otp: 0, notification: 1, total: 1 });
  assert.strictEqual(res.body.plan.code, 'growth');
  assert.strictEqual(res.body.messages_left, 29999);
  // Same numbers as the API key's own /api/v1/usage.
  const v1 = await request(app).get('/api/v1/usage').set('Authorization', `Bearer ${keys.a}`);
  const { enabled, payments, plan_until: planUntil, api_plans: apiPlans, ...rest } = res.body;
  assert.deepStrictEqual(apiPlans.map((p) => p.code), ['starter', 'growth', 'scale']);
  assert.deepStrictEqual(rest, v1.body);
  assert.strictEqual(planUntil, null); // set by staff, not paid online
  assert.strictEqual(payments.can_pay, false); // online payment is off in this suite

  // Workspace never switched on: answers, but says so.
  const off = await request(app).get('/api/api-keys/usage').set('Authorization', `Bearer ${await ownerToken(3)}`);
  assert.strictEqual(off.body.enabled, false);
  assert.strictEqual(off.body.used.total, 0);
  assert.strictEqual((await request(app).get('/api/api-keys/usage')).status, 401);

  // The sidebar flags; the approved numbers never reach the browser.
  const tenant = await request(app).get('/api/tenant').set('Authorization', `Bearer ${token1}`);
  assert.strictEqual(tenant.body.tenant.messaging_api_enabled, true);
  assert.strictEqual(tenant.body.permissions.manage_api_keys, true);
  assert.ok(!JSON.stringify(tenant.body).includes(SENDER_A));
  const tenantOff = await request(app).get('/api/tenant').set('Authorization', `Bearer ${await ownerToken(3)}`);
  assert.strictEqual(tenantOff.body.tenant.messaging_api_enabled, false);
});
