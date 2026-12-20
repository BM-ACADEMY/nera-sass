/**
 * Bulk Campaigns: Meta's code on failed messages, "Retry failed" and
 * "Send a test". Meta is stubbed.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

const HOUR = 3600 * 1000;
let app, models, runAsSystem, runAsTenant, encryptToken, consent, queue;
const realPost = axios.post;
const metaCalls = [];
let metaError = null; // Meta's answer to the next sends

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.EMAIL_DELIVERY = 'memory';
  process.env.MFA_ENFORCED = 'false';
  process.env.NERA_META_APP_SECRET = 'test-app-secret';
  await startTestDb();
  models = require('../models');
  ({ runAsSystem, runAsTenant } = require('../services/tenantContext'));
  ({ encryptToken } = require('../services/clientSecrets'));
  consent = require('../services/consent');
  queue = require('../services/whatsappSendQueue');
  ({ app } = require('../server'));
  axios.post = async (url, body) => {
    if (!/^https:\/\/graph\.facebook\.com\//.test(url)) throw new Error(`Unexpected URL in test: ${url}`);
    metaCalls.push({ url, body });
    if (metaError) throw Object.assign(new Error('Request failed'), { response: { status: 400, data: { error: metaError } } });
    return { data: { messages: [{ id: `wamid.${metaCalls.length}` }] } };
  };
});
test.after(async () => { axios.post = realPost; await stopTestDb(); });

async function reset() { metaCalls.length = 0; metaError = null; await clearCollections(); }

async function seed(tenantId = 1) {
  await runAsSystem(() => models.Tenants.create({ id: tenantId, name: `Shop ${tenantId}`, status: 'active' }), 'test');
  const owner = (await runAsSystem(() => models.Users.create({
    tenant_id: tenantId, role: 'owner', email: `owner${tenantId}@shop.test`, name: 'Owner', phone: '919700000001', password_hash: bcrypt.hashSync('Original-Pass-1', 4), is_active: true, token_version: 0,
  }), 'test')).toObject();
  return runAsTenant(tenantId, async () => {
    const brand = (await models.Clients.create({ name: 'Brand', phone_number_id: `PN${tenantId}`, whatsapp_status: 'verified', ...encryptToken('test-dummy-token') })).toObject();
    const template = (await models.Templates.create({ name: 'promo', category: 'MARKETING', body: 'Hi {{1}}', header_format: 'IMAGE', status: 'approved', client_id: brand.id })).toObject();
    return { tenantId, brand, template, headers: { Authorization: `Bearer ${makeToken(owner)}` } };
  });
}

/** A finished campaign with one queue row and one log per entry: { status, code, hoursAgo, optOut... }. */
async function finished(s, entries, extra = {}) {
  return runAsTenant(s.tenantId, async () => {
    const campaign = (await models.Campaigns.create({
      name: 'Diwali', client_id: s.brand.id, template_id: s.template.id, status: 'completed', header_format: 'IMAGE', header_media_id: '111', ...extra,
    })).toObject();
    const leads = [];
    for (const [i, entry] of entries.entries()) {
      const at = new Date(Date.now() - (entry.hoursAgo || 0) * HOUR);
      const lead = (await models.Leads.create({ name: `Lead ${i}`, phone: `9198000000${10 + i}`, client_id: s.brand.id })).toObject();
      await consent.recordOptIn({ phone: lead.phone, leadId: lead.id, source: 'shop', text: 'ok' });
      const common = { campaign_id: campaign.id, lead_id: lead.id, error_code: entry.code ?? null, error_message: entry.message ?? null, wa_message_id: entry.wamid ?? null };
      await models.CampaignMessageQueue.create({
        ...common, status: entry.queueStatus || entry.status, phone: lead.phone, name: lead.name, template_name: 'promo', template_body: 'Hi {{1}}',
        header_format: 'IMAGE', header_media_id: '111', template_parameters: { body: { 1: { source: 'recipient_name' } } }, phone_number_id: s.brand.phone_number_id,
        kind: 'marketing', msg_type: 'template', source: 'campaign', attempts: 5, processed_at: at,
      });
      await models.CampaignLogs.create({ ...common, status: entry.status, sent_at: at });
      if (entry.optOut) await consent.recordOptOut({ phone: lead.phone, leadId: lead.id, source: 'inbound_keyword', text: 'STOP' });
      leads.push(lead);
    }
    return { campaign, leads };
  });
}

