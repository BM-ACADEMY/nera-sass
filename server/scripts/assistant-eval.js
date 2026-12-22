/**
 * Asks Getnera AI 20 real questions (10 how-to, 10 data; English and Tanglish)
 * and checks that it used the right tool or help topic, gave the right fact and
 * did not answer in another language.
 *
 *   OPENROUTER_ASSISTANT_KEY=... node scripts/assistant-eval.js [model ...]
 *
 * Default models: the default of assistantModel.js, and the current bigger Flash.
 * Without OPENROUTER_ASSISTANT_KEY it uses OPENROUTER_API_KEY. It spends real
 * (very small) OpenRouter credit. The data is a made-up workspace in an
 * in-memory database: no real workspace is read, and MONGODB_URI is not used.
 * --answers prints every answer.
 */
require('dotenv').config({ quiet: true });

const KEY = process.env.OPENROUTER_ASSISTANT_KEY || process.env.OPENROUTER_API_KEY;
const MODELS = ['google/gemini-2.5-flash-lite', 'google/gemini-3.8-flash'];
const AT_ONCE = 4;
const DAY = 86400000;

// Romanized Telugu or Hindi, or any Indian script: the wrong answer to a Tanglish question.
const NOT_TANGLISH = /[\u0900-\u0D7F]|\b(cheyyandi|chesi|cheyandi|undi|unnayi|meeru|mee|lo|ki|karein|karo|hai|hain|aap|kare)\b/i;
const isTanglish = (text) => /\b(epdi|enga|evlo|ethana|irukku|yen|enna|oda|vandhuchu)\b/i.test(text);

// tool: one that must be used (any of them). topic: the page the answer must open. says: a fact in the answer.
const QUESTIONS = [
  { ask: 'How do I send a campaign?', tool: 'get_help', page: '/campaigns', says: /New Campaign/i },
  { ask: 'Template epdi create pannuradhu?', tool: 'get_help', page: '/templates', says: /Create template/i },
  { ask: 'Why was my template rejected and how do I fix it?', tool: 'get_help', page: '/templates', says: /Fix and resubmit/i },
  { ask: 'Staff ah epdi add panradhu?', tool: 'get_help', page: '/team', says: /Add person/i },
  { ask: 'Where can I download my invoice?', tool: 'get_help', page: '/billing', says: /Invoices/i },
  { ask: 'API key enga create pannanum?', tool: 'get_help', page: '/developer/api-keys', says: /Create key/i },
  { ask: 'How do I import leads from Excel?', tool: 'get_help', page: '/leads', says: /Import/i },
  { ask: 'AI reply epdi on pannuradhu?', tool: 'get_help', page: '/brain', says: /Turn on/i },
  { ask: 'Customer ku 24 hours apram reply panna mudiyala, yen?', tool: 'get_help', page: '/inbox', says: /24/ },
  { ask: 'How do I assign a chat to my staff?', tool: 'get_help', page: '/leads', says: /Assign to/i },
  { ask: 'How many new leads this week?', tool: 'get_leads_summary', says: /\b7\b/ },
  { ask: 'Indha vaaram evlo leads vandhuchu?', tool: 'get_leads_summary', says: /\b7\b/ },
  { ask: 'Which templates are approved?', tool: 'get_templates_summary', says: /order_update/ },
  { ask: 'Wallet la evlo balance irukku?', tool: 'get_billing_summary', says: /1,?250/ },
  { ask: 'When does my plan expire?', tool: ['get_plan_status', 'get_billing_summary'], says: /2031|May/ },
  { ask: 'How many API messages are left this month?', tool: 'get_messaging_api_status', says: /9,?600/ },
  { ask: 'Open tickets ethana irukku?', tool: 'get_tickets_summary', says: /\b2\b|two|rendu|irandu/i },
  { ask: 'Who is in my team?', tool: 'get_team', says: /Kavitha/ },
  { ask: 'Priya oda status enna?', tool: ['find_contact', 'find_leads'], says: /hot/i },
  { ask: 'Is my AI Brain on, and when did it last reply?', tool: 'get_ai_brain_status', says: /\bon\b/i },
];

