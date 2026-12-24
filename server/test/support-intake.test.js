/**
 * The questions the support chatbot asks before a ticket: no ticket before
 * "Raise ticket", Skip, quick picks from the own workspace, answers from our own
 * data first, one model call for the summary, files. Both models are stubs.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

let app, models, runAsSystem, openRouter, assistantModel, real;
let botReply;
let summary; // what the summary model says, or an Error
let summaryCalls = [];
const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intake-'));
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);

test.before(async () => {
  Object.assign(process.env, {
    NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory', MFA_ENFORCED: 'false',
    MEDIA_SERVER_URL: '', SUPPORT_WA_TENANT_ID: '', OPENROUTER_API_KEY: '', CHATBOT_SUPPORT_ENABLED: 'true', SUPPORT_FILES_DIR: filesDir,
  });
  await startTestDb();
  models = require('../models');
  ({ runAsSystem } = require('../services/tenantContext'));
  openRouter = require('../services/openrouter');
  assistantModel = require('../services/assistantModel');
  real = [openRouter.models.generateContent, assistantModel.complete];
  openRouter.models.generateContent = async () => ({ text: JSON.stringify(botReply), usage: {} });
  assistantModel.complete = async (options) => {
    summaryCalls.push(options);
    if (summary instanceof Error) throw summary;
    return { message: { content: JSON.stringify(summary) }, usage: { prompt_tokens: 150, completion_tokens: 60, cost: 0.00004 } };
  };
  ({ app } = require('../server'));
});
test.after(async () => {
  [openRouter.models.generateContent, assistantModel.complete] = real;
  await stopTestDb();
  fs.rmSync(filesDir, { recursive: true, force: true });
});

const sys = (fn) => runAsSystem(fn, 'test');
async function person(fields) {
  const user = (await sys(() => models.Users.create({ name: 'P', password_hash: 'x', is_active: true, role: 'owner', ...fields }))).toObject();
  return { Authorization: `Bearer ${makeToken(user, { mfa: true })}` };
}
let shop, admin;
test.beforeEach(async () => {
  await clearCollections();
  botReply = { kind: 'unsure', reply: '', sources: [] };
  summary = { subject: 'diwali_offer: variables not filled', summary: 'The variables stay empty when the template is sent.', type: 'billing' };
  summaryCalls = [];
  process.env.OPENROUTER_ASSISTANT_KEY = 'test-key';
  await sys(async () => {
    await models.Tenants.create([{ id: 1, name: 'Shop' }, { id: 2, name: 'Gym' }]);
    await models.Clients.create([
      { id: 1, tenant_id: 1, name: 'Shop', wa_business_id: 'W1', phone_number_id: 'P1', whatsapp_number: '919800000001', whatsapp_status: 'verified' },
      { id: 2, tenant_id: 2, name: 'Gym', wa_business_id: 'W2', phone_number_id: 'P2', whatsapp_number: '919800000002' },
    ]);
    await models.MetaWhatsappTemplates.create([
      { template_id: '1', waba_id: 'W1', name: 'diwali_offer', status: 'APPROVED' },
      { template_id: '2', waba_id: 'W1', name: 'big_sale', status: 'REJECTED', raw_data: { rejected_reason: 'PROMOTIONAL' } },
      { template_id: '3', waba_id: 'W2', name: 'gym_secret', status: 'REJECTED' },
    ]);
    await models.Campaigns.create([{ tenant_id: 1, name: 'Pongal' }, { tenant_id: 2, name: 'Gym campaign' }]);
  });
  shop = await person({ tenant_id: 1, email: 'a@x.test' });
  admin = await person({ tenant_id: null, role: 'founder', staff_role: 'founder', is_platform_staff: true, email: 'f@x.test' });
});

const send = (who, url, body) => request(app).post(`/api/support/chat${url}`).set(who).send(body);
const ok = async (pending) => {
  const res = await pending;
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  return res.body.session;
};
const toTeam = (body, who = shop) => ok(send(who, '/messages', { body, team: true }));
const step = (session, body, who = shop) => ok(send(who, `/${session.id}/intake`, body));
const say = (session, body) => step(session, { action: 'answer', body });
const tickets = () => sys(() => models.Tickets.find({}).sort({ id: 1 }).lean());
const last = (session) => session.messages.at(-1).body;
const firstMessage = async (ticket) => (await request(app).get(`/api/admin/support/tickets/${ticket.id}`).set(admin)).body.messages[0];
const storedFiles = () => fs.readdirSync(filesDir, { recursive: true }).filter((name) => /[0-9a-f]{32}$/.test(name));

test('asks one question at a time and raises the ticket only on "Raise ticket"', async () => {
  let session = await toTeam('Template problem');
  assert.strictEqual(session.intake.step, 'issue', 'two words do not say what is wrong');
  session = await say(session, 'the variables are not filled when I send');
  assert.strictEqual(session.intake.step, 'item');
  assert.deepStrictEqual(session.intake.picks, ['big_sale', 'diwali_offer'], 'own templates only, the ones with a problem first');
  session = await say(session, 'diwali_offer');
  assert.deepStrictEqual([session.intake.step, session.intake.upload], ['error', true]);
  session = await say(session, 'Parameter missing 132000');
  assert.strictEqual(session.intake.step, 'when');
  assert.strictEqual(summaryCalls.length, 0, 'the questions need no model');
  assert.strictEqual((await send(shop, `/${session.id}/intake`, { action: 'raise' })).status, 409, 'not before the summary');
  session = await say(session, 'Today, every time');

  assert.strictEqual(session.intake.stage, 'review');
  const { draft } = session.intake;
  assert.deepStrictEqual([draft.type, draft.subject], ['whatsapp', summary.subject], 'the topic decides the type, not the model');
  for (const part of [summary.summary, 'variables are not filled', 'Template: diwali_offer', 'Parameter missing 132000', 'Today, every time']) assert.ok(draft.details.includes(part), part);
  assert.strictEqual(session.messages.filter((m) => m.from === 'bot').length, 5, 'four questions and the summary');
  assert.deepStrictEqual([session.status, (await tickets()).length], ['bot', 0]);

  session = await step(session, { action: 'raise' });
  assert.deepStrictEqual([session.status, session.intake], ['handed_off', null]);
  const [ticket] = await tickets();
  assert.deepStrictEqual([ticket.channel, ticket.type, ticket.subject, ticket.tenant_id], ['chatbot', 'whatsapp', summary.subject, 1]);
  const { body } = await firstMessage(ticket);
  assert.ok(body.startsWith(draft.details));
  for (const line of ['Customer: Template problem', 'Customer: Parameter missing 132000', 'Assistant: Which template is it?']) assert.ok(body.includes(line), line);

  assert.strictEqual(summaryCalls.length, 1);
  const rows = await sys(() => models.AssistantUsage.find({}).lean());
  assert.deepStrictEqual(rows.map((r) => [r.feature, r.status, r.calls, r.input_tokens, r.output_tokens]), [['support_intake', 'done', 1, 150, 60]]);
});

test('Skip works on every question; Edit changes what is raised', async () => {
  let session = await toTeam('campain');
  for (const name of ['issue', 'item', 'error', 'when']) {
    assert.strictEqual(session.intake.step, name);
    if (name === 'item') assert.deepStrictEqual(session.intake.picks, ['Pongal']);
    session = await step(session, { action: 'skip' });
  }
  assert.strictEqual(session.intake.stage, 'review');
  for (const bad of [{ type: 'refund' }, { subject: ' ' }, { details: '' }, { subject: { $ne: 1 } }]) {
    assert.strictEqual((await send(shop, `/${session.id}/intake`, { action: 'raise', ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.strictEqual((await tickets()).length, 0);
  session = await step(session, { action: 'raise', type: 'technical', subject: 'My own words', details: 'Edited' });
  const [ticket] = await tickets();
  assert.deepStrictEqual([ticket.type, ticket.subject], ['technical', 'My own words']);
  assert.ok((await firstMessage(ticket)).body.startsWith('Edited'));
});

test('a clear question is not asked again; a known item is not asked for', async () => {
  const session = await toTeam('The template diwali_offer shows empty variables');
  assert.strictEqual(session.intake.step, 'error');
});

test('our own data answers first: why a template was rejected, then "Did this fix it?"', async () => {
  let session = await toTeam('My template big_sale was rejected');
  assert.strictEqual(session.intake.stage, 'fix');
  assert.match(session.messages.at(-2).body, /"big_sale" is rejected\. .+What to do: /s);
  assert.strictEqual(last(session), 'Did this fix it?');
  const solved = await step(session, { action: 'fixed', value: 'yes' });
  assert.deepStrictEqual([solved.status, solved.intake, (await tickets()).length, summaryCalls.length], ['bot', null, 0, 0]);

  session = await toTeam('My template big_sale was rejected');
  session = await step(session, { action: 'fixed', value: 'no' });
  assert.strictEqual(session.intake.step, 'error', 'goes on with the questions');
  // Picking a rejected template later shows its reason too.
  session = await toTeam('The template cannot be used at all');
  session = await say(session, 'big_sale');
  assert.strictEqual(session.intake.stage, 'fix');
  // Another workspace's template is unknown here.
  session = await toTeam('My template gym_secret was rejected by them');
  assert.doesNotMatch(JSON.stringify(session.messages.slice(1)), /gym_secret" is/);
});

test('the knowledge base answers first when the team is asked for directly', async () => {
  botReply = { kind: 'answer', reply: 'Open Billing to see your invoices.', sources: ['plans-and-billing'], quote: '| WhatsApp | Rs 1,999 | 1,000 |' };
  const realAnswer = require('../services/supportBot').answer;
  require('../services/supportBot').answer = async () => botReply;
  try {
    const session = await toTeam('Where can I see my invoices?');
    assert.deepStrictEqual([session.intake.stage, session.messages[1].body, last(session)], ['fix', botReply.reply, 'Did this fix it?']);
    assert.strictEqual((await tickets()).length, 0);
  } finally {
    require('../services/supportBot').answer = realAnswer;
  }
});

test('without the model the summary is made from the answers', async () => {
  for (const setup of [() => { summary = new Error('down'); }, () => { process.env.OPENROUTER_ASSISTANT_KEY = ''; }]) {
    setup();
    let session = await toTeam('I cannot log in to the panel');
    while (session.intake.stage === 'ask') session = await step(session, { action: 'skip' });
    assert.deepStrictEqual([session.intake.draft.type, session.intake.draft.subject], ['account', 'I cannot log in to the panel']);
    assert.match(session.intake.draft.details, /Problem: I cannot log in/);
  }
});

test('a screenshot goes with the ticket; a removed or cancelled one is deleted', async () => {
  const upload = (session, file = PNG) => request(app).post(`/api/support/chat/${session.id}/intake`).set(shop).field('action', 'answer').attach('attachments', file, 'error.png');
  let session = await toTeam('The template diwali_offer shows empty variables');
  assert.strictEqual((await upload(session, Buffer.from('not an image at all'))).status, 400);
  session = await ok(upload(session));
  assert.strictEqual(session.intake.step, 'when');
  assert.strictEqual((await upload(session)).status, 200);
  session = (await request(app).get('/api/support/chat').set(shop)).body.session;
  assert.deepStrictEqual(session.intake.files.map((f) => [f.name, f.mime, f.ref]), [['error.png', 'image/png', undefined], ['error.png', 'image/png', undefined]]);
  session = await step(session, { action: 'remove_file', file_id: session.intake.files[0].id });
  assert.strictEqual(storedFiles().length, 1);
  assert.strictEqual(session.intake.stage, 'review');
  await step(session, { action: 'raise' });
  assert.strictEqual((await firstMessage((await tickets())[0])).attachments.length, 1);

  session = await ok(upload(await toTeam('The template diwali_offer shows empty variables')));
  assert.strictEqual(storedFiles().length, 2);
  session = await step(session, { action: 'cancel' });
  assert.deepStrictEqual([session.status, session.intake, storedFiles().length, (await tickets()).length], ['bot', null, 1, 1]);
});

test('two clicks count once; staff see no picks of sections they do not have', async () => {
  let session = await toTeam('The template cannot be used at all');
  const both = await Promise.all([1, 2].map(() => send(shop, `/${session.id}/intake`, { action: 'skip' })));
  assert.ok(both.some((r) => r.status === 200));
  while (session.intake.stage !== 'review') session = await step(session, { action: 'skip' });
  const raised = await Promise.all([1, 2, 3].map(() => send(shop, `/${session.id}/intake`, { action: 'raise' })));
  assert.ok(raised.some((r) => r.status === 200));
  assert.strictEqual((await tickets()).length, 1);

  const staff = await person({ tenant_id: 1, role: 'staff', sections: ['leads'], email: 's@x.test' });
  session = await toTeam('My template big_sale was rejected', staff);
  assert.deepStrictEqual([session.intake.step, session.intake.picks], ['item', []]);
});
