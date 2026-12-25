/**
 * Sections by plan (services/planAccess.js): every section against every kind
 * of plan, for Owner, Admin, Staff and service calls; the three modes; what the
 * panel is told; upgrades, expiry, extra sections, plan edits; migration 047,
 * the Desk command and the report script. Real server.js app, in-memory MongoDB.
 */
const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken, TEST_INTERNAL_KEY } = require('./setup');

const DAY = 24 * 3600 * 1000;
const DESK = ['leads', 'sales_tasks', 'inbox', 'followups'];
const WHATSAPP = [...DESK, 'templates', 'campaigns', 'ai_brain'];
const ALL = [...WHATSAPP, 'reports', 'plugins'];
const PASSWORD = 'Founder-pass-1';
const HASH = bcrypt.hashSync(PASSWORD, 4);

// One route per section, as people and (where n8n may call it) as the service.
const PROBES = {
  leads: [['get', '/api/leads/source-summary'], ['get', '/api/leads']],
  sales_tasks: [['get', '/api/sales-tasks', true], ['get', '/api/sales-tasks/unread-count', true]],
  inbox: [['get', '/api/inbox']],
  followups: [['get', '/api/followups/due', true]],
  templates: [['post', '/api/wa-templates/check-pending'], ['post', '/api/templates/bulk-scope']],
  campaigns: [['get', '/api/campaigns'], ['get', '/api/campaigns/tags'], ['get', '/api/campaigns/active', true, 'service']],
  ai_brain: [['get', '/api/brain'], ['get', '/api/shop/products'], ['post', '/api/ai/response', true, 'service']],
  reports: [['get', '/api/reports/leads']],
  plugins: [['get', '/api/calendar/meetings'], ['get', '/api/calendar/status', true], ['post', '/api/leads/book-call', true, 'service']],
};

