/**
 * API-only workspaces (services/workspaceType.js): the type is stored on the
 * tenant (default full), shown on GET /api/tenant, set by founder staff, and
 * an api_only workspace is refused the main non-API sections (requireSection).
 * Real server.js app, in-memory MongoDB; no Meta credential is configured.
 */
const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

process.env.META_INVENTORY_ACCESS_TOKEN = '';
process.env.META_PHONE_REGISTRATION_ENABLED = '';

let app;

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.EMAIL_DELIVERY = 'memory';
  process.env.MFA_ENFORCED = 'false';
  await startTestDb();
  ({ app } = require('../server'));
});

test.after(async () => {
  await stopTestDb();
});

test.beforeEach(async () => {
  await clearCollections();
});

test('Workspace type: pure rules', async (t) => {
  const wt = require('../services/workspaceType');
  await t.test('W1. Missing or unknown type is full; only api_only is api_only', () => {
    for (const tenant of [null, {}, { workspace_type: null }, { workspace_type: 'API_ONLY' }, { workspace_type: 'full' }]) assert.strictEqual(wt.typeOf(tenant), 'full');
    assert.strictEqual(wt.typeOf({ workspace_type: 'api_only' }), 'api_only');
  });
  await t.test('W2. cleanType accepts only the two values', () => {
    assert.strictEqual(wt.cleanType('full'), 'full');
    assert.strictEqual(wt.cleanType('api_only'), 'api_only');
    for (const bad of [undefined, null, '', 'API', 1, {}]) assert.strictEqual(wt.cleanType(bad), null);
  });
  await t.test('W3. requireSection: api_only refuses leads with WORKSPACE_API_ONLY, allows templates; full unchanged', () => {
    const { requireSection } = require('../services/permissions');
    const owner = { kind: 'tenant', role: 'owner', sections: [] };
    const run = (tenant, section) => {
      const out = { passed: false, status: null, body: null };
      const res = { status(s) { out.status = s; return this; }, json(b) { out.body = b; return this; } };
      requireSection(section)({ identity: owner, tenant }, res, () => { out.passed = true; });
      return out;
    };
    const blocked = run({ workspace_type: 'api_only' }, 'leads');
    assert.strictEqual(blocked.passed, false);
    assert.strictEqual(blocked.status, 403);
    assert.strictEqual(blocked.body.code, 'WORKSPACE_API_ONLY');
    assert.strictEqual(run({ workspace_type: 'api_only' }, 'templates').passed, true);
    assert.strictEqual(run({ workspace_type: 'api_only' }, 'dashboard').passed, true);
    assert.strictEqual(run({}, 'leads').passed, true);
    assert.strictEqual(run({ workspace_type: 'full' }, 'campaigns').passed, true);
  });
});

test('Workspace type: routes', async (t) => {
  const { Users, Tenants } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const bearer = (user) => ({ Authorization: `Bearer ${makeToken(user, { mfa: true })}` });
  const createUser = async (fields) => (await runAsSystem(() => Users.create({
    password_hash: bcrypt.hashSync('Original-Pass-1', 4), is_active: true, token_version: 0, ...fields,
  }))).toObject();
  const staff = (role) => createUser({ tenant_id: null, is_platform_staff: true, staff_role: role, email: `${role}@nera.test`, name: role });
  const workspace = async (id, extra = {}) => {
    await runAsSystem(() => Tenants.collection.insertOne({ id, name: `Workspace ${id}`, status: 'active', language: 'en', timezone: 'Asia/Kolkata', ...extra }));
    return createUser({ tenant_id: id, role: 'owner', email: `owner${id}@acme.test`, name: `Owner ${id}` });
  };

  await t.test('W4. An existing workspace with no field reads as full on GET /api/tenant and keeps its pages', async () => {
    const owner = await workspace(1);
    const res = await request(app).get('/api/tenant').set(bearer(owner));
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.tenant.workspace_type, 'full');
    const leads = await request(app).get('/api/campaigns').set(bearer(owner));
    assert.notStrictEqual(leads.body.code, 'WORKSPACE_API_ONLY');
  });

  await t.test('W5. Founder sets api_only; GET /api/tenant shows it; a main feature route is refused', async () => {
    const owner = await workspace(2);
    const founder = await staff('founder');
    const put = await request(app).put('/api/admin/tenants/2/workspace-type').set(bearer(founder)).send({ workspace_type: 'api_only', password: 'Original-Pass-1' });
    assert.strictEqual(put.status, 200);
    assert.strictEqual(put.body.workspace_type, 'api_only');
    const tenant = await request(app).get('/api/tenant').set(bearer(owner));
    assert.strictEqual(tenant.body.tenant.workspace_type, 'api_only');
    const campaigns = await request(app).get('/api/campaigns').set(bearer(owner));
    assert.strictEqual(campaigns.status, 403);
    assert.strictEqual(campaigns.body.code, 'WORKSPACE_API_ONLY');
    const back = await request(app).put('/api/admin/tenants/2/workspace-type').set(bearer(founder)).send({ workspace_type: 'full', password: 'Original-Pass-1' });
    assert.strictEqual(back.body.workspace_type, 'full');
    const again = await request(app).get('/api/campaigns').set(bearer(owner));
    assert.notStrictEqual(again.body.code, 'WORKSPACE_API_ONLY');
  });

  await t.test('W6. Bad value is 400; ops staff are refused; unknown workspace is 404', async () => {
    await workspace(3);
    const founder = await staff('founder');
    const ops = await staff('ops');
    const bad = await request(app).put('/api/admin/tenants/3/workspace-type').set(bearer(founder)).send({ workspace_type: 'lite' });
    assert.strictEqual(bad.status, 400);
    const denied = await request(app).put('/api/admin/tenants/3/workspace-type').set(bearer(ops)).send({ workspace_type: 'api_only' });
    assert.strictEqual(denied.status, 403);
    assert.strictEqual(denied.body.permission, 'platform.messaging_api.manage');
    const missing = await request(app).put('/api/admin/tenants/999/workspace-type').set(bearer(founder)).send({ workspace_type: 'api_only', password: 'Original-Pass-1' });
    assert.strictEqual(missing.status, 404);
  });

  await t.test('W7. No password or a wrong one is refused and the type stays', async () => {
    await workspace(4);
    const founder = await staff('founder');
    const none = await request(app).put('/api/admin/tenants/4/workspace-type').set(bearer(founder)).send({ workspace_type: 'api_only' });
    assert.strictEqual(none.status, 403);
    assert.strictEqual(none.body.code, 'PASSWORD_REQUIRED');
    const wrong = await request(app).put('/api/admin/tenants/4/workspace-type').set(bearer(founder)).send({ workspace_type: 'api_only', password: 'nope-nope-1' });
    assert.strictEqual(wrong.status, 403);
    assert.strictEqual(wrong.body.code, 'CONFIRM_FAILED');
    const row = await runAsSystem(() => Tenants.findOne({ id: 4 }, { _id: 0, workspace_type: 1 }).lean());
    assert.notStrictEqual(row.workspace_type, 'api_only');
  });
});
