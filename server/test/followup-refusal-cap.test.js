/**
 * #208: a lead who says No gets nothing more, and every lead gets at most ONE
 * follow-up in total. In-memory MongoDB, Meta stubbed, no n8n.
 */
const test = require('node:test');
const assert = require('node:assert');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, TEST_INTERNAL_KEY } = require('./setup');
const { isRefusal } = require('../services/optOutKeywords');

let app;
const metaCalls = [];
const realPost = axios.post;
const HOUR = 3600000;
const DAY = 24 * HOUR;
let models, runAsSystem, runAsTenant, encryptToken, ai;

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.EMAIL_DELIVERY = 'memory';
  process.env.MFA_ENFORCED = 'false';
  process.env.AI_SENDING_HOURS = '0-24';
  process.env.NERA_META_APP_SECRET = 'test-dummy-webhook-secret';
  await startTestDb();
  models = require('../models');
  ({ runAsSystem, runAsTenant } = require('../services/tenantContext'));
  ({ encryptToken } = require('../services/clientSecrets'));
  ai = require('../services/aiAutomation');
  ({ app } = require('../server'));
  axios.post = async (url, body) => {
    if (!/^https:\/\/graph\.facebook\.com\//.test(url)) throw new Error(`Unexpected URL in test: ${url}`);
    metaCalls.push({ url, body });
    return { data: { messages: [{ id: `wamid.${metaCalls.length}` }] } };
  };
});
test.after(async () => { axios.post = realPost; delete process.env.AI_FOLLOWUP_MAX_TOTAL; await stopTestDb(); });
test.beforeEach(async () => { metaCalls.length = 0; delete process.env.AI_FOLLOWUP_MAX_TOTAL; await clearCollections(); });

const platform = { 'x-internal-key': TEST_INTERNAL_KEY };
const service = (tenantId) => ({ 'x-internal-key': TEST_INTERNAL_KEY, 'x-tenant-id': String(tenantId) });
const signed = (payload) => {
  const body = JSON.stringify(payload);
  const signature = 'sha256=' + crypto.createHmac('sha256', process.env.NERA_META_APP_SECRET).update(body).digest('hex');
  return request(app).post('/webhook/whatsapp').set('Content-Type', 'application/json').set('X-Hub-Signature-256', signature).send(body);
};
const inbound = (phoneNumberId, from, text) => signed({
  object: 'whatsapp_business_account',
  entry: [{ id: 'WABA1', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { display_phone_number: '919000000001', phone_number_id: phoneNumberId },
    contacts: [{ profile: { name: 'Raja' }, wa_id: from }],
    messages: [{ from, id: `wamid.in.${crypto.randomUUID()}`, timestamp: '1700000000', type: 'text', text: { body: text } }],
  } }] }],
});
const due = async () => (await request(app).get('/api/internal/followups/due').set(platform)).body.items;

let phoneSeq = 919800000000;
async function seedTenant(tenantId, tenantFields = {}) {
  await runAsSystem(() => models.Tenants.create({ id: tenantId, name: `Shop ${tenantId}`, status: 'active', timezone: 'Asia/Kolkata', language: 'en', ...tenantFields }), 'test');
  await runAsSystem(() => models.Users.create({ tenant_id: tenantId, role: 'owner', email: `o${tenantId}@shop.test`, name: 'Owner', password_hash: bcrypt.hashSync('Original-Pass-1', 4), is_active: true, token_version: 0 }), 'test');
  return runAsTenant(tenantId, async () => (await models.Clients.create({
    name: `Brand ${tenantId}`, phone_number_id: `PN${tenantId}`, wa_business_id: 'WABA1', whatsapp_number: '+91 90000 00001', whatsapp_status: 'verified', ...encryptToken(`test-dummy-token-${tenantId}`),
  })).toObject());
}
// A lead whose first message was `agoMs` ago and whose follow-up timer was started by recordInbound.
async function seedLead(tenantId, brand, { agoMs = 3 * HOUR, fields = {} } = {}) {
  const phone = String(phoneSeq++);
  const lead = await runAsTenant(tenantId, async () => (await models.Leads.create({ name: 'Raja', phone, client_id: brand.id, status: 'new', whatsapp_opt_in: true, ...fields })).toObject());
  await runAsTenant(tenantId, () => ai.recordInbound(lead.id, new Date(Date.now() - agoMs)));
  return { ...lead, phone };
}
const get = (tenantId, id) => runAsTenant(tenantId, () => models.Leads.findOne({ id }).lean());
const makeDue = (tenantId, id, extra = {}) => runAsTenant(tenantId, () => models.Leads.updateOne({ id }, { $set: { ai_followup_due: new Date(Date.now() - HOUR), ...extra } }));
const mark = (tenantId, id, step = 1) => request(app).post('/api/internal/followups/mark').set(service(tenantId)).send({ lead_id: id, step });

