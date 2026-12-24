/**
 * App lock of the Admin panel: enforced by the server on every staff route and
 * socket. Real server.js app (and its Socket.io server) on an in-memory MongoDB.
 */
const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, makeToken } = require('./setup');

const LOGIN = 'Founder-pass-1';
const LOCK = 'my-lock-7';
let app;
let httpServer;
test.before(async () => {
  Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory', SESSION_GEOIP: 'off' });
  await startTestDb();
  ({ app, httpServer } = require('../server'));
});
test.after(stopTestDb);

test('App lock', async (t) => {
  const { Users, UserSessions, AuditEvents, Tenants } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { issueAccessToken, socketAuth } = require('../middleware/authMiddleware');
  const sessions = require('../services/sessions');
  const appLock = require('../services/appLock');
  const router = require('../routes/appLock');
  const sys = (fn) => runAsSystem(fn, 'test');
  let founder;
  const call = (method, url, token, body) => request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);
  const lockApi = (path, token, body = {}) => call('post', `/api/app-lock/${path}`, token, body);
  const status = async (token) => (await call('get', '/api/app-lock', token)).body;
  const row = () => sys(() => UserSessions.findOne({ user_id: founder.id }, { _id: 0 }).sort({ id: -1 }).lean());
  const signIn = async (user = founder) => issueAccessToken(user, { mfa: true, sid: await sessions.createSession(user) });
  const idle = (minutes) => sys(() => UserSessions.collection.updateMany({}, { $set: { lock_activity_at: new Date(Date.now() - minutes * 60000) } }));
  const events = async () => (await sys(() => AuditEvents.find({ event: /^APP_LOCK/ }, { event: 1 }).sort({ id: 1 }).lean())).map((e) => e.event);

  async function seed({ on = true } = {}) {
    router.resetLimitsForTests();
    await sys(() => Promise.all([Users, UserSessions, AuditEvents].map((m) => m.collection.deleteMany({}))));
    founder = (await sys(() => Users.create({ tenant_id: null, is_platform_staff: true, staff_role: 'founder', name: 'Fo', email: 'f@n.test', password_hash: bcrypt.hashSync(LOGIN, 4), is_active: true, token_version: 0 }))).toObject();
    const token = await signIn();
    if (on) assert.strictEqual((await lockApi('enable', token, { password: LOCK })).status, 200);
    return token;
  }

  await t.test('turning it on: password rules, no hash in any answer', async () => {
    const token = await seed({ on: false });
    assert.deepStrictEqual(await status(token), { available: true, enabled: false, locked: false, timeout_minutes: 15, locks_in_ms: null, name: 'Fo', staff_role: 'founder' });
    for (const password of ['12345', 'x'.repeat(129), '', null, 123456, { $ne: 1 }, LOGIN]) assert.strictEqual((await lockApi('enable', token, { password })).status, 400, String(password));
    assert.strictEqual((await lockApi('enable', token, { password: LOCK, timeout_minutes: 9999 })).status, 400, 'unknown field');
    const on = await lockApi('enable', token, { password: LOCK });
    assert.strictEqual(on.body.enabled, true);
    assert.strictEqual(on.headers['cache-control'], 'no-store');
    assert.strictEqual((await lockApi('enable', token, { password: 'another-1' })).status, 409);
    const saved = await row();
    assert.match(saved.lock_hash, /^\$2/);
    for (const res of [on, await call('get', '/api/app-lock', token), await call('get', '/api/account/sessions', token), await call('get', '/api/auth/me', token), await call('get', '/api/admin/me', token)]) assert.ok(!JSON.stringify(res.body).includes('lock_hash') && !JSON.stringify(res.body).includes(saved.lock_hash));
    // Beyond bcrypt's 72 bytes every character still counts.
    await lockApi('disable', token, { current_password: LOCK });
    await lockApi('enable', token, { password: `${'a'.repeat(100)}1` });
    await lockApi('lock', token);
    assert.strictEqual((await lockApi('unlock', token, { password: `${'a'.repeat(100)}2` })).status, 403);
    assert.strictEqual((await lockApi('unlock', token, { password: `${'a'.repeat(100)}1` })).status, 200);
    assert.deepStrictEqual(await events(), ['APP_LOCK_ENABLED', 'APP_LOCK_DISABLED', 'APP_LOCK_ENABLED', 'APP_LOCK_FAILED']);
  });

  await t.test('customers and tokens without a session cannot use it', async () => {
    await seed({ on: false });
    const old = makeToken(founder, { mfa: true });
    assert.strictEqual((await status(old)).available, false);
    const refused = await lockApi('enable', old, { password: LOCK });
    assert.deepStrictEqual([refused.status, refused.body.code], [409, 'APP_LOCK_SIGN_IN_AGAIN']);
    for (const path of ['lock', 'activity']) assert.strictEqual((await lockApi(path, old)).status, 409);
    await sys(() => Tenants.collection.deleteMany({}));
    await sys(() => Tenants.create({ id: 1, name: 'T', status: 'active' }));
    const owner = (await runAsTenant(1, () => Users.create({ role: 'owner', email: 'o@n.test', is_active: true, token_version: 0 }))).toObject();
    const customer = await signIn(owner);
    assert.strictEqual((await call('get', '/api/app-lock', customer)).status, 403);
    assert.strictEqual((await lockApi('enable', customer, { password: LOCK })).status, 403);
  });

  // Every route of the real app, called with a locked staff session.
  await t.test('while locked every staff route answers 423', async () => {
    const token = await seed();
    const other = await signIn();
    assert.strictEqual((await lockApi('lock', token)).body.locked, true);
    const routes = [];
    const walk = (stack, prefix) => {
      for (const layer of stack) {
        if (layer.route) {
          for (const path of [layer.route.path].flat()) for (const method of Object.keys(layer.route.methods)) routes.push([method === '_all' ? 'post' : method, prefix + path]);
        } else if (layer.handle?.stack) walk(layer.handle.stack, prefix);
      }
    };
    // Express 5 hides mount paths: walk each staff router under its known address.
    const admin = require('../routes/admin');
    walk((admin.createAdminRouter || admin)({}).stack, '/api/admin');
    walk(require('../routes/authRoutes').stack, '/api/auth');
    walk(require('../routes/accountSessions').stack, '/api/account/sessions');
    walk(router.stack, '/api/app-lock');
    assert.ok(routes.length > 80, `found ${routes.length}`);
    const PUBLIC = /^\/api\/auth\/(login|mfa\/verify|mfa\/email\/send|mfa\/whatsapp\/send|password\/|invitations\/)/;
    const ALLOWED = ['get /api/app-lock/', 'post /api/app-lock/unlock', 'post /api/auth/logout'];
    const skipped = [];
    for (const [method, path] of routes) {
      const name = `${method} ${path}`;
      if (ALLOWED.includes(name) || PUBLIC.test(path)) continue; // public: they read no session
      const url = path.replace(/\{[^}]*\}/g, '').replace(/[:*][A-Za-z_]+/g, '1');
      const res = await call(method, url, token, method === 'get' ? undefined : {});
      if (res.status !== 423 || res.body.code !== 'APP_LOCKED') skipped.push(`${name}: ${res.status}`);
    }
    assert.deepStrictEqual(skipped, []);
    // Staff tokens on internal and customer routes, other spellings of the open ones.
    for (const [method, url] of [['get', '/api/leads'], ['get', '/api/sales-tasks'], ['get', '/api/nav/counts'], ['post', '/API/auth/logout/x'], ['get', '/api/auth/logout'], ['get', '/api/auth/me?x=/api/auth/logout'], ['get', '/api/admin/me']]) {
      const res = await call(method, url, token);
      assert.ok(res.status === 423 || res.status === 404, `${url}: ${res.status}`);
    }
    // This route checks only the token's signature (from before app lock): it still returns nothing.
    assert.notStrictEqual((await call('get', '/api/templates/1/campaign-sheet', token)).status, 200);
    assert.strictEqual((await call('get', '/api/admin/me', other)).status, 200, 'another login of the same person is not locked');
    assert.strictEqual((await status(token)).locked, true);
    assert.strictEqual((await lockApi('unlock', token, { password: LOCK })).body.locked, false);
    assert.strictEqual((await call('get', '/api/admin/me', token)).status, 200);
  });

  await t.test('idle time: the server clock decides, polling does not count, use does', async () => {
    const token = await seed();
    await idle(14);
    assert.strictEqual((await call('get', '/api/admin/me', token)).status, 200);
    const { locks_in_ms: left } = await status(token);
    assert.ok(left > 50000 && left <= 60000, `polling did not extend it: ${left}`);
    await lockApi('activity', token);
    assert.ok((await status(token)).locks_in_ms > 14 * 60000);
    await idle(16);
    assert.strictEqual((await lockApi('activity', token)).status, 423, 'waking up is not use');
    assert.ok((await row()).lock_locked_at);
    await sys(() => UserSessions.collection.updateMany({}, { $set: { lock_activity_at: new Date() } }));
    assert.strictEqual((await call('get', '/api/admin/me', token)).status, 423, 'once locked it stays locked');
    await lockApi('unlock', token, { password: LOCK });
    for (const minutes of [0, 2, '15', 1e9, null]) assert.strictEqual((await lockApi('timeout', token, { timeout_minutes: minutes })).status, 400);
    assert.strictEqual((await lockApi('timeout', token, { timeout_minutes: 1 })).body.timeout_minutes, 1);
    await idle(1);
    assert.strictEqual((await call('get', '/api/admin/me', token)).status, 423);
  });

  await t.test('change password and turn off need the current one', async () => {
    const token = await seed();
    assert.strictEqual((await lockApi('password', token, { current_password: 'nope-nope', password: 'new-lock-1' })).status, 403);
    assert.strictEqual((await lockApi('password', token, { current_password: LOCK, password: LOGIN })).body.code, 'APP_LOCK_SAME_PASSWORD');
    assert.strictEqual((await lockApi('password', token, { current_password: LOCK, password: 'new-lock-1' })).status, 200);
    await lockApi('lock', token);
    assert.strictEqual((await lockApi('unlock', token, { password: LOCK })).status, 403);
    assert.strictEqual((await lockApi('unlock', token, { password: 'new-lock-1' })).status, 200);
    assert.strictEqual((await lockApi('disable', token, {})).status, 400);
    assert.strictEqual((await lockApi('disable', token, { current_password: LOCK })).status, 403);
    assert.strictEqual((await lockApi('disable', token, { current_password: 'new-lock-1' })).body.enabled, false);
    await idle(1000);
    assert.strictEqual((await call('get', '/api/admin/me', token)).status, 200);
  });

  await t.test('5 wrong passwords end this session only, also when sent at once', async () => {
    const token = await seed();
    const other = await signIn();
    await lockApi('lock', token);
    // 12 at once, the right one last: no more than 5 may be compared.
    let compared = 0;
    const real = bcrypt.compare;
    bcrypt.compare = (...args) => { compared += 1; return real(...args); };
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => lockApi('unlock', token, { password: `wrong-${i}` })));
    bcrypt.compare = real;
    assert.ok(compared <= 5, `${compared} compared`);
    assert.ok(results.every((r) => r.status === 403 || r.status === 401));
    assert.ok(results.some((r) => r.body.code === 'APP_LOCK_SESSION_ENDED'));
    assert.strictEqual((await lockApi('unlock', token, { password: LOCK })).status, 401);
    assert.strictEqual((await call('get', '/api/app-lock', token)).status, 401);
    assert.strictEqual((await call('get', '/api/admin/me', other)).status, 200, 'the other login goes on');
    const user = await sys(() => Users.findOne({ id: founder.id }).lean());
    assert.ok(!user.failed_login_count && !user.locked_until, 'the account is not locked');
    assert.ok((await events()).includes('APP_LOCK_SESSION_ENDED'));
  });

  await t.test('a right password starts the count again; log out works while locked and resets the lock', async () => {
    const token = await seed();
    await lockApi('lock', token);
    for (let round = 0; round < 2; round += 1) {
      for (let i = 0; i < 4; i += 1) assert.strictEqual((await lockApi('unlock', token, { password: 'wrong-one' })).status, 403);
      assert.strictEqual((await lockApi('unlock', token, { password: LOCK })).status, 200);
      await lockApi('lock', token);
    }
    assert.strictEqual((await call('post', '/api/auth/logout', token)).status, 200);
    assert.strictEqual((await status(await signIn())).enabled, false);
  });

  await t.test('sockets: refused while locked, dropped when it locks or the time is up', async () => {
    const token = await seed();
    const connect = () => new Promise((resolve) => {
      const rooms = [];
      const socket = { handshake: { auth: { token }, headers: {} }, data: {}, join: (r) => rooms.push(r) };
      socketAuth(socket, (error) => resolve({ error, rooms, socket }));
    });
    const open = await connect();
    assert.strictEqual(open.error, undefined);
    assert.strictEqual(open.socket.data.staffSessionId, (await row()).id);
    const dropped = [];
    sessions.setLocker((ids) => dropped.push(...ids));
    const { id } = await row();
    await appLock.sweep([id]);
    assert.deepStrictEqual(dropped, []);
    await idle(16);
    await appLock.sweep([id]);
    assert.deepStrictEqual(dropped, [id]);
    assert.strictEqual((await connect()).error.message, 'APP_LOCKED');
    await lockApi('unlock', token, { password: LOCK });
    await lockApi('lock', token);
    assert.deepStrictEqual(dropped, [id, id]);
    assert.ok(httpServer);
  });
});