const retry = (s, id, body = {}) => request(app).post(`/api/campaigns/${id}/retry-failed`).set(s.headers).send(body);
const report = async (s, id) => (await request(app).get(`/api/campaigns/${id}/logs`).set(s.headers)).body;
const rowOf = (leadId) => runAsTenant(1, () => models.CampaignMessageQueue.findOne({ lead_id: leadId }).lean());

const failedReceipt = (wamid, code, title) => {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'WABA1', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { phone_number_id: 'PN1', display_phone_number: '919000000001' },
    statuses: [{ id: wamid, status: 'failed', recipient_id: '919800000010', errors: [{ code, title }] }],
  } }] }] });
  const signature = `sha256=${crypto.createHmac('sha256', process.env.NERA_META_APP_SECRET).update(body).digest('hex')}`;
  return request(app).post('/webhook/whatsapp').set('Content-Type', 'application/json').set('X-Hub-Signature-256', signature).send(body);
};
async function until(check) {
  for (let i = 0; i < 100; i += 1) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => { setTimeout(resolve, 20); });
  }
  throw new Error('Timed out');
}

test('Failure codes and Retry failed', async (t) => {
  t.beforeEach(reset);

  await t.test('R1. Only failed messages go again, with the same template, values and header; activity is logged', async () => {
    const s = await seed();
    const { campaign, leads } = await finished(s, [{ status: 'failed', code: 131026 }, { status: 'sent', wamid: 'old' }, { status: 'skipped' }]);
    const before = await report(s, campaign.id);
    assert.strictEqual(before.retry.ready, 1);
    assert.strictEqual(before.logs.find((l) => l.status === 'failed').error_code, 131026);

    const both = await Promise.all([retry(s, campaign.id), retry(s, campaign.id)]);
    assert.deepStrictEqual(both.map((r) => r.status).sort(), [200, 409], 'a double click queues once');
    assert.strictEqual(both.find((r) => r.status === 200).body.queued, 1);
    await queue.processBatch();
    assert.strictEqual(metaCalls.length, 1);
    assert.strictEqual(metaCalls[0].body.to, leads[0].phone);
    assert.deepStrictEqual(metaCalls[0].body.template.components, [
      { type: 'header', parameters: [{ type: 'image', image: { id: '111' } }] },
      { type: 'body', parameters: [{ type: 'text', text: 'Lead 0' }] },
    ]);
    const after = await report(s, campaign.id);
    assert.deepStrictEqual(after.logs.map((l) => l.status).sort(), ['sent', 'sent', 'skipped'], 'the failed line is replaced by the new result');
    assert.strictEqual(after.retry.ready, 0);
    await runAsTenant(1, async () => {
      assert.strictEqual((await models.Campaigns.findOne({ id: campaign.id }).lean()).status, 'completed');
    });
    const entry = await runAsSystem(() => models.AuditEvents.findOne({ event: 'CAMPAIGN_RETRIED' }).lean(), 'test');
    assert.match(JSON.stringify(entry), /Retried 1 failed message of campaign/);
  });

  await t.test('R2. 131049 waits 24 hours after the failure; then it goes', async () => {
    const s = await seed();
    const { campaign, leads } = await finished(s, [{ status: 'failed', code: 131049, hoursAgo: 2 }]);
    const res = await retry(s, campaign.id);
    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.code, 'RETRY_LATER');
    assert.ok(Math.abs(new Date(res.body.retry_at) - (Date.now() + 22 * HOUR)) < 60000);
    const { retry: info, logs } = await report(s, campaign.id);
    assert.strictEqual(info.waiting, 1);
    assert.strictEqual(logs[0].retry_after, res.body.retry_at);
    await runAsTenant(1, () => models.CampaignMessageQueue.updateOne({ lead_id: leads[0].id }, { $set: { processed_at: new Date(Date.now() - 25 * HOUR) } }));
    assert.strictEqual((await retry(s, campaign.id)).status, 200);
  });

  await t.test('R3. Contacts who opted out since are skipped, not sent', async () => {
    const s = await seed();
    const { campaign, leads } = await finished(s, [{ status: 'failed', code: 131026, optOut: true }, { status: 'failed', code: 131026 }]);
    const res = await retry(s, campaign.id);
    assert.deepStrictEqual([res.body.queued, res.body.opted_out], [1, 1]);
    await queue.processBatch();
    assert.deepStrictEqual(metaCalls.map((c) => c.body.to), [leads[1].phone]);
    assert.strictEqual((await report(s, campaign.id)).logs.find((l) => l.lead_id === leads[0].id).status, 'skipped');
  });

  await t.test('R4. A header image older than 30 days must be uploaded again', async () => {
    const s = await seed();
    const { campaign } = await finished(s, [{ status: 'failed', code: 131026 }], { created_at: new Date(Date.now() - 31 * 24 * HOUR) });
    assert.strictEqual((await retry(s, campaign.id)).body.code, 'HEADER_MEDIA_EXPIRED');
    assert.strictEqual((await report(s, campaign.id)).retry.needs_header_media, true);
    assert.strictEqual((await retry(s, campaign.id, { header_media_id: '222' })).status, 200);
    await queue.processBatch();
    assert.strictEqual(metaCalls[0].body.template.components[0].parameters[0].image.id, '222');
    assert.strictEqual((await report(s, campaign.id)).retry.needs_header_media, false);
  });

  await t.test('R5. Meta codes are stored: refused at once, or later by webhook', async () => {
    const s = await seed();
    const { campaign, leads } = await finished(s, [{ status: 'failed', code: 131026 }]);
    metaError = { code: 132000, message: 'Number of parameters does not match' };
    await retry(s, campaign.id);
    await queue.processBatch();
    const refused = await rowOf(leads[0].id);
    assert.deepStrictEqual([refused.status, refused.error_code], ['failed', 132000]);

    metaError = null;
    await retry(s, campaign.id);
    await queue.processBatch();
    const sent = await rowOf(leads[0].id);
    assert.deepStrictEqual([sent.status, sent.error_code], ['sent', null]);
    await failedReceipt(sent.wa_message_id, 131049, 'This message was not delivered to maintain healthy ecosystem engagement.');
    await until(async () => (await rowOf(leads[0].id)).status === 'failed');
    const { logs, retry: info } = await report(s, campaign.id);
    assert.deepStrictEqual([logs[0].error_code, info.ready, info.waiting], [131049, 0, 1]);
  });

  await t.test('R6. Failures stored before this change (no code, queue row still "sent") can be retried', async () => {
    const s = await seed();
    const { campaign } = await finished(s, [{ status: 'failed', queueStatus: 'sent', wamid: 'wamid.old', message: 'This message was not delivered to maintain healthy ecosystem engagement.', hoursAgo: 30 }]);
    assert.strictEqual((await report(s, campaign.id)).logs[0].error_code, 131049);
    assert.strictEqual((await retry(s, campaign.id)).body.queued, 1);
    await queue.processBatch();
    assert.strictEqual(metaCalls.length, 1);
  });

  await t.test('R7. Another workspace cannot retry it; a running campaign is refused', async () => {
    const s = await seed(1);
    const other = await seed(2);
    const { campaign } = await finished(s, [{ status: 'failed', code: 131026 }], { status: 'running' });
    assert.strictEqual((await retry(other, campaign.id)).status, 404);
    assert.strictEqual((await retry(s, campaign.id)).body.code, 'NOT_RETRYABLE');
  });
});

