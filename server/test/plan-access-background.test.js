/**
 * Work that runs without a person follows the plan too: campaigns and the send
 * queue, AI replies, follow-ups, booking, the n8n routes, the wake-up template
 * and the assistant. Meta, n8n and the AI are stubbed.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken, TEST_INTERNAL_KEY } = require('./setup');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const HASH = bcrypt.hashSync('Original-Pass-1', 4);
const PROFILE = {
  business_name: 'Sunrise Dental', business_description: 'Family dental clinic', service_area: 'Anna Nagar',
  business_hours: { days: [0, 1, 2, 3, 4, 5, 6], open: '00:00', close: '23:59' }, timezone: 'Asia/Kolkata',
  products_and_services: ['Cleaning'], qualifying_questions: ['Treatment needed?'], conversation_goal: 'book_appointment',
  tone: 'Warm', languages: ['English'], pricing_policy: 'share_listed', after_hours_message: 'Closed', handoff_contacts: 'Front desk',
};

test('Background work follows the plan', async (t) => {
  Object.assign(process.env, {
    NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory', MFA_ENFORCED: 'false',
    NERA_META_APP_SECRET: 'test-app-secret', AI_SENDING_HOURS: '0-24', WALLET_TOPUP_ENABLED: 'true', WA_SEND_PER_MINUTE: '100000',
  });
  delete process.env.BILLING_REQUIRE_PLAN;
  await startTestDb();
  const { app, runDueCampaigns } = require('../server');
  const axios = require('axios');
  const openRouter = require('../services/openrouter');
  const models = require('../models');
  const { AiReplyLogs, BrainDocs, BrainProfiles, Campaigns, CampaignMessageQueue, Clients, Conversations, Leads, Messages, Subscriptions, Templates, Tenants, Users, WalletLedger } = models;
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { encryptToken } = require('../services/clientSecrets');
  const billing = require('../services/billing');
  const consent = require('../services/consent');
  const queue = require('../services/whatsappSendQueue');
  const assistantTools = require('../services/assistantTools');
  const { describeUser } = require('../services/permissions');
  const sys = (fn) => runAsSystem(fn, 'test');
  const at = (days) => new Date(Date.now() + days * DAY);
  const service = (id = 1) => ({ 'x-internal-key': TEST_INTERNAL_KEY, 'x-tenant-id': String(id) });
  const realPost = axios.post;
  const realGenerate = openRouter.models.generateContent;
  let meta;
  let prompts;
  let output;
  let onPrompt;

  t.after(async () => {
    axios.post = realPost;
    openRouter.models.generateContent = realGenerate;
    delete process.env.PLAN_ACCESS_MODE;
    await stopTestDb();
  });
  t.beforeEach(async () => {
    await clearCollections();
    await billing.plans.ensureDefaultPlans();
    process.env.PLAN_ACCESS_MODE = 'on';
    meta = [];
    prompts = [];
    output = { reply: 'Hello from the AI' };
    onPrompt = null;
    axios.post = async (url, body) => {
      if (!/^https:\/\/graph\.facebook\.com\//.test(url)) throw new Error(`Unexpected URL in test: ${url}`);
      meta.push(body);
      return { data: { messages: [{ id: `wamid.${crypto.randomUUID()}` }] } };
    };
    openRouter.models.generateContent = async ({ contents, config }) => {
      prompts.push(`${config?.system || ''}\n${contents}`);
      if (onPrompt) await onPrompt();
      return { text: JSON.stringify({ handoff: false, handoff_reason: null, lead_updates: {}, opt_out: false, ...output }), usage: { prompt_tokens: 5, completion_tokens: 2 } };
    };
  });

  async function seed(plan, { id = 1 } = {}) {
    const owner = (await sys(() => Users.create({ tenant_id: id, role: 'owner', email: `o${id}@t.test`, name: 'Owner', password_hash: HASH, is_active: true, token_version: 0 }))).toObject();
    await sys(() => Tenants.create({ id, name: `T${id}`, status: 'active', timezone: 'Asia/Kolkata', owner_user_id: owner.id }));
    return runAsTenant(id, async () => {
      if (plan) await billing.subscriptions.activate({ plan: await billing.plans.planByCode(plan) });
      const brand = (await Clients.create({ name: `Brand ${id}`, phone_number_id: `PN${id}`, whatsapp_status: 'verified', ...encryptToken('test-dummy-token') })).toObject();
      await BrainProfiles.create({ profile: PROFILE, ai_enabled: true, brain_version: 1, version_type: 'client' });
      const lead = (await Leads.create({ name: 'Ravi', phone: '919876543210', client_id: brand.id, status: 'new', last_inbound_at: new Date() })).toObject();
      const conversation = (await Conversations.create({ lead_id: lead.id, phone: '9876543210', status: 'open' })).toObject();
      const message = (await Messages.create({ conversation_id: conversation.id, direction: 'inbound', content: 'Do you have a slot?', msg_type: 'text', sent_at: new Date() })).toObject();
      const template = (await Templates.create({ name: 'promo', category: 'MARKETING', body: 'Big offer', header_format: 'NONE', status: 'approved', client_id: brand.id })).toObject();
      return { id, owner, brand, lead, conversation, message, template, headers: { Authorization: `Bearer ${makeToken(owner)}` } };
    });
  }
  const endPlan = (id = 1) => runAsTenant(id, () => Subscriptions.updateOne({}, { $set: { current_period_end: new Date(Date.now() - 1000) } }));
  const renew = (code, id = 1) => runAsTenant(id, async () => billing.subscriptions.activate({ plan: await billing.plans.planByCode(code) }));

  /** A campaign that is sending, with `count` people waiting in the queue. */
  async function running(s, count, extra = {}) {
    return runAsTenant(s.id, async () => {
      const campaign = (await Campaigns.create({ name: 'Diwali', client_id: s.brand.id, template_id: s.template.id, status: 'running', header_format: 'NONE', ...extra })).toObject();
      for (let i = 0; i < count; i += 1) {
        const lead = (await Leads.create({ name: `P${i}`, phone: `9198000000${10 + i}`, client_id: s.brand.id })).toObject();
        await consent.recordOptIn({ phone: lead.phone, leadId: lead.id, source: 'shop', text: 'ok' });
        await CampaignMessageQueue.create({
          campaign_id: campaign.id, lead_id: lead.id, status: 'pending', phone: lead.phone, name: lead.name, template_name: 'promo', template_body: 'Big offer', header_format: 'NONE',
          template_parameters: {}, phone_number_id: s.brand.phone_number_id, kind: 'marketing', msg_type: 'template', source: 'campaign', attempts: 0, next_attempt_at: new Date(Date.now() - 1000),
        });
      }
      return campaign;
    });
  }
  const campaignOf = (id, tenant = 1) => runAsTenant(tenant, () => Campaigns.findOne({ id }).lean());
  const rows = (id, tenant = 1) => runAsTenant(tenant, () => CampaignMessageQueue.find({ campaign_id: id }).sort({ id: 1 }).lean());
  const resume = (s, id, body = {}) => request(app).post(`/api/campaigns/${id}/resume`).set(s.headers).send(body);

  await t.test('C1. A campaign scheduled before the plan ended and due after it is paused, not sent; off sends as today', async () => {
    const s = await seed('whatsapp');
    const make = () => runAsTenant(1, async () => (await Campaigns.create({ name: 'Later', client_id: s.brand.id, template_id: s.template.id, status: 'scheduled', scheduled_at: new Date(Date.now() - 1000), header_format: 'NONE', target_status: 'all' })).toObject());
    const campaign = await make();
    await endPlan();
    assert.deepStrictEqual(await runDueCampaigns(), []);
    const row = await campaignOf(campaign.id);
    assert.strictEqual(row.status, 'paused');
    assert.match(row.paused_reason, /plan does not include Campaigns/);
    assert.strictEqual(meta.length, 0);
    await renew('whatsapp');
    assert.deepStrictEqual(await runDueCampaigns(), [], 'a renewal never starts it');
    assert.strictEqual((await campaignOf(campaign.id)).status, 'paused');
    await endPlan();
    for (const mode of ['off', 'report']) {
      process.env.PLAN_ACCESS_MODE = mode;
      const other = await make();
      assert.deepStrictEqual(await runDueCampaigns(), [other.id], `${mode}: started as today`);
      assert.notStrictEqual((await campaignOf(other.id)).status, 'paused');
    }
  });

  await t.test('C2. The queue stops in the middle, waits after the upgrade, and Resume sends to the rest only once', async () => {
    const s = await seed('whatsapp');
    const campaign = await running(s, 4);
    // Two are sent, then the plan ends.
    await runAsTenant(1, async () => { const last = (await rows(campaign.id)).slice(2).map((r) => r.id); await CampaignMessageQueue.updateMany({ id: { $in: last } }, { $set: { next_attempt_at: at(1) } }); });
    await queue.processBatch({});
    assert.strictEqual(meta.length, 2);
    await runAsTenant(1, () => CampaignMessageQueue.updateMany({ status: 'pending' }, { $set: { next_attempt_at: new Date(Date.now() - 1000) } }));
    await endPlan();
    await queue.processBatch({});
    assert.strictEqual(meta.length, 2, 'nothing more after the end');
    assert.strictEqual((await campaignOf(campaign.id)).status, 'paused');
    assert.deepStrictEqual((await rows(campaign.id)).map((r) => r.status), ['sent', 'sent', 'paused', 'paused']);

    assert.strictEqual((await resume(s, campaign.id)).body.code, 'PLAN_LOCKED');
    await renew('whatsapp');
    await queue.processBatch({});
    assert.strictEqual(meta.length, 2, 'the upgrade alone sends nothing');

    // One of the two left said STOP meanwhile.
    const [, , third] = await rows(campaign.id);
    await runAsTenant(1, () => consent.recordOptOut({ phone: third.phone, leadId: third.lead_id, source: 'inbound_keyword', text: 'STOP' }));
    const [one, two] = await Promise.all([resume(s, campaign.id), resume(s, campaign.id)]);
    assert.deepStrictEqual([one.status, two.status].sort(), [200, 409], `${JSON.stringify(one.body)} ${JSON.stringify(two.body)}`);
    await queue.processBatch({});
    await queue.processBatch({});
    assert.strictEqual(meta.length, 3, 'one more person, once');
    assert.strictEqual(new Set(meta.map((m) => m.to)).size, 3);
    assert.strictEqual((await campaignOf(campaign.id)).status, 'completed');
  });

  await t.test('C3. Resume asks after 7 days with the age and the people left, and checks template and daily limit', async () => {
    const s = await seed('whatsapp');
    const campaign = await running(s, 3);
    await runAsTenant(1, async () => {
      await Campaigns.updateOne({ id: campaign.id }, { $set: { status: 'paused', paused_at: at(-9) } });
      await CampaignMessageQueue.updateMany({}, { $set: { status: 'paused' } });
      await Templates.updateOne({ id: s.template.id }, { $set: { status: 'rejected' } });
    });
    assert.strictEqual((await resume(s, campaign.id)).body.code, 'TEMPLATE_NOT_APPROVED');
    await runAsTenant(1, () => Templates.updateOne({ id: s.template.id }, { $set: { status: 'approved' } }));
    const ask = await resume(s, campaign.id);
    assert.strictEqual(ask.status, 409);
    assert.deepStrictEqual([ask.body.code, ask.body.paused_days, ask.body.people_left], ['CONFIRM_OLD_CAMPAIGN', 9, 3]);
    process.env.WA_DEFAULT_DAILY_CAP = '1';
    const yes = await resume(s, campaign.id, { confirm_old: true });
    if (yes.status === 409) {
      assert.strictEqual(yes.body.code, 'DAILY_LIMIT_EXCEEDED');
      assert.strictEqual((await resume(s, campaign.id, { confirm_old: true, send_rest_later: true })).status, 200);
    } else assert.strictEqual(yes.status, 200, JSON.stringify(yes.body));
    delete process.env.WA_DEFAULT_DAILY_CAP;
    const staff = (await sys(() => Users.create({ tenant_id: 1, role: 'staff', sections: ['leads'], email: 's@t.test', name: 'S', password_hash: HASH, is_active: true, token_version: 0 }))).toObject();
    assert.strictEqual((await request(app).post(`/api/campaigns/${campaign.id}/resume`).set('Authorization', `Bearer ${makeToken(staff)}`).send({})).status, 403);
  });

  await t.test('C4. One workspace without a plan does not stop another; a plan that cannot be read makes the queue wait', async () => {
    const a = await seed(null, { id: 1 });
    const b = await seed('whatsapp', { id: 2 });
    const one = await running(a, 1);
    const two = await running(b, 1);
    const real = billing.subscriptions.active;
    billing.subscriptions.active = async () => { throw new Error('database down'); };
    try { await queue.processBatch({}); } finally { billing.subscriptions.active = real; }
    assert.strictEqual(meta.length, 0);
    assert.strictEqual((await campaignOf(one.id)).status, 'running', 'not paused for a database error');
    await queue.processBatch({});
    assert.strictEqual(meta.length, 1);
    assert.strictEqual((await campaignOf(one.id)).status, 'paused');
    assert.notStrictEqual((await campaignOf(two.id, 2)).status, 'paused');
  });

  const aiReply = (s) => request(app).post('/api/internal/ai/reply').set(service(s.id)).send({ lead_id: s.lead.id, message_id: s.message.id });

  await t.test('A1. Without AI Brain: no reply, no AI call, no wallet charge, a normal answer for n8n; the chat stays with the team', async () => {
    const s = await seed('desk');
    await runAsTenant(1, () => billing.wallet.credit({ amountPaise: 100000, reason: 'topup', referenceType: 'test', referenceId: 't' }));
    const answers = {
      reply: await aiReply(s),
      send: await request(app).post('/api/internal/send-reply').set(service()).send({ lead_id: s.lead.id, message: 'Hi' }),
      template: await request(app).post('/api/internal/send-template').set(service()).send({ lead_id: s.lead.id, template: 'follow_up' }),
      mark: await request(app).post('/api/internal/followups/mark').set(service()).send({ lead_id: s.lead.id, step: 1 }),
    };
    for (const [name, res] of Object.entries(answers)) {
      assert.strictEqual(res.status, 200, name);
      assert.deepStrictEqual([res.body.success, res.body.sent, res.body.code], [false, false, 'PLAN_LOCKED'], name);
    }
    await runAsTenant(1, () => BrainDocs.create({ client_id: s.brand.id, doc_type: 'pricing', content: 'SECRET price' }));
    const context = await request(app).get('/api/internal/context').set(service()).query({ lead_id: s.lead.id });
    assert.strictEqual(context.status, 200);
    assert.strictEqual(context.body.ai_paused, true);
    assert.ok(!/SECRET|slot/.test(JSON.stringify(context.body)));
    assert.deepStrictEqual([meta.length, prompts.length], [0, 0]);
    assert.strictEqual(await runAsTenant(1, () => WalletLedger.countDocuments({ direction: 'debit' })), 0);
    const lead = await runAsTenant(1, () => Leads.findOne({ id: s.lead.id }).lean());
    assert.notStrictEqual(lead.ai_paused, true, 'the chat itself is not changed, so AI works again after an upgrade');
    await renew('whatsapp');
    assert.strictEqual((await aiReply(s)).body.sent, true);
    assert.strictEqual(meta.length, 1);
  });

  await t.test('A2. The plan ends while the AI is writing: the reply is not sent and not charged', async () => {
    const s = await seed('whatsapp');
    onPrompt = () => endPlan();
    const res = await aiReply(s);
    assert.ok(res.status < 500, JSON.stringify(res.body));
    assert.notStrictEqual(res.body.sent, true);
    assert.strictEqual(meta.length, 0);
    assert.strictEqual(await runAsTenant(1, () => WalletLedger.countDocuments({})), 0);
    assert.strictEqual(await runAsTenant(1, () => AiReplyLogs.countDocuments({ status: 'sent' })), 0);
  });

  await t.test('A3. A plan that cannot be read is an error n8n may retry, not a stop', async () => {
    const s = await seed('whatsapp');
    const real = billing.subscriptions.active;
    billing.subscriptions.active = async () => { throw new Error('database down'); };
    try {
      const res = await aiReply(s);
      assert.strictEqual(res.status, 503);
      assert.strictEqual(res.body.code, 'PLAN_CHECK_FAILED');
    } finally { billing.subscriptions.active = real; }
    assert.strictEqual(meta.length, 0);
  });

  await t.test('A4. Without Plugins the AI offers and books nothing', async () => {
    const s = await seed('whatsapp');
    output = { reply: 'Booked for tomorrow', meeting: { action: 'book', start: at(1).toISOString() }, appointment: { action: 'book', start: at(1).toISOString() } };
    const res = await aiReply(s);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.match(prompts[0], /cannot book|can not book|not book/i);
    assert.strictEqual(await runAsTenant(1, () => models.Appointments.countDocuments({})), 0);
    assert.ok(!(await runAsTenant(1, () => Leads.findOne({ id: s.lead.id }).lean())).call_booked_at);
  });

  await t.test('F1. Follow-ups due: a locked workspace is left out and its date dropped, another one stays', async () => {
    const a = await seed('desk', { id: 1 });
    const b = await seed('whatsapp', { id: 2 });
    for (const s of [a, b]) {
      await runAsTenant(s.id, () => Leads.updateOne({ id: s.lead.id }, { $set: { ai_followup_due: new Date(Date.now() - HOUR), ai_followup_step: 0, last_inbound_at: new Date(Date.now() - 2 * HOUR) } }));
    }
    const res = await request(app).get('/api/internal/followups/due').set('x-internal-key', TEST_INTERNAL_KEY);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.ok(!JSON.stringify(res.body).includes('"tenant_id":1'), JSON.stringify(res.body));
    assert.strictEqual((await runAsTenant(1, () => Leads.findOne({ id: a.lead.id }).lean())).ai_followup_due, null);
    assert.ok((await runAsTenant(2, () => Leads.findOne({ id: b.lead.id }).lean())).ai_followup_due);
  });

  await t.test('T1. System templates keep working on Desk; the wake-up template needs a running plan and says what was not sent', async () => {
    const s = await seed('desk');
    await runAsTenant(1, async () => {
      await Templates.create({ name: 'payment_received', category: 'UTILITY', body: 'Paid', status: 'approved', client_id: s.brand.id });
      await Messages.updateMany({}, { $set: { sent_at: at(-2) } });
      await consent.recordOptIn({ leadId: s.lead.id, source: 'form', text: 'Agreed' });
    });
    const paid = await request(app).post('/api/internal/send-template').set(service()).send({ lead_id: s.lead.id, template: 'payment_received' });
    assert.strictEqual(paid.status, 200, JSON.stringify(paid.body));
    assert.strictEqual(paid.body.success, true);
    await runAsTenant(1, () => Messages.deleteMany({ msg_type: 'template' }));
    meta.length = 0;
    const send = () => request(app).post('/api/whatsapp/send').set(s.headers).send({ lead_id: s.lead.id, message: 'My own text', msg_type: 'text' });
    const woke = (await send()).body;
    assert.deepStrictEqual([woke.window_closed, woke.own_message_sent, woke.template_sent], [true, false, true], JSON.stringify(woke));
    assert.match(woke.message, /not sent/i);
    assert.strictEqual(meta.length, 1);
    assert.strictEqual(meta[0].type, 'template');
    // The chat belongs to a plan section, so without a plan the route itself is locked.
    await endPlan();
    await runAsTenant(1, () => Messages.deleteMany({ msg_type: 'template' }));
    assert.strictEqual((await send()).body.code, 'PLAN_LOCKED');
    assert.strictEqual(meta.length, 1);
  });

  await t.test('I1. An incoming WhatsApp message without a plan is saved, and nothing answers it', async () => {
    const s = await seed(null);
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'W1', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', metadata: { phone_number_id: 'PN1' }, contacts: [{ wa_id: '919811111111', profile: { name: 'New person' } }],
      messages: [{ from: '919811111111', id: 'wamid.in1', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Hello, price please' } }],
    } }] }] });
    const signature = `sha256=${crypto.createHmac('sha256', 'test-app-secret').update(body).digest('hex')}`;
    const res = await request(app).post('/webhook/whatsapp').set('Content-Type', 'application/json').set('x-hub-signature-256', signature).send(body);
    assert.strictEqual(res.status, 200);
    for (let i = 0; i < 50 && !(await runAsTenant(1, () => Messages.exists({ content: 'Hello, price please' }))); i += 1) await new Promise((r) => { setTimeout(r, 100); });
    assert.ok(await runAsTenant(1, () => Messages.exists({ content: 'Hello, price please' })));
    assert.ok(await runAsTenant(1, () => Leads.exists({ phone: /9811111111$/ })));
    assert.deepStrictEqual([meta.length, prompts.length], [0, 0]);
    assert.strictEqual((await request(app).get('/api/inbox').set(s.headers)).body.code, 'PLAN_LOCKED');
  });

  await t.test('S1. The assistant has no tools for locked sections', async () => {
    const { openSections } = require('../services/planAccess');
    const names = async (s) => {
      const tenant = await sys(() => Tenants.findOne({ id: s.id }).lean());
      const identity = describeUser(s.owner);
      const open = await openSections({ identity, tenant, tenantId: s.id });
      return assistantTools.definitions({ panel: 'client', identity, user: s.owner, tenant, open }).map((row) => row.function?.name || row.name);
    };
    const none = await names(await seed(null, { id: 1 }));
    const desk = await names(await seed('desk', { id: 2 }));
    const all = await names(await seed('complete', { id: 3 }));
    assert.ok(none.length < desk.length && desk.length < all.length, JSON.stringify({ none, desk, all }));
    assert.ok(!none.some((name) => /lead|campaign|report|follow/i.test(name)), JSON.stringify(none));
    assert.ok(!desk.some((name) => /campaign/i.test(name)), JSON.stringify(desk));
  });
});
