/**
 * The workspace data tools of Getnera AI: each one reads only the asking
 * workspace, is refused without its permission, writes nothing, and gives no
 * full phone numbers, keys or message texts.
 */
const test = require('node:test');
const assert = require('node:assert');
const { startTestDb, stopTestDb, clearCollections } = require('./setup');

let models, tools, runAsSystem, runAsTenant;
test.before(async () => {
  Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', EMAIL_DELIVERY: 'memory' });
  await startTestDb();
  models = require('../models');
  ({ runAsSystem, runAsTenant } = require('../services/tenantContext'));
  tools = require('../services/assistantTools');
});
test.after(stopTestDb);

const ALL = ['dashboard', 'leads', 'sales_tasks', 'inbox', 'templates', 'campaigns', 'ai_brain', 'followups', 'plugins', 'reports'];
const customer = (tenantId, role, { sections = [], type = 'full', userId = tenantId * 10 } = {}) => ({
  panel: 'client', user: { id: userId }, tenant: { id: tenantId, workspace_type: type }, identity: { kind: 'tenant', role, sections, tenantId },
});
const staffOf = (staffRole) => ({ panel: 'admin', user: { id: 900 }, tenant: null, identity: { kind: 'staff', staffRole } });
const alpha = customer(1, 'owner');
const beta = customer(2, 'owner');
const founder = staffOf('founder');
const ops = staffOf('ops');
const raw = (who, name, args = {}) => (who.panel === 'admin' ? runAsSystem(() => tools.run(name, JSON.stringify(args), who), 'test') : runAsTenant(who.identity.tenantId, () => tools.run(name, JSON.stringify(args), who)));
const run = async (who, name, args) => JSON.parse(await raw(who, name, args));

const NOW = new Date();
const LATER = new Date(NOW.getTime() + 20 * 86400000);
const ago = (minutes) => new Date(NOW.getTime() - minutes * 60000);
const day = (at) => new Date(at.getTime() + 330 * 60000).toISOString().slice(0, 10);
const month = day(NOW).slice(0, 7);