test('isRefusal: what counts as a refusal', () => {
  const yes = [
    'No', 'no', 'NO', 'No.', 'no!', 'Nooo', 'nope', 'Nah', 'no thanks', 'No thank you', 'No, thanks', 'not interested', 'Not interested.', "I'm not interested",
    'Im not interested', 'not interested sir', 'no need', 'dont message', "Don't message", 'do not message', "don't contact", 'dont contact me please',
    'stop messaging', 'stop', 'leave me', 'leave me alone', 'venam', 'Venam!', 'vendam', 'venda', 'No venam', 'interest illa', 'Interested illa', 'enakku interest illa',
    'enakku venam', 'வேண்டாம்', 'I dont want this', 'i do not want it', "I don't want any more", 'please stop sending', 'stop messages', 'unsubscribe me',
    "No, I'm not interested in this", 'Sorry not interested, thanks', 'no no no', '  NO  ', '🙏 no thanks',
  ];
  for (const text of yes) assert.strictEqual(isRefusal(text), true, `should be a refusal: ${JSON.stringify(text)}`);
  const no = [
    'no problem, send the price', 'no I am in Chennai', 'No problem', 'no worries send details', 'not now', 'not now, call tomorrow', 'maybe later', 'ok', 'yes',
    'hello', 'what is the price', 'no idea what this is', 'I am interested', 'interested', 'yes I am interested, send details', 'I know nobody', 'nothing', 'now',
    'send me the brochure', 'no I want the 2 BHK', 'is there no discount', 'Number is 9876543210', '', '   ', null, undefined, 'venum', 'tell me more',
    'I was not able to open the link, can you resend it to me please',
  ];
  for (const text of no) assert.strictEqual(isRefusal(text), false, `should NOT be a refusal: ${JSON.stringify(text)}`);
});