test('Send a test', async (t) => {
  t.beforeEach(reset);
  const send = (s, body = {}) => request(app).post('/api/campaigns/test-send').set(s.headers).send({
    client_id: s.brand.id, template_id: s.template.id, phone: '+91 97000 00001', header_media_id: '333',
    template_parameters: { body: { 1: { source: 'excel_parameter', column: 'Offer', section: 'body', number: 1 } } }, ...body,
  });
  const numberState = (set) => runAsTenant(1, () => models.WhatsappNumberState.updateOne({ phone_number_id: 'PN1' }, { $set: set }));

  await t.test('T1. Goes to the own number from the brand number, counts in the limit, no campaign is saved', async () => {
    const s = await seed();
    const res = await send(s);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual(res.body.test.ok, true, JSON.stringify(res.body));
    assert.match(metaCalls[0].url, /\/PN1\/messages$/);
    assert.strictEqual(metaCalls[0].body.to, '919700000001');
    assert.strictEqual(metaCalls[0].body.template.components[0].parameters[0].image.id, '333');
    assert.strictEqual(metaCalls[0].body.template.components[1].parameters[0].text, 'Offer');
    await runAsTenant(1, async () => {
      assert.strictEqual((await models.WhatsappNumberState.findOne({ phone_number_id: 'PN1' }).lean()).templates_today, 1);
      assert.strictEqual(await models.Campaigns.countDocuments({}), 0);
    });
  });

  await t.test('T2. A Meta refusal comes back with its code, at once or later, and is not sent again', async () => {
    const s = await seed();
    metaError = { code: 132012, message: 'Parameter format does not match' };
    const refused = (await send(s)).body.test;
    assert.deepStrictEqual([refused.ok, refused.error_code], [false, 132012]);
    metaError = null;
    const { id } = (await send(s)).body.test;
    const row = await runAsTenant(1, () => models.CampaignMessageQueue.findOne({ id }).lean());
    await failedReceipt(row.wa_message_id, 131049, 'Not delivered');
    const later = await until(async () => {
      const { test: state } = (await request(app).get(`/api/campaigns/test-send/${id}`).set(s.headers)).body;
      return state.ok ? null : state;
    });
    assert.strictEqual(later.error_code, 131049);
    metaCalls.length = 0;
    await queue.processBatch({ now: new Date(Date.now() + HOUR) });
    assert.strictEqual(metaCalls.length, 0);
  });

  await t.test('T3. Opt-in, STOP, the marketing pause and the daily limit still hold', async () => {
    const s = await seed();
    assert.match((await send(s, { phone: '919811111111' })).body.test.error_message, /not opted in/);
    await runAsTenant(1, () => require('../services/numberHealth').pauseMarketing('PN1'));
    assert.match((await send(s)).body.test.error_message, /paused/);
    await numberState({ marketing_paused: false, templates_today: 250, daily_cap: 250, day: new Date().toISOString().slice(0, 10) });
    assert.match((await send(s)).body.test.error_message, /Daily limit/);
    await runAsTenant(1, () => consent.recordOptOut({ phone: '919700000001', source: 'inbound_keyword', text: 'STOP' }));
    assert.match((await send(s)).body.test.error_message, /asked us to stop/);
    await queue.processBatch({ now: new Date(Date.now() + 48 * HOUR) });
    assert.strictEqual(metaCalls.length, 0, 'a refused test is never sent later');
  });

  await t.test('T4. Missing header image, bad number and another workspace brand are refused', async () => {
    const s = await seed(1);
    const other = await seed(2);
    assert.strictEqual((await send(s, { header_media_id: '' })).body.code, 'HEADER_MEDIA_REQUIRED');
    assert.strictEqual((await send(s, { phone: '123' })).body.code, 'INVALID_PHONE');
    assert.strictEqual((await send(s, { client_id: other.brand.id })).status, 400);
    assert.strictEqual(metaCalls.length, 0);
  });
});

test('Every failure has a plain reason and what to do', async () => {
  const { failureAdvice } = await import(pathToFileURL(path.join(__dirname, '../../client/src/views/campaigns/helpers.js')));
  for (const code of [131049, 131026, 131047, 132000, 132012, 132001, 131056, 130472, 131050, 130429, 999999, null]) {
    const { reason, action } = failureAdvice({ error_code: code, error_message: 'Some (#1) OAuthException' });
    assert.ok(reason && action && !/OAuth|\d{6}/.test(reason + action), String(code));
  }
  assert.match(failureAdvice({ error_code: 131049 }).action, /after 24 hours/);
  assert.match(failureAdvice({ error_message: 'x (Meta error 131026)' }).reason, /not on WhatsApp/);
  assert.match(failureAdvice({ error_code: 132012 }).action, /values and header/);
});