test.beforeEach(async () => {
  await clearCollections();
  tools.clearCache();
  await runAsSystem(async () => {
    await models.Tenants.create([
      { id: 1, name: 'Alpha Clinic', messaging_api: { enabled: true, approved_phone_number_ids: ['111111', '222222'], api_plan: 'starter', api_plan_until: LATER } },
      { id: 2, name: 'Beta Gym', workspace_type: 'api_only', messaging_api: { enabled: true, api_plan: 'growth', api_plan_until: ago(60) } },
      { id: 3, name: 'Gone Gym', status: 'deleted' },
    ]);
    // One of everything for each workspace; Beta's texts all say BETA.
    for (const [t, tag] of [[1, 'alpha'], [2, 'BETA']]) {
      await models.Users.create([
        { id: t * 10, tenant_id: t, name: `${tag} Owner`, email: `${tag.toLowerCase()}-owner@x.test`, role: 'owner', last_login: ago(60) },
        { id: t * 10 + 1, tenant_id: t, name: `${tag} Agent`, email: `${tag.toLowerCase()}-agent@x.test`, role: 'staff', is_active: t === 1 },
        { id: t * 10 + 2, tenant_id: t, name: `${tag} Removed`, email: `${tag.toLowerCase()}-gone@x.test`, role: 'staff', removed_at: NOW },
      ]);
      await models.Tickets.create([
        { tenant_id: t, ticket_no: `${tag}-1`, subject: `${tag} number problem`, description: 'secret text', status: 'open', last_activity_at: ago(1) },
        { tenant_id: t, ticket_no: `${tag}-2`, subject: `${tag} invoice`, status: 'closed', last_activity_at: ago(9) },
      ]);
      await models.BrainProfiles.create({ tenant_id: t, brand_name: `${tag} brand`, ai_enabled: t === 1, profile: { business_hours: { days: [1, 2], open: '09:00', close: '18:00' }, timezone: 'Asia/Kolkata' } });
      await models.AiReplyLogs.create([{ tenant_id: t, message_id: 1, status: 'sent', prompt: 'secret prompt' }, { tenant_id: t, message_id: 2, status: 'failed' }]);
      await models.FollowupRules.create([{ tenant_id: t, stage: `${tag} hot`, touch_number: 1 }, { tenant_id: t, stage: `${tag} cold`, active: false }]);
      await models.Subscriptions.create({ tenant_id: t, plan_name: `${tag} plan`, plan_code: 'whatsapp', status: 'active', current_period_start: ago(60), current_period_end: LATER });
      await models.WalletLedger.create({ tenant_id: t, direction: 'credit', amount_paise: t * 50000, signed_paise: t * 50000, reason: 'topup', reference_type: 'test', reference_id: `${t}` });
      await models.BillingOrders.create([
        { id: t * 100, tenant_id: t, purpose: 'api_plan', plan_code: 'starter', amount_paise: t * 35282, gst_paise: t * 5382, status: 'fulfilled', razorpay_order_id: `order_${tag}`, razorpay_payment_id: `pay_${tag}`, created_at: ago(5) },
        { id: t * 100 + 1, tenant_id: t, purpose: 'subscription', plan_code: 'desk', amount_paise: 94282, status: 'created', razorpay_order_id: `order2_${tag}`, created_at: ago(4) },
      ]);
      await models.Invoices.create({ tenant_id: t, billing_order_id: t * 100, invoice_number: `INV-${tag}` });
      await models.ApiKeys.create([{ tenant_id: t, name: `${tag} key`, key_prefix: 'gn_live_abc', key_hash: `hash-${tag}` }, { tenant_id: t, name: 'old', key_hash: `old-${tag}`, revoked_at: NOW }]);
      await models.MessagingApiUsage.create({ tenant_id: t, month, otp: 30 * t, notification: 10 * t, total: 40 * t });
      await models.Leads.create([
        { id: t * 10, tenant_id: t, name: `${tag} Priya`, phone: `9198000${t}4321`, status: 'hot', source: 'whatsapp', assigned_to: t * 10 + 1 },
        { id: t * 10 + 1, tenant_id: t, name: `9198000${t}8765`, phone: `9198000${t}8765`, status: 'new' },
      ]);
      await models.Conversations.create([
        { tenant_id: t, lead_id: t * 10, phone: `9198000${t}4321`, last_message: 'secret words', last_message_at: ago(2), unread_count: 3 },
        { tenant_id: t, lead_id: t * 10 + 1, phone: `9198000${t}8765`, last_message: 'secret words', last_message_at: ago(1) },
      ]);
    }
  }, 'test');
});

const NEW_TOOLS = ['get_tickets_summary', 'get_automations_summary', 'get_ai_brain_status', 'get_team', 'get_billing_summary', 'get_messaging_api_status', 'get_recent_conversations', 'find_contact'];
const argsOf = (name) => (name === 'find_contact' ? { query: 'Priya' } : {});