test('one follow-up in total', async (t) => {
  await t.test('the cap defaults to 1 on both plans and the env can only change it on purpose', () => {
    assert.strictEqual(ai.followupCap(), 1);
    assert.strictEqual(ai.maxStepsFor({}), 1);
    assert.strictEqual(ai.maxStepsFor({ ai_followup_plan: 'quick' }), 1);
    assert.strictEqual(ai.maxStepsFor({ ai_followup_plan: 'quick', ai_followup_template_after_window: true }), 1);
    process.env.AI_FOLLOWUP_MAX_TOTAL = '2';
    assert.strictEqual(ai.maxStepsFor({}), 2);
    process.env.AI_FOLLOWUP_MAX_TOTAL = 'abc';
    assert.strictEqual(ai.followupCap(), 1);
  });

  for (const plan of ['default', 'quick']) {
    await t.test(`${plan} plan: a lead who never replies gets exactly one follow-up, however many due/mark cycles run`, async () => {
      const brand = await seedTenant(1, plan === 'quick' ? { ai_followup_plan: 'quick' } : {});
      const l = await seedLead(1, brand, { agoMs: plan === 'quick' ? 3 * HOUR : 3 * DAY });
      await makeDue(1, l.id);
      let items = await due();
      assert.strictEqual(items.length, 1);
      assert.deepStrictEqual([items[0].lead_id, items[0].step, items[0].max_steps], [l.id, 1, 1]);
      assert.strictEqual((await mark(1, l.id, 1)).status, 200);
      let sent = await get(1, l.id);
      assert.strictEqual(sent.ai_followups_sent, 1);
      assert.strictEqual(sent.ai_followup_due, null, 'no second follow-up is queued');
      for (let i = 0; i < 5; i += 1) {
        await makeDue(1, l.id); // even if something re-queued it
        items = await due();
        assert.deepStrictEqual(items, [], `cycle ${i}: nothing is due`);
        assert.strictEqual((await get(1, l.id)).ai_followup_due, null, 'a queued date is retired');
        await mark(1, l.id, 1); // a repeated or late mark counts nothing
        await mark(1, l.id, 2);
      }
      sent = await get(1, l.id);
      assert.strictEqual(sent.ai_followups_sent, 1, 'counted once');
    });
  }

  await t.test('a lead who replies (not a refusal) after the one follow-up gets no second one', async () => {
    const brand = await seedTenant(1);
    const l = await seedLead(1, brand, { agoMs: 3 * DAY });
    await makeDue(1, l.id);
    assert.strictEqual((await due()).length, 1);
    await mark(1, l.id, 1);
    const res = await inbound('PN1', l.phone, 'ok please send the details');
    assert.strictEqual(res.status, 200);
    const after = await get(1, l.id);
    assert.ok(!after.opted_out);
    assert.strictEqual(after.ai_followup_due, null, 'nothing scheduled after the reply');
    assert.strictEqual(ai.followupsUsed(after), 1, 'count is not reset');
    await makeDue(1, l.id);
    assert.deepStrictEqual(await due(), []);
    // and the direct call behaves the same
    await runAsTenant(1, () => ai.recordInbound(l.id));
    assert.strictEqual((await get(1, l.id)).ai_followup_due, null);
  });

  await t.test('a lead who replies before any follow-up still gets the one (timer restarts)', async () => {
    const brand = await seedTenant(1);
    const l = await seedLead(1, brand, { agoMs: 3 * DAY });
    await inbound('PN1', l.phone, 'send price please');
    const after = await get(1, l.id);
    assert.ok(Math.abs(after.ai_followup_due.getTime() - (Date.now() + 2 * DAY)) < 60000);
    assert.ok(!after.opted_out);
  });

  await t.test('leads that were nudged before this change (only ai_followup_step set) get nothing more', async () => {
    const brand = await seedTenant(1, { ai_followup_plan: 'quick' });
    const l = await seedLead(1, brand, { fields: { ai_followup_step: 1 } });
    await makeDue(1, l.id);
    assert.strictEqual(ai.followupsUsed(await get(1, l.id)), 1);
    assert.deepStrictEqual(await due(), []);
    assert.strictEqual((await get(1, l.id)).ai_followup_due, null);
    await runAsTenant(1, () => ai.recordInbound(l.id));
    assert.strictEqual((await get(1, l.id)).ai_followup_due, null);
  });
});

