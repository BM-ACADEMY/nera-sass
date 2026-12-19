/**
 * Admin panel Campaigns: bulk templates from the platform's own number. Real
 * server.js app on an in-memory MongoDB; Meta is stubbed.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const request = require('supertest');
const axiosModule = require('axios');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

const SECRET = 'test-webhook-secret';
const PHONE = 'PLATFORM_PHONE_1';
const realRequest = axiosModule.Axios.prototype.request;
let app;
let sends = [];
let metaFails = null; // (to) => error to throw, or null

test.before(async () => {
  Object.assign(process.env, {
    NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory', NERA_META_APP_SECRET: SECRET,
    PLATFORM_WA_PHONE_NUMBER_ID: PHONE, PLATFORM_WA_ACCESS_TOKEN: 'dummy-platform-token', PLATFORM_WA_BUSINESS_ACCOUNT_ID: 'WABA_P',
  });
  axiosModule.Axios.prototype.request = async function stub(config) {
    const url = String(config.url || '');
    if (!url.startsWith('https://graph.facebook.com/') || !url.endsWith('/messages')) throw new Error(`blocked outbound call ${url}`);
    const data = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    sends.push(data);
    const error = metaFails?.(data.to);
    if (error) throw error;
    return { data: { messages: [{ id: `wamid.${data.to}.${sends.length}` }] }, status: 200 };
  };
  await startTestDb();
  ({ app } = require('../server'));
});
test.after(async () => {
  axiosModule.Axios.prototype.request = realRequest;
  await stopTestDb();
});

test('Platform campaigns', async (t) => {
  const { Users, Tenants, PlatformWaContacts, PlatformWaMessages, PlatformCampaigns, PlatformCampaignRecipients, MetaWhatsappPhoneNumbers, MetaWhatsappTemplates } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const campaigns = require('../services/platformCampaigns');
  const sys = (fn) => runAsSystem(fn, 'test');
  const tick = (options) => sys(() => campaigns.tick({ limit: 100, ...options }));
  const bearer = (user) => ({ Authorization: `Bearer ${makeToken(user, { mfa: true })}` });
  let ops;

  async function seed() {
    await clearCollections();
    sends = [];
    metaFails = null;
    const staff = async (role) => (await sys(() => Users.create({ tenant_id: null, is_platform_staff: true, staff_role: role, email: `${role}@nera.test`, name: role, is_active: true, token_version: 0 }))).toObject();
    ops = await staff('ops');
    await sys(() => MetaWhatsappPhoneNumbers.create({ phone_number_id: PHONE, waba_id: 'WABA_P', display_phone_number: '+91 90000 00001', quality_rating: 'GREEN', raw_data: { messaging_limit_tier: 'TIER_250' } }));
    await sys(() => MetaWhatsappTemplates.create([
      { template_id: 'T1', waba_id: 'WABA_P', name: 'update', language: 'en', status: 'APPROVED', category: 'UTILITY', components: [{ type: 'BODY', text: 'Hi {{1}}, code {{2}}' }] },
      { template_id: 'T2', waba_id: 'WABA_P', name: 'offer', language: 'en', status: 'APPROVED', category: 'MARKETING', components: [{ type: 'BODY', text: 'Offer for {{1}}' }] },
    ]));
    await sys(() => PlatformWaContacts.create([
      { id: 1, wa_id: '919000000001', name: 'Ravi', labels: ['demo'], marketing_status: 'opted_in' },
      { id: 2, wa_id: '919000000002', profile_name: 'Meena' },
      { id: 3, wa_id: '919000000003', name: 'Stopped', marketing_status: 'opted_out' },
    ]));
    await PlatformWaContacts.syncCounter(); // fixed ids above keep the send order
    return { support: await staff('support') };
  }
  const call = (method, path, body) => request(app)[method](`/api/admin/campaigns${path}`).set(bearer(ops)).send(body);
  const utility = { name: 'News', template_name: 'update', template_language: 'en', audience: { kind: 'all' }, values: { body: { 1: { source: 'name' }, 2: { source: 'custom', value: 'X9' } } } };
  const offer = { name: 'Offer', template_name: 'offer', template_language: 'en', audience: { kind: 'all' }, values: { body: { 1: { source: 'name' } } } };
  const create = async (body) => {
    const res = await call('post', '', { ...body, preview_confirmed: true });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    return res.body.campaign;
  };
  const progress = async (id) => (await call('get', `/${id}/progress`)).body.campaign;
  const webhook = (value) => {
    const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'WABA_P', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: PHONE }, ...value } }] }] });
    return request(app).post('/webhook/whatsapp').set('Content-Type', 'application/json').set('X-Hub-Signature-256', `sha256=${crypto.createHmac('sha256', SECRET).update(raw).digest('hex')}`).send(raw);
  };
  const inbound = (from, text) => webhook({ contacts: [], messages: [{ from, id: `wamid.in.${crypto.randomUUID()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] });

  await t.test('C1. Only founder and ops; never a customer', async () => {
    const { support } = await seed();
    assert.strictEqual((await request(app).get('/api/admin/campaigns').set(bearer(support))).status, 403);
    await sys(() => Tenants.create({ id: 5, name: 'T', status: 'active' }));
    const owner = (await runAsTenant(5, () => Users.create({ role: 'owner', email: 'o@t.test', is_active: true, token_version: 0 }))).toObject();
    assert.ok([401, 403].includes((await request(app).get('/api/admin/campaigns').set(bearer(owner))).status));
    const setup = (await call('get', '/setup')).body;
    assert.deepStrictEqual(setup.audience, { total: 3, opted_in: 1, labels: [{ name: 'demo', count: 1 }] });
    assert.strictEqual(setup.limit.daily_limit, 250);
  });

  await t.test('C2. Preview sends nothing; confirming sends to all but opted-out people', async () => {
    await seed();
    const { preview } = (await call('post', '/preview', utility)).body;
    assert.strictEqual(preview.can_send, true, JSON.stringify(preview.blockers));
    assert.deepStrictEqual(preview.audience, { total: 3, will_send: 2, left_out: { opted_out: 1, no_consent: 0, invalid_phone: 0 } });
    assert.strictEqual(preview.sample[0].message, 'Hi Ravi, code X9');
    assert.strictEqual((await call('post', '', utility)).body.code, 'PREVIEW_REQUIRED');
    assert.strictEqual(await PlatformCampaigns.countDocuments({}), 0);

    const { id } = await create(utility);
    assert.strictEqual(sends.length, 0);
    await tick();
    await tick();
    assert.deepStrictEqual(sends.map((s) => s.to), ['919000000001', '919000000002']);
    assert.deepStrictEqual(sends[1].template.components[0].parameters.map((p) => p.text), ['Meena', 'X9']);
    const done = await progress(id);
    assert.strictEqual(done.status, 'completed');
    assert.deepStrictEqual([done.counts.sent, done.counts.skipped], [2, 1]);
  });

  await t.test('C3. A marketing template needs agreement', async () => {
    await seed();
    await create(offer);
    await tick();
    assert.deepStrictEqual(sends.map((s) => s.to), ['919000000001']);
    await sys(() => PlatformWaContacts.updateMany({}, { $set: { marketing_status: null } }));
    const { preview } = (await call('post', '/preview', offer)).body;
    assert.match(preview.blockers[0], /agreed/);
  });

  await t.test('C4. An uploaded list: columns, opt-in, and never over a STOP', async () => {
    await seed();
    const values = { body: { 1: { source: 'list' } } };
    const csv = 'phone,name,whatsapp_opt_in,Body {{1}}\n919000000003,Stopped,yes,A\n919000000009,New,yes,Pongal\n919000000010,NoConsent,no,B\n12,Bad,yes,C\n';
    const upload = (save, text = csv) => request(app).post('/api/admin/campaigns/lists').set(bearer(ops))
      .field('template_name', 'offer').field('template_language', 'en').field('values', JSON.stringify(values)).field('save', String(save)).attach('file', Buffer.from(text), 'people.csv');
    const checked = await upload(false);
    assert.deepStrictEqual([checked.body.summary.ready, checked.body.summary.skipped_count, checked.body.list_id], [3, 1, undefined]);
    assert.match((await upload(false, 'phone\n919000000009\n')).body.error, /Body \{\{1\}\}/);
    const { list_id: listId } = (await upload(true)).body;
    const campaign = await create({ ...offer, values, audience: { kind: 'list', list_id: listId } });
    assert.strictEqual(campaign.audience.filename, 'people.csv');
    await tick();
    assert.deepStrictEqual(sends.map((s) => [s.to, s.template.components[0].parameters[0].text]), [['919000000009', 'Pongal']]);
    const added = await PlatformWaContacts.findOne({ wa_id: '919000000009' }).lean();
    assert.deepStrictEqual([added.marketing_status, added.name], ['opted_in', 'New']);
    assert.strictEqual((await PlatformWaContacts.findOne({ wa_id: '919000000003' }).lean()).marketing_status, 'opted_out');
  });

  await t.test('C5. Scheduled: waits, can be moved and cancelled', async () => {
    await seed();
    const at = new Date(Date.now() + 2 * 86400000).toISOString();
    const { id } = await create({ ...utility, scheduled_at: at });
    await tick();
    assert.strictEqual(sends.length, 0);
    assert.strictEqual((await call('patch', `/${id}`, { scheduled_at: '2020-01-01T10:00' })).status, 400);
    assert.strictEqual((await call('patch', `/${id}`, { name: 'Renamed' })).body.campaign.name, 'Renamed');
    assert.strictEqual((await call('post', `/${id}/cancel`)).body.campaign.status, 'cancelled');
    await tick({ now: new Date(Date.now() + 3 * 86400000) });
    assert.strictEqual(sends.length, 0);

    await create({ ...utility, scheduled_at: at });
    await tick({ now: new Date(Date.now() + 3 * 86400000) });
    assert.strictEqual(sends.length, 2);
  });

  await t.test('C6. Over the daily limit: needs agreement, the rest goes the next day', async () => {
    await seed();
    await sys(() => PlatformWaMessages.insertMany(Array.from({ length: 249 }, (_, i) => ({ id: 1000 + i, contact_id: 1, direction: 'outbound', type: 'template', status: 'sent', wa_message_id: `old.${i}`, created_at: new Date() }))));
    assert.strictEqual((await call('post', '', { ...utility, preview_confirmed: true })).body.code, 'DAILY_LIMIT_EXCEEDED');
    const { id } = await create({ ...utility, send_rest_later: true });
    await tick();
    assert.strictEqual(sends.length, 1);
    const waiting = await progress(id);
    assert.strictEqual(waiting.status, 'running');
    assert.ok(new Date(waiting.waiting_until) > new Date());
    await tick({ now: new Date(Date.now() + 86400000) });
    assert.strictEqual(sends.length, 2);
  });

  await t.test('C7. Rate limits retry once later; a lost answer is never sent twice', async () => {
    await seed();
    metaFails = () => Object.assign(new Error('busy'), { response: { status: 429, data: { error: { message: 'Too many', code: 130429 } } } });
    const first = await create(utility);
    await tick();
    assert.strictEqual(sends.length, 1, 'pauses after the first refusal');
    assert.strictEqual(await PlatformWaMessages.countDocuments({}), 0, 'no failed copy in the chat');
    metaFails = null;
    await tick({ now: new Date(Date.now() + 120000) });
    assert.strictEqual((await progress(first.id)).counts.sent, 2);

    metaFails = () => Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
    const second = await create({ ...utility, audience: { kind: 'label', label: 'demo' } });
    await tick();
    assert.strictEqual((await progress(second.id)).status, 'failed');
    assert.strictEqual((await call('post', `/${second.id}/retry`)).status, 409);
  });

  await t.test('C8. Retry reaches only those who were refused; stop drops the rest', async () => {
    await seed();
    metaFails = () => Object.assign(new Error('bad'), { response: { status: 400, data: { error: { message: 'Undeliverable', code: 131026 } } } });
    const { id } = await create(utility);
    await tick();
    assert.strictEqual((await progress(id)).status, 'failed');
    metaFails = null;
    assert.strictEqual((await call('post', `/${id}/retry`)).status, 200);
    assert.strictEqual((await call('delete', `/${id}`)).status, 409, 'running');
    await tick({ limit: 1 });
    const stopped = (await call('post', `/${id}/cancel`)).body.campaign;
    assert.strictEqual(stopped.status, 'cancelled');
    const before = sends.length;
    await tick();
    assert.strictEqual(sends.length, before);
    assert.strictEqual((await call('delete', `/${id}`)).status, 200);
    assert.strictEqual(await PlatformCampaignRecipients.countDocuments({}), 0);
  });

  await t.test('C9. Receipts, replies, STOP and START', async () => {
    await seed();
    const { id } = await create(utility);
    await tick();
    const row = await PlatformCampaignRecipients.findOne({ wa_id: '919000000001' }).lean();
    const status = (name) => webhook({ statuses: [{ id: row.wa_message_id, status: name, timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: row.wa_id }] });
    await status('delivered');
    await status('read');
    await inbound('919000000002', 'Thanks, tell me more');
    const { counts } = await progress(id);
    assert.deepStrictEqual([counts.sent, counts.delivered, counts.read, counts.replied], [2, 2, 2, 1]);
    const consent = async (waId) => (await PlatformWaContacts.findOne({ wa_id: waId }).lean()).marketing_status;
    assert.strictEqual(await consent('919000000002'), null, 'an ordinary reply changes nothing');
    await inbound('919000000001', 'STOP');
    assert.strictEqual(await consent('919000000001'), 'opted_out');
    await inbound('919000000001', 'START');
    assert.strictEqual(await consent('919000000001'), 'opted_in');
  });
});