test('each tool answers with the asking workspace\'s own data', async () => {
  assert.deepStrictEqual(await run(alpha, 'get_tickets_summary'), {
    open: 1, resolved: 0, closed: 1,
    latest: [{ ticket: 'alpha-1', subject: 'alpha number problem', status: 'open', last_activity: day(ago(1)) }, { ticket: 'alpha-2', subject: 'alpha invoice', status: 'closed', last_activity: day(ago(9)) }],
  });
  assert.deepStrictEqual(await run(alpha, 'get_automations_summary'), {
    on: ['AI replies'], off: ['Google Calendar booking', 'Google Meet links'], follow_up_rules: { on: 1, off: 1, names: ['alpha hot, follow-up 1'] },
  });
  const brain = await run(alpha, 'get_ai_brain_status');
  assert.deepStrictEqual(brain.brands, [{ name: 'alpha brand', ai_replies: 'on', business_hours: 'Mon, Tue 09:00-18:00', timezone: 'Asia/Kolkata' }]);
  assert.deepStrictEqual([brain.ai_replies_last_7_days, /IST$/.test(brain.last_ai_reply)], [1, true]);
  const team = await run(alpha, 'get_team');
  assert.deepStrictEqual([team.members, team.people.map((p) => [p.name, p.role])], [2, [['alpha Owner', 'owner'], ['alpha Agent', 'staff']]]);
  assert.strictEqual(team.people[1].last_sign_in, 'never');
  assert.deepStrictEqual(await run(alpha, 'get_billing_summary'), {
    plan: 'alpha plan', active: true, renew_by: day(LATER), wallet_balance: '₹500',
    last_payments: [
      { date: day(ago(4)), for: 'plan desk', amount: '₹942.82', status: 'unpaid' },
      { date: day(ago(5)), for: 'Messaging API plan starter', amount: '₹352.82', status: 'paid', invoice: 'INV-alpha' },
    ],
  });
  const api = await run(alpha, 'get_messaging_api_status');
  assert.deepStrictEqual(
    [api.enabled, api.api_plan, api.api_plan_until, api.messages_sent, api.plan_limit, api.messages_left, api.approved_numbers, api.active_api_keys],
    [true, 'Starter', day(LATER), 40, 10000, 9960, 2, 1],
  );
  const ended = await run(beta, 'get_messaging_api_status');
  assert.deepStrictEqual([ended.api_plan, ended.api_plan_ended_on, ended.plan_limit], ['none', day(ago(60)), undefined]);
  const chats = await run(alpha, 'get_recent_conversations');
  assert.strictEqual(chats.chats_with_unread, 1);
  assert.deepStrictEqual(chats.latest.map((c) => [c.contact, c.unread, c.assigned_to]), [['91••••••8765', 0, 'nobody'], ['alpha Priya', 3, 'alpha Agent']]);
  assert.strictEqual((await run(alpha, 'get_recent_conversations', { count: '1' })).latest.length, 1);
  assert.match((await run(alpha, 'get_recent_conversations', { count: 'all' })).error, /1 to 10/);
  for (const query of ['priya', '4321']) {
    const found = await run(alpha, 'find_contact', { query });
    assert.deepStrictEqual([found.count, found.contacts[0].name, found.contacts[0].phone, found.contacts[0].assigned_to], [1, 'alpha Priya', '91••••••4321', 'alpha Agent']);
  }
  assert.strictEqual((await run(alpha, 'find_contact', { query: '.*' })).count, 0, 'text, not a pattern');
  assert.match((await run(alpha, 'find_contact', {})).error, /last 4 digits/);
});

test('no other workspace, no full phone number, no key, no message text', async () => {
  for (const name of NEW_TOOLS) {
    const text = await raw(alpha, name, argsOf(name));
    assert.doesNotMatch(text, /BETA/i, name);
    assert.doesNotMatch(text, /\d{9,}|secret|hash-|gn_live|order_|pay_/, name);
    assert.match(await raw(alpha, name, { ...argsOf(name), workspace: 'Beta Gym' }), /unknown argument/, name);
    // Another workspace's context with this person's identity is refused.
    assert.match(await runAsTenant(2, () => tools.run(name, JSON.stringify(argsOf(name)), alpha)), /not allowed/, name);
  }
  assert.strictEqual((await run(alpha, 'find_contact', { query: 'BETA' })).count, 0);
});

test('refused without the permission or section', async () => {
  const offered = (who) => tools.definitions(who).map((t) => t.function.name);
  const agent = customer(1, 'staff', { sections: ['leads'], userId: 11 });
  const allowedFor = {
    agent: ['get_tickets_summary', 'find_contact'],
    admin: NEW_TOOLS.filter((name) => name !== 'get_messaging_api_status'),
    apiOwner: ['get_tickets_summary', 'get_team', 'get_billing_summary', 'get_messaging_api_status'],
  };
  const people = { agent, admin: customer(1, 'admin', { sections: ALL }), apiOwner: customer(2, 'owner', { type: 'api_only' }) };
  for (const [key, who] of Object.entries(people)) {
    assert.deepStrictEqual(offered(who).filter((name) => NEW_TOOLS.includes(name)).sort(), [...allowedFor[key]].sort(), key);
    for (const name of NEW_TOOLS) {
      const answer = await run(who, name, argsOf(name));
      assert.strictEqual(answer.error === 'unknown tool', !allowedFor[key].includes(name), `${key} ${name}`);
    }
    for (const name of ['get_payments_summary', 'find_workspace', 'get_platform_summary']) assert.deepStrictEqual(await run(who, name), { error: 'unknown tool' });
  }
});

