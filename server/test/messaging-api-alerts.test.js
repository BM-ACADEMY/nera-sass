/**
 * Messaging API usage alerts (services/messagingApiAlerts.js) and the
 * settings routes GET/PUT /api/api-keys/alerts.
 *   - crossing 80% sends once, 100% sends once
 *   - no duplicates under parallel checks
 *   - settings off / no API plan -> nothing
 *   - a new India-time month starts again
 *   - a real API send triggers the check without waiting for it
 * In-memory MongoDB; email goes to notify's memory outbox; Meta is stubbed.
 */
const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const axios = require('axios');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

let app;
const realPost = axios.post;
let calls = [];

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.MFA_ENFORCED = 'false';
  await startTestDb();
  ({ app } = require('../server'));
  axios.post = async (url, body, opts) => {
    if (!String(url).includes('graph.facebook.com')) return realPost(url, body, opts);
    calls.push({ url, body });
    return { data: { messages: [{ id: `wamid.T${calls.length}` }] } };
  };
});

test.after(async () => {
  axios.post = realPost;
  await stopTestDb();
});

test.beforeEach(async () => {
  await clearCollections();
  require('../services/notify').clearOutbox();
  calls = [];
  delete process.env.MESSAGING_API_ALERT_WHATSAPP;
});

const alerts = () => require('../services/messagingApiAlerts');
const notify = () => require('../services/notify');
const NOW = new Date('2026-12-10T06:00:00Z');

let seq = 0;
async function workspace({ id = 1, api = { enabled: true, approved_phone_number_ids: ['111111111111111'], api_plan: 'starter' }, prefs = null } = {}) {
  const { Tenants, Users } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  await runAsSystem(() => Tenants.create({ id, name: `Workspace ${id}`, status: 'active', language: 'en', timezone: 'Asia/Kolkata', messaging_api: api, messaging_api_alerts: prefs }));
  const owner = (await runAsSystem(() => Users.create({
    email: `owner${++seq}@acme.test`, name: 'Owner', password_hash: 'x', is_active: true, token_version: 0, tenant_id: id, role: 'owner',
  }))).toObject();
  return owner;
}

async function setUsage(tenantId, total, month = '2026-12') {
  const { MessagingApiUsage } = require('../models');
  const { runAsTenant } = require('../services/tenantContext');
  await runAsTenant(tenantId, () => MessagingApiUsage.updateOne({ month }, { $set: { notification: total, total } }, { upsert: true }));
}

const sentEmails = () => notify().outbox().filter((m) => /Messaging API/.test(m.subject));

test('crossing 80% sends once, 100% sends once, parallel checks never send twice', async () => {
  const owner = await workspace();
  // Starter plan: 10,000 a month.
  await setUsage(1, 7999);
  assert.strictEqual(await alerts().check(1, NOW), null);
  assert.strictEqual(sentEmails().length, 0);

  await setUsage(1, 8000);
  const results = await Promise.all(Array.from({ length: 10 }, () => alerts().check(1, NOW)));
  assert.deepStrictEqual(results.filter(Boolean), [80]);
  assert.strictEqual(sentEmails().length, 1);
  assert.strictEqual(sentEmails()[0].to, owner.email);
  assert.match(sentEmails()[0].subject, /80%/);
  assert.match(sentEmails()[0].text, /8000 of the 10000/);

  await setUsage(1, 9500);
  assert.strictEqual(await alerts().check(1, NOW), null);
  await setUsage(1, 10000);
  const again = await Promise.all(Array.from({ length: 10 }, () => alerts().check(1, NOW)));
  assert.deepStrictEqual(again.filter(Boolean), [100]);
  assert.strictEqual(sentEmails().length, 2);
  assert.match(sentEmails()[1].subject, /used up/);
  await setUsage(1, 12000);
  assert.strictEqual(await alerts().check(1, NOW), null);
  assert.strictEqual(sentEmails().length, 2);
});

test('jumping straight past 100% sends one email, not two', async () => {
  await workspace();
  await setUsage(1, 10500);
  assert.strictEqual(await alerts().check(1, NOW), 100);
  assert.strictEqual(await alerts().check(1, NOW), null);
  assert.strictEqual(sentEmails().length, 1);
});

test('settings off, no plan or API off: nothing is sent', async () => {
  await workspace({ id: 1, prefs: { threshold_80: false, threshold_100: true, email: true, whatsapp: true } });
  await workspace({ id: 2, prefs: { threshold_80: true, threshold_100: true, email: false, whatsapp: true } });
  await workspace({ id: 3, api: { enabled: true, approved_phone_number_ids: [], api_plan: null } });
  await workspace({ id: 4, api: { enabled: false, approved_phone_number_ids: [], api_plan: 'starter' } });
  for (const id of [1, 2, 3, 4]) await setUsage(id, 8500);
  for (const id of [1, 2, 3, 4]) assert.strictEqual(await alerts().check(id, NOW), null);
  assert.strictEqual(sentEmails().length, 0);
  // WhatsApp is off by default: email off + WhatsApp on still sends nothing.
  assert.strictEqual(alerts().whatsappEnabled(), false);
  assert.strictEqual(calls.length, 0);
});