test('refusal', async (t) => {
  await t.test('"Not interested" after the first message: nothing more, opted out, never due, AI blocked, nothing sent', async () => {
    const brand = await seedTenant(1, { ai_followup_plan: 'quick' });
    const l = await seedLead(1, brand);
    assert.ok((await get(1, l.id)).ai_followup_due, 'a follow-up was queued before the No');
    const res = await inbound('PN1', l.phone, 'Not interested');
    assert.strictEqual(res.status, 200);
    const after = await get(1, l.id);
    assert.strictEqual(after.opted_out, true);
    assert.strictEqual(after.whatsapp_opt_out, true);
    assert.ok(after.opted_out_at && after.whatsapp_opt_out_at);
    assert.strictEqual(after.opt_out_reason, 'refused');
    assert.strictEqual(after.ai_followup_due, null);
    assert.ok(ai.followupsUsed(after) >= 1);
    assert.strictEqual(after.status, 'new', 'the lead is kept, not deleted or closed');
    assert.strictEqual(metaCalls.length, 0, 'no reply, no confirmation: nothing goes to the customer');
    await makeDue(1, l.id);
    assert.deepStrictEqual(await due(), []);
    const tenant = (await runAsSystem(() => models.Tenants.findOne({ id: 1 }).lean(), 'test'));
    assert.strictEqual(await ai.aiBlockReason(tenant, after), 'customer opted out');
    const reply = await request(app).post('/api/internal/send-reply').set(service(1)).send({ lead_id: l.id, message: 'Feel free to ask anything' });
    assert.strictEqual(reply.status, 409);
    assert.strictEqual(reply.body.code, 'CONTACT_OPTED_OUT');
    assert.strictEqual(metaCalls.length, 0);
    // A later message does not restart anything.
    await inbound('PN1', l.phone, 'Not interested');
    await inbound('PN1', l.phone, 'why are you messaging me');
    const later = await get(1, l.id);
    assert.strictEqual(later.ai_followup_due, null);
    assert.strictEqual(metaCalls.length, 0);
  });

  await t.test('No after a follow-up was sent: queued follow-up cancelled, nothing more (cap raised so one was queued)', async () => {
    process.env.AI_FOLLOWUP_MAX_TOTAL = '3';
    const brand = await seedTenant(1, { ai_followup_plan: 'quick' });
    const l = await seedLead(1, brand, { agoMs: 3 * HOUR });
    await makeDue(1, l.id);
    assert.strictEqual((await due()).length, 1);
    await mark(1, l.id, 1);
    assert.ok((await get(1, l.id)).ai_followup_due, 'a second one is queued under the raised cap');
    await inbound('PN1', l.phone, 'Not interested');
    const after = await get(1, l.id);
    assert.strictEqual(after.ai_followup_due, null);
    assert.strictEqual(after.opted_out, true);
    assert.ok(ai.followupsUsed(after) >= 3, 'allowance used up');
    await makeDue(1, l.id);
    assert.deepStrictEqual(await due(), []);
    assert.strictEqual(metaCalls.length, 0);
  });

  await t.test('No after the only follow-up (default cap): nothing more and no telecaller assignment', async () => {
    const brand = await seedTenant(1, { ai_followup_plan: 'quick' });
    await runAsSystem(() => models.Users.create({ tenant_id: 1, email: 'tele@shop.test', name: 'Tele', role: 'telecaller', password_hash: 'x' }), 'test');
    const l = await seedLead(1, brand);
    await makeDue(1, l.id);
    await due();
    await mark(1, l.id, 1);
    await inbound('PN1', l.phone, 'No');
    const after = await get(1, l.id);
    assert.strictEqual(after.opted_out, true);
    assert.ok(!after.assigned_to, 'a refusing lead is not handed to a telecaller');
    assert.ok(!after.needs_human);
    assert.strictEqual(after.ai_followup_due, null);
  });

  await t.test('"no problem send price" is not a refusal: lead stays contactable', async () => {
    const brand = await seedTenant(1);
    const l = await seedLead(1, brand, { agoMs: 3 * DAY });
    await inbound('PN1', l.phone, 'no problem send price');
    const after = await get(1, l.id);
    assert.ok(!after.opted_out && !after.whatsapp_opt_out);
    assert.ok(after.ai_followup_due, 'follow-up timer still runs');
  });

  await t.test('STOP still works the same way, with its confirmation', async () => {
    const brand = await seedTenant(1);
    const l = await seedLead(1, brand);
    await inbound('PN1', l.phone, 'STOP');
    const after = await get(1, l.id);
    assert.strictEqual(after.opted_out, true);
    assert.strictEqual(after.opt_out_reason, 'stop');
    assert.strictEqual(after.ai_followup_due, null);
    assert.strictEqual(metaCalls.length, 1, 'the STOP confirmation');
    assert.match(metaCalls[0].body.text.body, /no longer receive/);
    await makeDue(1, l.id);
    assert.deepStrictEqual(await due(), []);
  });

  for (const word of ['interest illa', 'no venam', 'vendam sir', 'Not interested!!', 'no thanks']) {
    await t.test(`refusal in Tanglish / English: ${JSON.stringify(word)}`, async () => {
      const brand = await seedTenant(1);
      const l = await seedLead(1, brand, { fields: { last_followup: new Date() } });
      await inbound('PN1', l.phone, word);
      const after = await get(1, l.id);
      assert.strictEqual(after.opted_out, true, word);
      assert.strictEqual(after.ai_followup_due, null);
      assert.strictEqual(metaCalls.length, 0);
    });
  }

  await t.test('START brings a refused lead back for replies but gives no new follow-up allowance', async () => {
    const brand = await seedTenant(1);
    const l = await seedLead(1, brand);
    await inbound('PN1', l.phone, 'Not interested');
    metaCalls.length = 0;
    await inbound('PN1', l.phone, 'START');
    const after = await get(1, l.id);
    assert.ok(!after.opted_out);
    assert.strictEqual(after.ai_followup_due, null);
    await makeDue(1, l.id);
    assert.deepStrictEqual(await due(), []);
  });

  await t.test("another workspace's leads are unaffected", async () => {
    const brand1 = await seedTenant(1);
    const brand2 = await seedTenant(2);
    const a = await seedLead(1, brand1, { agoMs: 3 * DAY });
    const b = await seedLead(2, brand2, { agoMs: 3 * DAY });
    await makeDue(1, a.id);
    await makeDue(2, b.id);
    await inbound('PN1', a.phone, 'Not interested');
    const items = await due();
    assert.deepStrictEqual(items.map((i) => [i.tenant_id, i.lead_id]), [[2, b.id]]);
    const other = await get(2, b.id);
    assert.ok(!other.opted_out);
    assert.ok(other.ai_followup_due);
  });
});