test('emails only for the Owner, also right after the Owner asked; staff see their own contacts', async () => {
  assert.match(await raw(alpha, 'get_team'), /alpha-agent@x\.test/);
  assert.doesNotMatch(await raw(customer(1, 'admin', { sections: ALL, userId: 12 }), 'get_team'), /@/);
  const agent = (userId) => customer(1, 'staff', { sections: ['leads'], userId });
  assert.strictEqual((await run(agent(11), 'find_contact', { query: 'priya' })).count, 1);
  assert.strictEqual((await run(agent(12), 'find_contact', { query: 'priya' })).count, 0);
});

test('AI switched off for the workspace shows as off', async () => {
  await runAsSystem(() => models.Tenants.updateOne({ id: 1 }, { $set: { ai_enabled: false } }), 'test');
  assert.strictEqual((await run(alpha, 'get_ai_brain_status')).brands[0].ai_replies, 'off');
  assert.ok((await run(alpha, 'get_automations_summary')).off.includes('AI replies'));
});

test('get_help: only pages the person can open', async () => {
  const help = await run(alpha, 'get_help', { question: 'How do I send a campaign?' });
  assert.deepStrictEqual([help.topics[0].title, help.topics[0].page, help.topics[0].path], ['Send a campaign', '[Campaigns](/campaigns)', '/campaigns']);
  // The same question from others in the same workspace is not answered from the Owner's cache.
  assert.match((await run(customer(1, 'staff', { sections: ['leads'], userId: 11 }), 'get_help', { question: 'How do I send a campaign?' })).result, /not open to this person/);
  assert.match((await run(customer(2, 'owner', { type: 'api_only' }), 'get_help', { question: 'How do I send a campaign?' })).result, /no help topic/);
  assert.deepStrictEqual(await run(alpha, 'get_help', { question: 'weather' }), { result: 'no help topic' });
  assert.match((await run(alpha, 'get_help')).error, /question is needed/);
  assert.strictEqual((await run(founder, 'get_help', { question: 'grant a plan' })).topics[0].path, '/dashboard/workspaces');
});

test('admin panel: one workspace by name, payments and workspaces; ops without the founder-only tool', async () => {
  for (const name of NEW_TOOLS.filter((n) => n !== 'get_tickets_summary')) assert.match((await run(founder, name, argsOf(name))).error, /which workspace/, name);
  assert.strictEqual((await run(founder, 'get_tickets_summary')).open, 2);
  const beta1 = await run(founder, 'get_billing_summary', { workspace: 'Beta Gym' });
  assert.deepStrictEqual([beta1.workspace, beta1.wallet_balance], ['Beta Gym', '₹1,000']);
  assert.deepStrictEqual(await run(founder, 'get_payments_summary', { range: '7d' }), {
    range: '7d', paid_payments: 2, paid_total: '₹1,058.46', gst_part: '₹161.46', by_purpose: { 'Messaging API plan': { payments: 2, paid: '₹1,058.46' } },
  });
  const found = await run(ops, 'find_workspace', { name: 'gym' });
  assert.deepStrictEqual([found.count, found.workspaces[0].id, found.workspaces[0].type, found.workspaces[0].plan], [1, 2, 'API only', `BETA plan, until ${day(LATER)}`]);
  assert.deepStrictEqual(await run(ops, 'get_messaging_api_status', { workspace: 'Beta Gym' }), { error: 'unknown tool' });
});

test('no tool writes anything', async () => {
  const count = async () => Promise.all(Object.values(models).filter((m) => typeof m?.countDocuments === 'function').map((m) => m.countDocuments({})));
  const before = await runAsSystem(count, 'test');
  for (const name of Object.keys(tools.TOOLS)) {
    const args = { get_help: { question: 'campaign' }, find_leads: { name: 'priya' }, find_contact: { query: 'priya' }, find_workspace: { name: 'gym' } }[name] || {};
    await raw(alpha, name, args);
    await raw(founder, name, { ...args, ...(tools.TOOLS[name].admin || name === 'get_help' ? {} : { workspace: '1' }) });
  }
  assert.deepStrictEqual(await runAsSystem(count, 'test'), before);
});