test('a new India-time month alerts again', async () => {
  await workspace();
  await setUsage(1, 8000, '2026-12');
  assert.strictEqual(await alerts().check(1, NOW), 80);
  // 1 Jan 2027 00:30 India time is still 31 Dec in UTC.
  const january = new Date('2026-12-31T19:00:00Z');
  assert.strictEqual(await alerts().check(1, january), null); // January has no usage yet
  await setUsage(1, 8000, '2027-01');
  assert.strictEqual(await alerts().check(1, january), 80);
  assert.strictEqual(sentEmails().length, 2);
});

test('WhatsApp copy only with MESSAGING_API_ALERT_WHATSAPP=true and an approved template', async () => {
  await workspace();
  const { Tenants } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  await runAsSystem(() => Tenants.updateOne({ id: 1 }, { $set: { alerts_whatsapp: { opted_in: true, number: '919876543210' } } }));
  await setUsage(1, 8000);
  assert.strictEqual(await alerts().check(1, NOW), 80);
  assert.strictEqual(calls.length, 0); // flag off
  process.env.MESSAGING_API_ALERT_WHATSAPP = 'true';
  await setUsage(1, 10000);
  assert.strictEqual(await alerts().check(1, NOW), 100);
  assert.strictEqual(calls.length, 0); // no NERA_ALERT_* template configured: nothing goes out
  assert.strictEqual(sentEmails().length, 2);
});

test('GET/PUT /api/api-keys/alerts: defaults, validation, saved per workspace, owner only', async () => {
  const owner = await workspace();
  const other = await workspace({ id: 2 });
  const token = makeToken(owner);
  const get = (t) => request(app).get('/api/api-keys/alerts').set('Authorization', `Bearer ${t}`);
  const put = (t, body) => request(app).put('/api/api-keys/alerts').set('Authorization', `Bearer ${t}`).send(body);

  let res = await get(token);
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.deepStrictEqual(res.body.alerts, { threshold_80: true, threshold_100: true, email: true, whatsapp: true });
  assert.strictEqual(res.body.whatsapp_available, false);

  assert.strictEqual((await put(token, { threshold_80: 'no' })).status, 400);
  assert.strictEqual((await put(token, { colour: true })).status, 400);
  assert.strictEqual((await put(token, [true])).status, 400);

  res = await put(token, { threshold_80: false, whatsapp: false });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.deepStrictEqual(res.body.alerts, { threshold_80: false, threshold_100: true, email: true, whatsapp: false });
  assert.deepStrictEqual((await get(token)).body.alerts, res.body.alerts);
  // Another workspace keeps its own defaults.
  assert.strictEqual((await get(makeToken(other))).body.alerts.threshold_80, true);

  // The saved setting is used: 80% now sends nothing.
  await setUsage(1, 8000);
  assert.strictEqual(await alerts().check(1, NOW), null);

  assert.strictEqual((await request(app).get('/api/api-keys/alerts')).status, 401);
  const { Users } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const agent = (await runAsSystem(() => Users.create({ email: 'agent@acme.test', name: 'Agent', password_hash: 'x', is_active: true, token_version: 0, tenant_id: 1, role: 'agent' }))).toObject();
  assert.strictEqual((await put(makeToken(agent), { email: false })).status, 403);
});

test('a counted API send runs the check without waiting for it', async () => {
  const owner = await workspace();
  const { Clients, MetaWhatsappTemplates } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  await runAsTenant(1, () => Clients.create({ name: 'Brand', phone_number_id: '111111111111111', wa_access_token: 'token-1', whatsapp_status: 'verified', wa_business_id: 'WABA1' }));
  await runAsSystem(() => MetaWhatsappTemplates.create({ template_id: 'WABA1-order_update', waba_id: 'WABA1', name: 'order_update', language: 'en', status: 'APPROVED', category: 'UTILITY' }));
  const keyRes = await request(app).post('/api/api-keys').set('Authorization', `Bearer ${makeToken(owner)}`).send({ name: 'Alerts test', rate_limit_per_minute: 600 });
  assert.strictEqual(keyRes.status, 201, JSON.stringify(keyRes.body));
  const rules = require('../services/messagingApiRules');
  await setUsage(1, 7999, rules.indiaMonth(new Date()));

  const res = await request(app).post('/api/v1/notifications').set('Authorization', `Bearer ${keyRes.body.key}`)
    .send({ to: '919876543210', template: 'order_update', parameters: ['x'] });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  for (let i = 0; i < 50 && sentEmails().length === 0; i += 1) await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(sentEmails().length, 1);
  assert.match(sentEmails()[0].subject, /80%/);
});
