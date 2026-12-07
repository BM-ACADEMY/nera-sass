/**
 * Getnera API keys (task #368): one test per route.
 *   POST   /api/api-keys       key shown once, stored only as a hash, Owner only
 *   GET    /api/api-keys       own workspace only, never the key or its hash
 *   DELETE /api/api-keys/:id   revoke works at once; other workspace's key 404
 *   GET    /api/v1/account     API-key auth, per-key rate limit, key's workspace only
 * In-memory MongoDB.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

let app;

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.MFA_ENFORCED = 'false';
  await startTestDb();
  ({ app } = require('../server'));
});

test.after(async () => {
  await stopTestDb();
});

test.beforeEach(async () => {
  await clearCollections();
  require('../services/apiKeys').resetRateLimits();
});

let seq = 0;
async function setup() {
  const { Users, Tenants } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const sys = (fn) => runAsSystem(fn, 'test');
  const tenant = (id) => sys(() => Tenants.create({ id, name: `Workspace ${id}`, status: 'active', language: 'en', timezone: 'Asia/Kolkata' }));
  const user = async (tenantId, role) => (await sys(() => Users.create({
    email: `user${++seq}@acme.test`, name: `User ${seq}`, password_hash: 'x', is_active: true, token_version: 0,
    tenant_id: tenantId, role, ...(role === 'owner' ? {} : { sections: ['leads', 'inbox'] }),
  }))).toObject();
  await tenant(1);
  await tenant(2);
  const ownerA = await user(1, 'owner');
  const adminA = await user(1, 'admin');
  const ownerB = await user(2, 'owner');
  return {
    sys,
    as: (u) => ({ Authorization: `Bearer ${makeToken(u)}` }),
    ownerA, adminA, ownerB,
  };
}

const create = (headers, body) => request(app).post('/api/api-keys').set(headers).send(body);

test('POST /api/api-keys shows the key once and stores only its hash', async () => {
  const { ApiKeys, AuditEvents } = require('../models');
  const { sys, as, ownerA, adminA } = await setup();

  const res = await create(as(ownerA), { name: 'Website form', rate_limit_per_minute: 30 });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  assert.match(res.body.key, /^gnr_live_[A-Za-z0-9_-]{43}$/);
  assert.strictEqual(res.headers['cache-control'], 'no-store');
  assert.strictEqual(res.body.api_key.name, 'Website form');
  assert.strictEqual(res.body.api_key.rate_limit_per_minute, 30);
  assert.strictEqual(res.body.api_key.status, 'active');
  assert.ok(res.body.key.startsWith(res.body.api_key.key_prefix));
  assert.strictEqual(res.body.api_key.key_hash, undefined);

  // Stored as a SHA-256 hash; the key itself appears nowhere in the database.
  const row = await sys(() => ApiKeys.findOne({ id: res.body.api_key.id }).lean());
  assert.strictEqual(row.tenant_id, 1);
  assert.strictEqual(row.key_hash, crypto.createHash('sha256').update(res.body.key).digest('hex'));
  assert.ok(!JSON.stringify(row).includes(res.body.key), 'raw key not stored');
  const audits = await sys(() => AuditEvents.find({ event: 'API_KEY_CREATED' }).lean());
  assert.strictEqual(audits.length, 1);
  assert.ok(!JSON.stringify(audits).includes(res.body.key), 'raw key not in the audit log');

  // Owner only; bad input refused; at most 10 active keys.
  assert.strictEqual((await create(as(adminA), { name: 'x' })).status, 403);
  assert.strictEqual((await create(as(ownerA), { name: '' })).status, 400);
  assert.strictEqual((await create(as(ownerA), { name: 'x', rate_limit_per_minute: 0 })).status, 400);
  assert.strictEqual((await create(as(ownerA), { name: 'x', rate_limit_per_minute: 601 })).status, 400);
  assert.strictEqual((await create({}, { name: 'x' })).status, 401);
  for (let i = 0; i < 9; i += 1) assert.strictEqual((await create(as(ownerA), { name: `k${i}` })).status, 201);
  assert.strictEqual((await create(as(ownerA), { name: 'one too many' })).status, 409);
});

test('GET /api/api-keys lists only the workspace\'s own keys, never the key or hash', async () => {
  const { as, ownerA, ownerB } = await setup();
  const a = await create(as(ownerA), { name: 'A key' });
  await create(as(ownerB), { name: 'B key' });

  const res = await request(app).get('/api/api-keys').set(as(ownerA));
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(res.body.keys.map((k) => k.name), ['A key']);
  const body = JSON.stringify(res.body);
  assert.ok(!body.includes(a.body.key), 'key not shown again');
  assert.ok(!body.includes('key_hash'), 'hash never returned');
  assert.strictEqual(res.body.keys[0].key_prefix, a.body.api_key.key_prefix);
});

test('DELETE /api/api-keys/:id revokes at once; another workspace\'s key is 404', async () => {
  const { as, ownerA, ownerB } = await setup();
  const a = await create(as(ownerA), { name: 'A key' });
  const b = await create(as(ownerB), { name: 'B key' });
  const call = (key) => request(app).get('/api/v1/account').set('Authorization', `Bearer ${key}`);

  assert.strictEqual((await call(a.body.key)).status, 200);
  // Owner A cannot revoke workspace B's key.
  assert.strictEqual((await request(app).delete(`/api/api-keys/${b.body.api_key.id}`).set(as(ownerA))).status, 404);
  assert.strictEqual((await call(b.body.key)).status, 200);

  const res = await request(app).delete(`/api/api-keys/${a.body.api_key.id}`).set(as(ownerA));
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.api_key.status, 'revoked');
  // Its very next request is refused.
  const after = await call(a.body.key);
  assert.strictEqual(after.status, 401);
  assert.strictEqual(after.body.code, 'API_KEY_INVALID');
  // Revoking again is harmless.
  assert.strictEqual((await request(app).delete(`/api/api-keys/${a.body.api_key.id}`).set(as(ownerA))).status, 200);
});

test('GET /api/v1/account: API-key auth, own workspace only, per-key rate limit', async () => {
  const { as, ownerA, ownerB } = await setup();
  const slow = await create(as(ownerA), { name: 'Slow', rate_limit_per_minute: 3 });
  const fast = await create(as(ownerA), { name: 'Fast', rate_limit_per_minute: 100 });
  const b = await create(as(ownerB), { name: 'B key' });
  const call = (headers) => request(app).get('/api/v1/account').set(headers);

  // The key decides the workspace; X-API-Key works too.
  const resA = await call({ Authorization: `Bearer ${slow.body.key}` });
  assert.strictEqual(resA.status, 200, JSON.stringify(resA.body));
  assert.deepStrictEqual(resA.body.account, { id: 1, name: 'Workspace 1' });
  assert.strictEqual(resA.body.api_key.name, 'Slow');
  assert.strictEqual(resA.headers['x-ratelimit-limit'], '3');
  const resB = await call({ 'X-API-Key': b.body.key });
  assert.deepStrictEqual(resB.body.account, { id: 2, name: 'Workspace 2' });

  // No key, a wrong key or a login token: refused.
  assert.strictEqual((await call({})).status, 401);
  assert.strictEqual((await call({ Authorization: `Bearer gnr_live_${'A'.repeat(43)}` })).status, 401);
  assert.strictEqual((await call(as(ownerA))).status, 401);

  // Each key has its own limit: "Slow" runs out after 3, "Fast" keeps going.
  await call({ Authorization: `Bearer ${slow.body.key}` });
  await call({ Authorization: `Bearer ${slow.body.key}` });
  const limited = await call({ Authorization: `Bearer ${slow.body.key}` });
  assert.strictEqual(limited.status, 429);
  assert.strictEqual(limited.body.code, 'RATE_LIMITED');
  assert.ok(Number(limited.headers['retry-after']) > 0);
  assert.strictEqual((await call({ Authorization: `Bearer ${fast.body.key}` })).status, 200);

  // A suspended workspace's key is refused.
  const { Tenants } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  await runAsSystem(() => Tenants.updateOne({ id: 2 }, { $set: { status: 'suspended' } }), 'test');
  assert.strictEqual((await call({ 'X-API-Key': b.body.key })).status, 403);
});