async function seed(models) {
  const now = Date.now();
  await models.Tenants.create({ id: 1, name: 'Demo Clinic', messaging_api: { enabled: true, approved_phone_number_ids: ['100001'], api_plan: 'starter', api_plan_until: new Date(now + 20 * DAY) } });
  await models.Clients.create({ id: 1, tenant_id: 1, name: 'Demo Clinic', wa_business_id: 'W1', phone_number_id: 'P1', whatsapp_status: 'verified' });
  await models.Users.create([
    { id: 1, tenant_id: 1, name: 'Demo Owner', email: 'owner@demo.test', role: 'owner', last_login: new Date(now) },
    { id: 2, tenant_id: 1, name: 'Kavitha', email: 'kavitha@demo.test', role: 'staff', last_login: new Date(now - DAY) },
  ]);
  await models.MetaWhatsappTemplates.create([
    { template_id: 't1', waba_id: 'W1', name: 'order_update', status: 'APPROVED' }, { template_id: 't2', waba_id: 'W1', name: 'festival_offer', status: 'REJECTED' },
  ]);
  await models.Leads.create([
    { tenant_id: 1, name: 'Priya', phone: '910000000001', status: 'hot', source: 'whatsapp', assigned_to: 2 },
    ...Array.from({ length: 6 }, (_, i) => ({ tenant_id: 1, name: `Demo Lead ${i + 1}`, status: 'new', source: 'manual' })),
  ]);
  await models.Subscriptions.create({ tenant_id: 1, plan_name: 'AI WhatsApp', plan_code: 'whatsapp', status: 'active', current_period_end: new Date('2031-05-20T06:00:00Z') });
  await models.WalletLedger.create({ tenant_id: 1, direction: 'credit', amount_paise: 125000, signed_paise: 125000, reason: 'topup', reference_type: 'eval', reference_id: '1' });
  await models.ApiKeys.create({ tenant_id: 1, name: 'Demo', key_hash: 'x' });
  await models.MessagingApiUsage.create({ tenant_id: 1, month: new Date(now + 330 * 60000).toISOString().slice(0, 7), otp: 300, notification: 100, total: 400 });
  await models.Tickets.create(['open', 'in_progress', 'closed'].map((status, i) => ({ tenant_id: 1, ticket_no: `GN-${i + 1}`, subject: `Demo ticket ${i + 1}`, status })));
  await models.BrainProfiles.create({ tenant_id: 1, brand_name: 'Demo Clinic', ai_enabled: true, profile: { business_hours: { days: [1, 2, 3, 4, 5], open: '09:00', close: '18:00' }, timezone: 'Asia/Kolkata' } });
  await models.AiReplyLogs.create({ tenant_id: 1, message_id: 1, status: 'sent' });
}

function check(question, answer, tools) {
  const wrong = [];
  if (![question.tool].flat().some((name) => tools.includes(name))) wrong.push(`tools: ${tools.join(', ') || 'none'}`);
  if (question.page && answer.link?.path !== question.page) wrong.push(`page: ${answer.link?.path || 'none'}`);
  if (!question.says.test(answer.reply)) wrong.push('fact missing');
  const language = isTanglish(question.ask) ? NOT_TANGLISH : /[\u0900-\u0D7F]/;
  if (language.test(answer.reply)) wrong.push('wrong language');
  return wrong;
}

async function main() {
  if (!KEY) throw new Error('Set OPENROUTER_ASSISTANT_KEY (or OPENROUTER_API_KEY)');
  const args = process.argv.slice(2);
  const picked = args.filter((arg) => !arg.startsWith('--'));
  const showAll = args.includes('--answers');
  Object.assign(process.env, { OPENROUTER_ASSISTANT_KEY: KEY, AI_ASSISTANT_ENABLED: 'true', ASSISTANT_DAILY_QUESTIONS: '1000', NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false' });
  const { startTestDb, stopTestDb } = require('../test/setup');
  await startTestDb();
  try {
    const models = require('../models');
    const { runAsSystem, runAsTenant } = require('../services/tenantContext');
    const assistant = require('../services/assistant');
    await runAsSystem(() => seed(models), 'assistant-eval');
    const tenant = await runAsSystem(() => models.Tenants.findOne({ id: 1 }, { _id: 0 }).lean(), 'assistant-eval');

    for (const model of picked.length ? picked : MODELS) {
      process.env.OPENROUTER_ASSISTANT_MODEL = model;
      const rows = [];
      const queue = QUESTIONS.map((question, i) => ({ question, i }));
      // Each question is asked by its own user id, so its usage row can be found again.
      const worker = async () => {
        for (let job = queue.shift(); job; job = queue.shift()) {
          const { question, i } = job;
          const user = { id: Date.now() * 100 + i };
          const who = { panel: 'client', tenant, user, identity: { kind: 'tenant', role: 'owner', sections: [], tenantId: 1 } };
          const answer = await runAsTenant(1, () => assistant.ask({ messages: [{ role: 'user', content: question.ask }], who })).catch((error) => ({ reply: `(${error.message})` }));
          const usage = await runAsSystem(() => models.AssistantUsage.findOne({ user_id: user.id }, { _id: 0 }).lean(), 'assistant-eval');
          rows[i] = { question, answer, usage, wrong: check(question, answer, usage?.tools || []) };
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, worker));

      console.log(`\n${model}`);
      for (const { question, answer, wrong, usage } of rows) {
        console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${question.ask}  [${usage?.tools?.join(', ') || '-'}]${wrong.length ? `  ${wrong.join('; ')}` : ''}`);
        if (showAll || wrong.length) console.log(answer.reply.replace(/^/gm, '       '));
      }
      const passed = (list) => `${list.filter((row) => !row.wrong.length).length}/${list.length}`;
      const costs = rows.map((row) => row.usage?.cost_usd).filter(Number.isFinite);
      const mean = (values) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
      console.log(`Pass: ${passed(rows)} (how-to ${passed(rows.slice(0, 10))}, data ${passed(rows.slice(10))})`);
      console.log(`Cost per question: $${mean(costs).toFixed(6)} (${costs.length} with a known cost), ${Math.round(mean(rows.map((row) => row.usage?.input_tokens || 0)))} tokens in, ${Math.round(mean(rows.map((row) => row.usage?.output_tokens || 0)))} out, ${(mean(rows.map((row) => row.usage?.latency_ms || 0)) / 1000).toFixed(1)} s`);
    }
  } finally {
    await stopTestDb();
  }
}

main().then(() => process.exit(0), (error) => { console.error(error.message); process.exit(1); });