test('#283: what the "No" answers decides', async (t) => {
  const { optOutIntent } = require('../services/optOutKeywords');
  const { list, undo } = require('../scripts/review-do-not-contact');
  const QUESTION = 'Are you asking about BM TechX or BM Academy?';
  const said = (tenantId, l, content, fields = {}) => runAsTenant(tenantId, async () => {
    const key = l.phone.slice(-10);
    const conversation = await models.Conversations.findOne({ phone: key }).lean() || (await models.Conversations.create({ lead_id: l.id, phone: key, status: 'open' })).toObject();
    await models.Messages.create({ conversation_id: conversation.id, direction: 'outbound', content, is_ai: true, sent_at: new Date(), ...fields });
  });

  await t.test('the rule', () => {
    for (const text of ['No', 'vendam', 'vendaam', 'venda', 'வேண்டாம்', 'Nooo']) {
      assert.strictEqual(optOutIntent(text, 'brand_question'), null, text);
      assert.strictEqual(optOutIntent(text, null), null, text);
      assert.ok(optOutIntent(text, 'offer'), text);
    }
    assert.strictEqual(optOutIntent('not interested', 'brand_question'), null);
    assert.strictEqual(optOutIntent('not interested', null), 'refused');
    for (const to of ['brand_question', 'offer', null]) {
      assert.strictEqual(optOutIntent('STOP', to), 'stop');
      assert.strictEqual(optOutIntent('message vendam', to), 'stop');
      assert.strictEqual(optOutIntent("don't contact me", to), 'refused');
      assert.strictEqual(optOutIntent('ok', to), null);
    }
  });

  for (const word of ['No', 'vendam', 'வேண்டாம்', 'Not interested']) {
    await t.test(`${word} to the brand question keeps the lead contactable`, async () => {
      const brand = await seedTenant(1);
      const l = await seedLead(1, brand);
      await said(1, l, QUESTION);
      await inbound('PN1', l.phone, word);
      const after = await get(1, l.id);
      assert.ok(!after.opted_out && !after.whatsapp_opt_out);
      assert.ok(after.ai_followup_due);
      assert.strictEqual(metaCalls.length, 0);
    });
  }

  await t.test('STOP to the brand question still opts out; No to a template or a follow-up does too; No to another question does not', async () => {
    const brand = await seedTenant(1);
    const [a, b, c, d] = [await seedLead(1, brand), await seedLead(1, brand), await seedLead(1, brand), await seedLead(1, brand)];
    await said(1, a, QUESTION);
    await inbound('PN1', a.phone, 'STOP');
    await said(1, b, 'Big offer', { msg_type: 'template' });
    await inbound('PN1', b.phone, 'No');
    await said(1, c, 'Still looking for a website?');
    await mark(1, c.id, 1);
    await inbound('PN1', c.phone, 'No');
    await said(1, d, 'Do you have a website now?');
    await inbound('PN1', d.phone, 'No');
    assert.deepStrictEqual(await Promise.all([a, b, c, d].map(async (l) => Boolean((await get(1, l.id)).opted_out))), [true, true, true, false]);
  });

  await t.test('review script lists the lead; undo is a dry run first, then restores it without inventing consent', async () => {
    const brand = await seedTenant(1);
    const l = await seedLead(1, brand);
    await inbound('PN1', l.phone, 'Not interested');
    const rows = await list({ since: new Date(Date.now() - HOUR), tenantId: 1 });
    assert.deepStrictEqual(rows.map((r) => [r.lead, r.reason, r.said]), [[l.id, 'refused', 'Not interested']]);
    assert.deepStrictEqual(await list({ since: new Date(Date.now() + HOUR) }), []);
    assert.strictEqual((await undo({ leadId: l.id, tenantId: 1 })).changed, false);
    assert.strictEqual((await get(1, l.id)).opted_out, true);
    assert.strictEqual((await undo({ leadId: l.id, tenantId: 1, apply: true })).changed, true);
    const after = await get(1, l.id);
    assert.ok(!after.opted_out && !after.whatsapp_opt_out);
    assert.strictEqual(ai.followupsUsed(after), 0);
    assert.strictEqual((await runAsTenant(1, () => models.WhatsappConsents.findOne({}).lean())).status, 'none');
  });
});