test('Sections by plan', async (t) => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.EMAIL_DELIVERY = 'memory';
  process.env.MFA_ENFORCED = 'false';
  delete process.env.BILLING_REQUIRE_PLAN;
  await startTestDb();
  t.after(async () => { delete process.env.PLAN_ACCESS_MODE; await stopTestDb(); });
  const { app } = require('../server');
  const models = require('../models');
  const { Users, Tenants, Plans, Subscriptions, BillingOrders, Leads, PlanAccessReports, AuditEvents, Clients, MetaWhatsappPhoneNumbers, WalletLedger } = models;
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const planAccess = require('../services/planAccess');
  const billing = require('../services/billing');
  const realtime = require('../services/realtime');
  const sys = (fn) => runAsSystem(fn, 'test');
  const bearer = (user) => ({ Authorization: `Bearer ${makeToken(user)}` });
  const service = (tenantId = 1) => ({ 'x-internal-key': TEST_INTERNAL_KEY, 'x-tenant-id': String(tenantId) });
  const at = (days) => new Date(Date.now() + days * DAY);
  const mode = (value) => { process.env.PLAN_ACCESS_MODE = value; };
  let seq = 0;

  t.beforeEach(async () => {
    await clearCollections();
    await billing.plans.ensureDefaultPlans();
    mode('on');
  });

  const person = async (tenantId, role, extra = {}) => (await sys(() => Users.create({
    tenant_id: tenantId, role, email: `p${++seq}@acme.test`, name: `${role} ${seq}`, password_hash: HASH, is_active: true, token_version: 0, ...extra,
  }))).toObject();
  const founder = () => person(null, 'admin', { is_platform_staff: true, staff_role: 'founder' });
  async function workspace(plan, { id = 1, sub = {}, type = 'full' } = {}) {
    const owner = await person(id, 'owner');
    await sys(() => Tenants.create({ id, name: `Shop ${id}`, status: 'active', owner_user_id: owner.id, workspace_type: type }));
    await runAsTenant(id, () => Clients.create({ name: `Brand ${id}` }));
    if (plan) {
      const row = await billing.plans.planByCode(plan);
      await runAsTenant(id, () => billing.subscriptions.activate({ plan: row }));
      if (Object.keys(sub).length) await runAsTenant(id, () => Subscriptions.updateOne({}, { $set: sub }));
    }
    return { id, owner, admin: await person(id, 'admin'), staff: await person(id, 'staff', { sections: ['leads', 'campaigns'] }) };
  }
  const call = ([method, path], headers) => request(app)[method](path).set(headers);
  const lockedCode = (res) => (res.status === 403 ? res.body.code : null);

  const CASES = {
    'no plan': [() => workspace(null), []],
    trial: [async () => { const ws = await workspace(null); await runAsTenant(1, async () => billing.subscriptions.startTrial({ plan: await billing.plans.planByCode('complete'), now: new Date(), source: 'staff:1:trial' })); return ws; }, ALL],
    desk: [() => workspace('desk'), DESK],
    whatsapp: [() => workspace('whatsapp'), WHATSAPP],
    complete: [() => workspace('complete'), ALL],
    expired: [() => workspace('complete', { sub: { status: 'expired', current_period_end: at(-1) } }), []],
    'expired, not marked by the daily job yet': [() => workspace('complete', { sub: { current_period_end: new Date(Date.now() - 1000) } }), []],
    'cancelled but still paid': [() => workspace('whatsapp', { sub: { status: 'cancelled', cancelled_at: new Date() } }), WHATSAPP],
    'cancelled and over': [() => workspace('whatsapp', { sub: { status: 'cancelled', cancelled_at: at(-5), current_period_end: at(-1) } }), []],
    'plan without sections': [async () => {
      await sys(() => Plans.create({ code: 'custom', name: 'Custom', price_inr: 100, ai_replies_month: 10, is_active: false }));
      return workspace('custom');
    }, ALL],
  };
  for (const [name, [make, open]] of Object.entries(CASES)) {
    await t.test(`M. ${name}: Owner, Admin, Staff and service calls`, async () => {
      const ws = await make();
      for (const [section, probes] of Object.entries(PROBES)) {
        for (const probe of probes) {
          const people = probe[3] === 'service' ? {} : { owner: bearer(ws.owner), admin: bearer(ws.admin), staff: bearer(ws.staff) };
          for (const [who, headers] of Object.entries({ ...people, ...(probe[2] ? { service: service() } : {}) })) {
            const res = await call(probe, headers);
            const label = `${who} ${probe[0]} ${probe[1]} -> ${res.status} ${JSON.stringify(res.body).slice(0, 160)}`;
            assert.notStrictEqual(res.status, 401, label);
            const ticked = who !== 'staff' || ['leads', 'campaigns'].includes(section) || (section === 'leads');
            if (!ticked) {
              assert.strictEqual(res.status, 403, `a plan never gives Staff a section: ${label}`);
              assert.notStrictEqual(res.body.code, 'PLAN_LOCKED', label);
            } else if (open.includes(section)) {
              assert.notStrictEqual(res.status, 403, label);
              assert.notStrictEqual(res.body.code, 'PLAN_CHECK_FAILED', label);
            } else {
              assert.strictEqual(res.status, 403, label);
              assert.strictEqual(res.body.code, 'PLAN_LOCKED', label);
              assert.ok(res.body.section && res.body.plan?.code, `names the section and the plan: ${label}`);
            }
          }
        }
      }
      const panel = (await request(app).get('/api/tenant').set(bearer(ws.owner))).body.plan_access;
      assert.deepStrictEqual([...panel.open].sort(), ['dashboard', ...open].sort());
      assert.deepStrictEqual(panel.locked.map((row) => row.section).sort(), ALL.filter((s) => !open.includes(s)).sort());
      for (const path of ['/api/billing/summary', '/api/team/users', '/api/whatsapp/overview', '/api/support/tickets', '/api/tenant', '/api/nav/counts', '/api/activity', '/api/billing/plans']) {
        assert.strictEqual((await request(app).get(path).set(bearer(ws.owner))).status, 200, `${path} is always open`);
      }
    });
  }

  await t.test('M. api_only: the workspace type keeps deciding, plans change nothing', async () => {
    const ws = await workspace(null, { type: 'api_only' });
    const answers = async () => Promise.all(Object.values(PROBES).flat().filter((p) => p[3] !== 'service').map(async (p) => { const res = await call(p, bearer(ws.owner)); return `${p[1]} ${res.status} ${res.body.code || ''}`; }));
    const on = await answers();
    mode('off');
    assert.deepStrictEqual(on, await answers());
    assert.ok(!on.some((line) => /PLAN_LOCKED/.test(line)));
    assert.strictEqual((await request(app).get('/api/tenant').set(bearer(ws.owner))).body.plan_access.enforced, false);
  });

  await t.test('P1. The cheapest plan on sale that opens the section, from the database', async () => {
    const ws = await workspace(null);
    const panel = async () => Object.fromEntries((await request(app).get('/api/tenant').set(bearer(ws.owner))).body.plan_access.locked.map((row) => [row.section, row.plan?.code ?? null]));
    assert.deepStrictEqual(await panel(), { leads: 'desk', sales_tasks: 'desk', inbox: 'desk', followups: 'desk', templates: 'whatsapp', campaigns: 'whatsapp', ai_brain: 'whatsapp', reports: 'complete', plugins: 'complete' });
    await sys(() => Plans.updateOne({ code: 'complete' }, { $set: { price_inr: 500 } }));
    assert.strictEqual((await panel()).leads, 'complete');
    await sys(() => Plans.updateMany({}, { $set: { is_active: false } }));
    assert.strictEqual((await panel()).leads, null);
    const res = await request(app).get('/api/leads').set(bearer(ws.owner));
    assert.strictEqual(res.body.plan, null);
    assert.match(res.body.error, /not included in your plan/);
  });

  await t.test('P2. off and report refuse nothing; report writes down what would be refused, without personal data', async () => {
    const ws = await workspace(null);
    for (const value of ['off', 'report', 'nonsense']) {
      mode(value);
      for (const probe of Object.values(PROBES).flat().filter((p) => p[3] !== 'service')) {
        const res = await call(probe, bearer(ws.owner));
        assert.ok(!['PLAN_LOCKED', 'PLAN_CHECK_FAILED'].includes(res.body.code), `${value} ${probe[1]}`);
      }
      const panel = (await request(app).get('/api/tenant').set(bearer(ws.owner))).body.plan_access;
      assert.strictEqual(panel.enforced, false);
      assert.deepStrictEqual(panel.locked, []);
      if (value === 'off') assert.strictEqual(await sys(() => PlanAccessReports.countDocuments({})), 0);
    }
    mode('report');
    await request(app).get('/api/leads/99887766?search=9876543210').set(bearer(ws.owner));
    await new Promise((r) => { setTimeout(r, 200); });
    const rows = await sys(() => PlanAccessReports.find({}, { _id: 0 }).lean());
    assert.ok(rows.length >= 8);
    assert.ok(rows.every((row) => row.tenant_id === 1));
    assert.ok(rows.some((row) => row.what === 'GET /api/leads/:id'));
    assert.ok(!/99887766|9876543210|acme|Owner/i.test(JSON.stringify(rows)));
  });

  await t.test('P3. A plan that cannot be read: 503 and "try again", never open and never "buy a plan"', async () => {
    const ws = await workspace('complete');
    const real = billing.subscriptions.active;
    billing.subscriptions.active = async () => { throw new Error('database down'); };
    try {
      const res = await request(app).get('/api/campaigns').set(bearer(ws.owner));
      assert.strictEqual(res.status, 503);
      assert.strictEqual(res.body.code, 'PLAN_CHECK_FAILED');
      assert.strictEqual(res.headers['retry-after'], '5');
      assert.ok(!/upgrade|buy|included/i.test(res.body.error));
      mode('off');
      assert.strictEqual((await request(app).get('/api/campaigns').set(bearer(ws.owner))).status, 200, 'off never reads the plan');
    } finally { billing.subscriptions.active = real; }
  });

  await t.test('P4. The plan is read once per request', async () => {
    const ws = await workspace('complete');
    const real = billing.subscriptions.active;
    let reads = 0;
    billing.subscriptions.active = async (...args) => { reads += 1; return real(...args); };
    try {
      await request(app).get('/api/campaigns/audience/sample').set(bearer(ws.owner)); // section and permission check
      assert.strictEqual(reads, 1);
    } finally { billing.subscriptions.active = real; }
  });

  await t.test('P5. Upgrade opens at once, expiry between two requests locks at once, the ticked sections come back', async () => {
    const ws = await workspace('desk');
    const get = (user) => request(app).get('/api/campaigns').set(bearer(user));
    assert.strictEqual(lockedCode(await get(ws.staff)), 'PLAN_LOCKED');
    await runAsTenant(1, async () => billing.subscriptions.activate({ plan: await billing.plans.planByCode('whatsapp') }));
    assert.strictEqual((await get(ws.staff)).status, 200);
    await runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { current_period_end: new Date(Date.now() - 1) } }));
    assert.strictEqual(lockedCode(await get(ws.staff)), 'PLAN_LOCKED');
    assert.deepStrictEqual((await sys(() => Users.findOne({ id: ws.staff.id }).lean())).sections, ['leads', 'campaigns']);
  });

  await t.test('P6. One workspace never sees the access of another', async () => {
    const one = await workspace(null, { id: 1 });
    const two = await workspace('complete', { id: 2 });
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => request(app).get('/api/campaigns').set(bearer(i % 2 ? two.owner : one.owner))));
    results.forEach((res, i) => assert.strictEqual(res.status, i % 2 ? 200 : 403));
  });

  await t.test('P7. Shared routes: open with one of their sections, without data of a locked one', async () => {
    const ws = await workspace('desk');
    assert.strictEqual((await request(app).get('/api/reports/summary').set(bearer(ws.owner))).status, 200, 'Desk has leads: the dashboard cards load');
    assert.strictEqual(lockedCode(await request(app).get('/api/templates').set(bearer(ws.owner))), 'PLAN_LOCKED', 'no template list for chats');
    assert.strictEqual(lockedCode(await request(app).post('/api/communication/send-template').set(bearer(ws.owner)).send({ lead_id: 1, template_name: 'x' })), 'PLAN_LOCKED');
    await runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { current_period_end: at(-1) } }));
    for (const path of ['/api/reports/summary', '/api/payments', '/api/labels', '/api/leads/1', '/api/whatsapp/send-queue']) {
      assert.strictEqual(lockedCode(await request(app).get(path).set(bearer(ws.owner))), 'PLAN_LOCKED', path);
    }
    const nav = await request(app).get('/api/nav/counts').set(bearer(ws.owner));
    assert.deepStrictEqual(nav.body, { counts: {}, dots: {} });
  });

  await t.test('P8. Customer data: leads from n8n are saved without a plan, export and erasure stay open with today\'s role checks', async () => {
    const ws = await workspace(null);
    const saved = await request(app).post('/api/leads/createOrUpdate').set(service()).send({ name: 'Asha', phone: '919876543210' });
    assert.ok(saved.status < 300, JSON.stringify(saved.body));
    const lead = await runAsTenant(1, () => Leads.findOne({}).lean());
    assert.ok(lead);
    assert.strictEqual((await request(app).get(`/api/contacts/${lead.id}/export.csv`).set(bearer(ws.owner))).status, 200);
    assert.strictEqual((await request(app).get('/api/data-export/workspace.csv').set(bearer(ws.owner))).status, 200);
    assert.strictEqual((await request(app).get(`/api/contacts/${lead.id}/export.csv`).set(bearer(ws.staff))).status, 403);
    const erase = await request(app).post(`/api/contacts/${lead.id}/erase`).set(bearer(ws.owner)).send({});
    assert.notStrictEqual(erase.body.code, 'PLAN_LOCKED');
  });

  await t.test('P8b. The Owner finds a contact by phone without a plan; others and other workspaces do not', async () => {
    const ws = await workspace(null);
    const other = await workspace(null, { id: 2 });
    const lead = await runAsTenant(1, () => Leads.create({ name: 'Asha', phone: '919876543210' }));
    const find = (user, phone) => request(app).get(`/api/contacts/find?phone=${encodeURIComponent(phone)}`).set(bearer(user));
    for (const phone of ['98765 43210', '+91 98765-43210']) {
      const res = await find(ws.owner, phone);
      assert.strictEqual(res.status, 200);
      assert.deepStrictEqual(res.body.contacts, [{ id: lead.id, name: 'Asha', phone: '919876543210' }]);
    }
    assert.deepStrictEqual((await find(ws.owner, '43210')).body.contacts, [], 'too short to search');
    assert.deepStrictEqual((await find(other.owner, '9876543210')).body.contacts, []);
    assert.strictEqual((await find(ws.staff, '9876543210')).status, 403);
    const tenant = async (user) => (await request(app).get('/api/tenant').set(bearer(user))).body.permissions.export_workspace;
    assert.strictEqual(await tenant(ws.owner), true);
    assert.strictEqual(await tenant(ws.staff), false);
  });

  await t.test('P9. Extra section: founder only, with a reason, audited, opens until its date and closes nothing', async () => {
    const ws = await workspace('desk');
    const boss = await founder();
    const ops = await person(null, 'admin', { is_platform_staff: true, staff_role: 'ops' });
    const open = (user, body) => request(app).post('/api/admin/tenants/1/plan-access/extra').set(bearer(user)).send(body);
    const good = { section: 'campaigns', until: at(3).toISOString(), reason: 'Festival test' };
    const events = [];
    realtime.setWorkspaceSender((event, payload) => events.push([event, payload.reason]));
    assert.strictEqual((await open(ops, good)).status, 403);
    assert.strictEqual((await open(ws.owner, good)).status, 403);
    for (const bad of [{ ...good, section: 'billing' }, { ...good, section: 'dashboard' }, { ...good, until: at(-1).toISOString() }, { ...good, until: 'soon' }, { ...good, until: at(500).toISOString() }, { ...good, reason: '' }]) {
      assert.strictEqual((await open(boss, bad)).status, 400, JSON.stringify(bad));
    }
    const done = await open(boss, good);
    assert.strictEqual(done.status, 201, JSON.stringify(done.body));
    const row = done.body.access.sections.find((s) => s.section === 'campaigns');
    assert.deepStrictEqual([row.open, row.why], [true, 'Opened by staff']);
    assert.match(done.body.history[0].text, /Staff opened .*Campaigns/);
    assert.deepStrictEqual(events, [['workspace:changed', 'section_opened']]);
    assert.strictEqual((await sys(() => AuditEvents.findOne({ event: 'PLAN_SECTION_OPENED' }).lean())).meta.note, 'Festival test');
    assert.strictEqual((await request(app).get('/api/campaigns').set(bearer(ws.owner))).status, 200);
    assert.strictEqual((await request(app).get('/api/leads').set(bearer(ws.owner))).status, 200, 'Desk stays open');
    await sys(() => Tenants.updateOne({ id: 1 }, { $set: { 'extra_sections.0.until': new Date(Date.now() - 1) } }));
    assert.strictEqual(lockedCode(await request(app).get('/api/campaigns').set(bearer(ws.owner))), 'PLAN_LOCKED');
    realtime.setWorkspaceSender(null);
  });

  await t.test('P10. Staff remove a section: a paid period keeps it, the next one does not; an added section opens at once', async () => {
    const ws = await workspace('whatsapp');
    const boss = await founder();
    const plan = async () => (await request(app).get('/api/admin/billing/plans').set(bearer(boss))).body.plans.find((p) => p.code === 'whatsapp');
    const edit = async (sections) => { const row = await plan(); return request(app).patch(`/api/admin/billing/plans/${row.id}`).set(bearer(boss)).send({ changes: { sections }, updated_at: row.updated_at, password: PASSWORD }); };
    assert.strictEqual((await edit([])).status, 400);
    assert.strictEqual((await edit(['leads', 'nope'])).status, 400);
    const events = [];
    realtime.setWorkspaceSender((event, payload) => events.push(payload.reason));
    assert.strictEqual((await edit([...DESK, 'templates', 'reports'])).status, 200);
    assert.deepStrictEqual(events, ['plan_changed']);
    realtime.setWorkspaceSender(null);
    const open = async () => (await request(app).get('/api/tenant').set(bearer(ws.owner))).body.plan_access.open;
    let now = await open();
    assert.ok(now.includes('campaigns') && now.includes('ai_brain'), 'bought with the period');
    assert.ok(now.includes('reports'), 'added at once');
    await runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { current_period_end: at(-1), 'periods.0.until': at(-1) } }));
    await runAsTenant(1, async () => billing.subscriptions.activate({ plan: await billing.plans.planByCode('whatsapp') }));
    now = await open();
    assert.ok(!now.includes('campaigns') && now.includes('reports'));
    const history = (await request(app).get('/api/admin/billing/plan-history?kind=full').set(bearer(boss))).body.history;
    assert.strictEqual(history[0].changes[0].field, 'sections');
  });

  await t.test('P11. First sections on a plan that had none: running customers keep everything they had', async () => {
    await sys(() => Plans.updateOne({ code: 'desk' }, { $unset: { sections: '' } }));
    const ws = await workspace('desk');
    const row = await billing.plans.planByCode('desk');
    assert.strictEqual(row.sections, null);
    const stamp = (await sys(() => Plans.findOne({ code: 'desk' }).lean())).updated_at;
    await billing.plans.updatePlan(row.id, { sections: DESK }, { expected: stamp });
    assert.deepStrictEqual([...(await request(app).get('/api/tenant').set(bearer(ws.owner))).body.plan_access.open].sort(), ['dashboard', ...ALL].sort());
  });

  await t.test('P12. Cancel: works until the end, then everything locks; paying again keeps the days already paid', async () => {
    const ws = await workspace('whatsapp');
    const before = await runAsTenant(1, () => billing.subscriptions.current());
    const res = await request(app).post('/api/billing/subscription/cancel').set(bearer(ws.owner)).send({});
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.subscription.cancelled, true);
    assert.strictEqual(res.body.subscription.status, 'active');
    const summary = (await request(app).get('/api/billing/summary').set(bearer(ws.owner))).body;
    assert.strictEqual(summary.ai.allowance, 1000, 'AI allowance stays');
    assert.strictEqual(summary.seats.limit, 2, 'seats stay');
    assert.strictEqual((await request(app).post('/api/billing/subscription/cancel').set(bearer(ws.owner)).send({})).status, 200, 'twice is harmless');
    await runAsTenant(1, async () => billing.subscriptions.activate({ plan: await billing.plans.planByCode('whatsapp') }));
    const again = await runAsTenant(1, () => billing.subscriptions.current());
    assert.strictEqual(again.status, 'active');
    assert.ok(new Date(again.current_period_end) - new Date(before.current_period_end) > 27 * DAY, 'the new month starts after the paid one');
    // The daily job ends a cancelled plan too.
    await runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { status: 'cancelled', cancelled_at: new Date(), current_period_end: at(-1) } }));
    await billing.orders.expireLapsed();
    assert.strictEqual((await runAsTenant(1, () => billing.subscriptions.current())).status, 'expired');
    assert.strictEqual((await request(app).post('/api/billing/subscription/cancel').set(bearer(ws.owner)).send({})).status, 404);
  });

  await t.test('P13. A grant, trial and extension tell the open tabs; the renewal reminder lists what locks', async () => {
    const ws = await workspace(null);
    const boss = await founder();
    const events = [];
    realtime.setWorkspaceSender((event, payload) => events.push(payload.reason));
    const post = (path, body) => request(app).post(`/api/admin/tenants/1/billing/${path}`).set(bearer(boss)).send({ note: 'For the test', ...body });
    assert.strictEqual((await post('trial', {})).status, 200);
    assert.strictEqual((await post('grant', { plan_code: 'desk' })).status, 200);
    assert.strictEqual((await post('extend', { days: 2 })).status, 200);
    assert.deepStrictEqual(events, ['trial_started', 'plan_granted', 'plan_extended']);
    realtime.setWorkspaceSender(null);
    await runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { current_period_end: at(2) } }));
    const [item] = (await request(app).get('/api/billing/renewals').set(bearer(ws.owner))).body.items;
    assert.ok(DESK.every((section) => item.locks.some((row) => row.section === section)));
    const card = (await request(app).get('/api/admin/tenants/1/plan-access').set(bearer(boss))).body;
    assert.strictEqual(card.access.mode, 'on');
    assert.ok(card.history.length >= 3);
  });

  await t.test('P14. AI allowance 0: no reply and no wallet charge, in every mode', async () => {
    await workspace('whatsapp');
    await sys(() => Plans.updateOne({ code: 'whatsapp' }, { $set: { ai_replies_month: 0 } }));
    await runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { 'periods.0.terms.ai_replies_month': 0 } }));
    await runAsTenant(1, () => billing.wallet.credit({ amountPaise: 100000, reason: 'topup', referenceType: 'test', referenceId: 't1' }));
    for (const value of ['off', 'report', 'on']) {
      mode(value);
      const tenant = await sys(() => Tenants.findOne({ id: 1 }).lean());
      const gate = await runAsTenant(1, () => billing.aiAllowance.check(tenant));
      assert.strictEqual(gate.allowed, false);
      assert.strictEqual(gate.code, 'AI_NOT_IN_PLAN');
    }
    assert.strictEqual(await sys(() => WalletLedger.countDocuments({ direction: 'debit' })), 0);
  });

  await t.test('P15. WhatsApp number limit: one more than the plan is refused, a connected one is never touched', async () => {
    await workspace('desk');
    const { assertNumberAllowed } = require('../services/billing/limits');
    const brand = await runAsTenant(1, () => Clients.findOneAndUpdate({}, { $set: { phone_number_id: 'PN1' } }, { new: true }).lean());
    await assertNumberAllowed({ tenantId: 1, phoneNumberId: 'PN1' });
    await assertNumberAllowed({ tenantId: 1, phoneNumberId: 'PN2', replaces: 'PN1' });
    await assert.rejects(assertNumberAllowed({ tenantId: 1, phoneNumberId: 'PN2' }), { code: 'NUMBER_LIMIT_REACHED', status: 409 });
    await sys(() => MetaWhatsappPhoneNumbers.create({ phone_number_id: 'PN9', client_id: brand.id }));
    await assert.rejects(assertNumberAllowed({ tenantId: 1, phoneNumberId: 'PN2', replaces: 'PN1' }), { code: 'NUMBER_LIMIT_REACHED' });
    await runAsTenant(1, async () => billing.subscriptions.activate({ plan: await billing.plans.planByCode('complete') }));
    await assertNumberAllowed({ tenantId: 1, phoneNumberId: 'PN2', replaces: 'PN1' });
    assert.strictEqual((await runAsTenant(1, () => Clients.findOne({}).lean())).phone_number_id, 'PN1');
  });

  await t.test('G1. Migration 047: dry run writes nothing, apply only adds, a second run changes nothing', async () => {
    const { migrate } = require('../migrations/047_plan_sections');
    const quiet = { log: () => {} };
    await sys(() => Plans.updateMany({}, { $unset: { sections: '' } }));
    await sys(() => Plans.create({ code: 'custom', name: 'Custom', price_inr: 1, ai_replies_month: 5 }));
    const desk = await billing.plans.planByCode('desk');
    await workspace('desk', { id: 1 });
    await workspace('desk', { id: 2, sub: { status: 'cancelled' } });
    await runAsTenant(2, () => Subscriptions.updateOne({}, { $unset: { periods: '' } })); // an old row
    await workspace('desk', { id: 3, sub: { current_period_end: at(-2) } });
    await runAsTenant(1, () => BillingOrders.create({ purpose: 'subscription', plan_id: desk.id, plan_code: 'desk', status: 'created', amount_paise: 1, razorpay_order_id: 'o1', meta: { terms: billing.plans.termsOf(desk) } }));
    const snapshot = async () => JSON.stringify(await sys(async () => [await Plans.find({}, { _id: 0 }).sort({ id: 1 }).lean(), await Subscriptions.find({}, { _id: 0 }).sort({ id: 1 }).lean(), await BillingOrders.find({}, { _id: 0 }).lean()]));
    const start = await snapshot();
    await migrate(quiet);
    assert.strictEqual(await snapshot(), start, 'dry run');
    await migrate({ apply: true, ...quiet });
    const applied = await snapshot();
    const [plans, subs, orders] = JSON.parse(applied);
    assert.deepStrictEqual(plans.find((p) => p.code === 'desk').sections, DESK.length === 4 ? billing.plans.DEFAULT_PLANS[0].sections : null);
    assert.strictEqual(plans.find((p) => p.code === 'custom').sections, undefined);
    assert.strictEqual(plans.find((p) => p.code === 'desk').ai_replies_month, 200, 'allowances stay');
    assert.deepStrictEqual([...subs[0].periods[0].terms.sections].sort(), [...DESK].sort());
    assert.deepStrictEqual([...subs[1].periods[0].terms.sections].sort(), [...DESK].sort());
    assert.strictEqual(subs[2].periods[0].terms.sections, undefined, 'a plan that is over is left alone');
    assert.deepStrictEqual([...orders[0].meta.terms.sections].sort(), [...DESK].sort());
    await migrate({ apply: true, ...quiet });
    assert.strictEqual(await snapshot(), applied, 'second run');
  });

  await t.test('G2. Desk command: running customers keep 200 replies and AI Brain, new ones get neither; undo restores the plan', async () => {
    const { run } = require('../scripts/desk-ai-replies');
    const quiet = { log: () => {} };
    const old = await workspace('desk', { id: 1 });
    const start = await sys(() => Plans.findOne({ code: 'desk' }, { _id: 0 }).lean());
    await run(quiet);
    assert.deepStrictEqual(await sys(() => Plans.findOne({ code: 'desk' }, { _id: 0 }).lean()), start, 'dry run');
    await run({ apply: true, ...quiet });
    const plan = await billing.plans.planByCode('desk');
    assert.strictEqual(plan.ai_replies_month, 0);
    assert.strictEqual(plan.price_inr, 799);
    assert.ok(!plan.features.some((line) => /AI/.test(line)));
    const fresh = await workspace('desk', { id: 2 });
    const summary = async (user) => (await request(app).get('/api/billing/summary').set(bearer(user))).body.ai;
    assert.strictEqual((await summary(old.owner)).allowance, 200);
    assert.strictEqual((await summary(fresh.owner)).allowance, 0);
    assert.strictEqual((await request(app).get('/api/brain').set(bearer(old.owner))).status, 200);
    assert.strictEqual(lockedCode(await request(app).get('/api/brain').set(bearer(fresh.owner))), 'PLAN_LOCKED');
    assert.strictEqual((await run({ apply: true, ...quiet })).changed, false, 'second run');
    // After the period ends the old customer renews as everyone else.
    await runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { current_period_end: at(-1), 'periods.0.until': at(-1) } }));
    await runAsTenant(1, async () => billing.subscriptions.activate({ plan: await billing.plans.planByCode('desk') }));
    assert.strictEqual((await summary(old.owner)).allowance, 0);
    await run({ undo: true, apply: true, ...quiet });
    const back = await billing.plans.planByCode('desk');
    assert.strictEqual(back.ai_replies_month, 200);
    assert.deepStrictEqual(back.features, start.features);
  });

  await t.test('G3. The report script lists plan, use and loss, marks no plan, and writes nothing', async () => {
    const { report, print } = require('../scripts/plan-access-report');
    await workspace(null, { id: 1 });
    await workspace('desk', { id: 2 });
    await workspace(null, { id: 3, type: 'api_only' });
    await runAsTenant(1, async () => {
      await models.Campaigns.create({ name: 'Secret offer', status: 'scheduled', scheduled_at: at(2) });
      await models.BrainProfiles.create({ ai_enabled: true });
      await models.GoogleCalendarCredentials.create({ refresh_token_encrypted: 'x' });
      await Leads.create({ name: 'Asha', phone: '919876543210' });
      await WalletLedger.create({ direction: 'debit', amount_paise: 49900, reason: 'extra_number', reference_type: 'extra', reference_id: 'a' });
      await WalletLedger.create({ direction: 'debit', amount_paise: 49900, reason: 'extra_number', reference_type: 'extra', reference_id: 'b' });
      await WalletLedger.create({ direction: 'credit', amount_paise: 49900, reason: 'refund', reference_type: 'extra_undo', reference_id: 'b', meta: { kind: 'number' } });
    });
    for (const value of ['off', 'on']) {
      mode(value);
      const result = await report();
      const [one, two, three] = result.workspaces;
      assert.strictEqual(one.no_plan, true);
      assert.strictEqual(one.loses.length, ALL.length);
      assert.match(one.uses.campaigns, /1 SCHEDULED/);
      assert.match(one.uses.ai_brain, /ON/);
      assert.match(one.uses.plugins, /CONNECTED/);
      assert.strictEqual(one.extra_numbers_paid.inr, 499);
      assert.deepStrictEqual(two.loses.map((row) => row.section).sort(), ALL.filter((s) => !DESK.includes(s)).sort());
      assert.deepStrictEqual(three.loses, []);
      const text = print(result);
      assert.match(text, /!! NO PLAN {2}#1/);
      assert.match(text, /PAID FOR AN EXTRA WHATSAPP NUMBER: ₹499/);
      assert.ok(!/Asha|9876543210|Secret offer/.test(text));
    }
    assert.strictEqual(await sys(() => PlanAccessReports.countDocuments({})), 0);
  });
});
