/**
 * Admin panel Customization: the password lock, the theme settings and the
 * public theme route. Real server.js app on an in-memory MongoDB.
 */
const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { startTestDb, stopTestDb, makeToken, TEST_JWT_SECRET } = require('./setup');

const PASSWORD = 'Founder-pass-1';
const hash = bcrypt.hashSync(PASSWORD, 4);
let app;

test.before(async () => {
  Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory' });
  await startTestDb();
  ({ app } = require('../server'));
});
test.after(stopTestDb);

test('Customization', async (t) => {
  const { Users, Tenants, UserSessions, AuditEvents, PlatformAppearance } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { issueAccessToken } = require('../middleware/authMiddleware');
  const sessions = require('../services/sessions');
  const sys = (fn) => runAsSystem(fn, 'test');
  const DEFAULT = { sidebarColor: '#064b4d', noiseEnabled: false, noiseIntensity: 35, noiseSize: 'medium', applyToPage: false, buttonColor: null };
  const NAVY = { sidebarColor: '#14264B', noiseEnabled: true, noiseIntensity: 60, noiseSize: 'fine', applyToPage: true, buttonColor: '#AA3300' };
  const NAVY_STORED = { ...NAVY, sidebarColor: '#14264b', buttonColor: '#aa3300' };

  const staff = async (role, email = `${role}@nera.test`) => (await sys(() => Users.create({
    tenant_id: null, is_platform_staff: true, staff_role: role, email, name: role, password_hash: hash, is_active: true, token_version: 0,
  }))).toObject();
  const call = (method, path, login, { unlock, body } = {}) => {
    const req = request(app)[method](`/api/admin/appearance${path}`).set('Authorization', `Bearer ${login}`);
    if (unlock) req.set('x-appearance-unlock', unlock);
    return req.send(body);
  };
  const tryUnlock = (login, password) => call('post', '/unlock', login, { body: { password } });
  const events = (event) => sys(() => AuditEvents.find({ event }, { _id: 0 }).lean());

  async function seed() {
    // Only what these tests write: clearing every collection takes
    // seconds. Raw collections, because the audit model refuses deletes.
    await sys(() => Promise.all([Users, Tenants, UserSessions, AuditEvents, PlatformAppearance].map((model) => model.collection.deleteMany({}))));
    const founder = await staff('founder');
    const login = makeToken(founder, { mfa: true });
    return { founder, login };
  }
  async function seedUnlocked() {
    const seeded = await seed();
    const res = await tryUnlock(seeded.login, PASSWORD);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    return { ...seeded, unlock: res.body.token };
  }

  await t.test('only the founder: other staff and customers are refused', async () => {
    const { login } = await seed();
    const me = await request(app).get('/api/admin/me').set('Authorization', `Bearer ${login}`);
    assert.strictEqual(me.body.permissions['platform.appearance.manage'], true);
    await sys(() => Tenants.create({ id: 5, name: 'T', status: 'active' }));
    const owner = (await runAsTenant(5, () => Users.create({ role: 'owner', email: 'o@t.test', password_hash: hash, is_active: true, token_version: 0 }))).toObject();
    const ops = makeToken(await staff('ops'), { mfa: true });
    assert.strictEqual((await request(app).get('/api/admin/me').set('Authorization', `Bearer ${ops}`)).body.permissions['platform.appearance.manage'], false);
    for (const other of [ops, makeToken(owner, { mfa: true })]) {
      assert.strictEqual((await tryUnlock(other, PASSWORD)).status, 403);
      assert.strictEqual((await call('get', '', other)).status, 403);
      assert.strictEqual((await call('put', '/admin', other, { body: NAVY })).status, 403);
      assert.strictEqual((await call('post', '/admin/reset', other)).status, 403);
    }
    assert.strictEqual((await request(app).get('/api/admin/appearance')).status, 401);
  });

  await t.test('wrong or missing password: refused, audited, never logged', async () => {
    const { login } = await seed();
    const missing = await call('post', '/unlock', login, { body: {} });
    assert.deepStrictEqual([missing.status, missing.body.code], [403, 'PASSWORD_REQUIRED']);
    assert.strictEqual((await tryUnlock(login, { $ne: null })).status, 403);
    const wrong = await tryUnlock(login, 'Wrong-pass-9');
    assert.deepStrictEqual([wrong.status, wrong.body.code, wrong.body.token], [403, 'CONFIRM_FAILED', undefined]);
    const failed = await events('APPEARANCE_UNLOCK_FAILED');
    assert.strictEqual(failed.length, 1);
    assert.strictEqual(failed[0].actor_name, 'founder');
    assert.ok(!JSON.stringify(await sys(() => AuditEvents.find({}).lean())).includes('Wrong-pass-9'));
  });

  await t.test('5 wrong passwords lock it for 15 minutes, right password included', async () => {
    const { founder, login } = await seed();
    for (let i = 0; i < 4; i += 1) assert.strictEqual((await tryUnlock(login, 'nope')).status, 403);
    const fifth = await tryUnlock(login, 'nope');
    assert.deepStrictEqual([fifth.status, fifth.body.code], [423, 'ACCOUNT_LOCKED']);
    assert.match(fifth.body.error, /15 minutes/);
    assert.strictEqual((await tryUnlock(login, PASSWORD)).status, 423);
    const { locked_until: until } = await sys(() => Users.findOne({ id: founder.id }).lean());
    assert.ok(Math.abs(until - Date.now() - 15 * 60000) < 10000);
    await sys(() => Users.updateOne({ id: founder.id }, { $set: { locked_until: new Date(Date.now() - 1000) } }));
    assert.strictEqual((await tryUnlock(login, PASSWORD)).status, 200);
  });

  await t.test('a right password clears earlier wrong ones', async () => {
    const { login } = await seed();
    for (let round = 0; round < 2; round += 1) {
      for (let i = 0; i < 4; i += 1) assert.strictEqual((await tryUnlock(login, 'nope')).status, 403);
      assert.strictEqual((await tryUnlock(login, PASSWORD)).status, 200);
    }
  });

  await t.test('settings need a live unlock token', async () => {
    const { founder, login, unlock } = await seedUnlocked();
    const claims = jwt.verify(unlock, TEST_JWT_SECRET);
    assert.strictEqual(claims.exp - claims.iat, 15 * 60);
    const { iat, exp, ...rest } = claims;
    const signed = (extra, options) => jwt.sign({ ...rest, ...extra }, TEST_JWT_SECRET, options);
    const bad = {
      missing: undefined,
      garbage: 'x.y.z',
      expired: signed({ iat: iat - 1000, exp: iat - 10 }),
      'a login token': login,
      'another user': signed({ id: founder.id + 1 }),
      'another secret': jwt.sign(rest, 'some-other-secret'),
    };
    for (const [name, token] of Object.entries(bad)) {
      for (const [method, path] of [['get', ''], ['put', '/admin'], ['post', '/admin/reset']]) {
        const res = await call(method, path, login, { unlock: token, body: NAVY });
        assert.deepStrictEqual([res.status, res.body.code], [403, 'APPEARANCE_LOCKED'], `${name} ${method}`);
      }
    }
    assert.strictEqual((await call('get', '', login, { unlock })).status, 200);
    // It is not a login token.
    assert.strictEqual((await request(app).get('/api/admin/me').set('Authorization', `Bearer ${unlock}`)).status, 401);
  });

  await t.test('the unlock token works only in its own session, until the password changes', async () => {
    const { founder } = await seed();
    const signIn = async () => {
      const sid = sessions.newSessionId();
      await sys(() => UserSessions.create({ user_id: founder.id, session_hash: sessions.hashSessionId(sid), created_at: new Date(), last_seen_at: new Date(), expires_at: new Date(Date.now() + 86400000), revoked_at: null }));
      return issueAccessToken(founder, { mfa: true, sid });
    };
    const [laptop, phone] = [await signIn(), await signIn()];
    const { token } = (await tryUnlock(laptop, PASSWORD)).body;
    assert.strictEqual((await call('get', '', laptop, { unlock: token })).status, 200);
    assert.strictEqual((await call('get', '', phone, { unlock: token })).body.code, 'APPEARANCE_LOCKED');
    await sys(() => Users.updateOne({ id: founder.id }, { $inc: { token_version: 1 } }));
    const again = makeToken({ ...founder, token_version: 1 }, { mfa: true });
    assert.strictEqual((await call('get', '', again, { unlock: token })).body.code, 'APPEARANCE_LOCKED');
  });

  await t.test('save: one panel at a time, audited, public at once', async () => {
    const { founder, login, unlock } = await seedUnlocked();
    const first = await call('get', '', login, { unlock });
    assert.deepStrictEqual(first.body, { customer: { ...DEFAULT, updated_by: null, updated_at: null }, admin: { ...DEFAULT, updated_by: null, updated_at: null } });
    const saved = await call('put', '/customer', login, { unlock, body: NAVY });
    assert.strictEqual(saved.status, 200, JSON.stringify(saved.body));
    const after = (await call('get', '', login, { unlock })).body;
    assert.strictEqual(after.customer.updated_by, founder.id);
    assert.ok(after.customer.updated_at);
    assert.strictEqual(after.customer.sidebarColor, '#14264b');
    assert.strictEqual(after.admin.sidebarColor, '#064b4d');
    assert.strictEqual(await PlatformAppearance.countDocuments({}), 1);
    assert.deepStrictEqual((await request(app).get('/api/public/appearance/customer')).body.theme, NAVY_STORED);
    const [event] = await events('APPEARANCE_UPDATED');
    assert.deepStrictEqual([event.target_id, event.meta.from, event.meta.to], ['customer', DEFAULT, NAVY_STORED]);
  });

  await t.test('both first saves at once keep both panels', async () => {
    const { login, unlock } = await seedUnlocked();
    const results = await Promise.all(['customer', 'admin'].map((panel) => call('put', `/${panel}`, login, { unlock, body: NAVY })));
    assert.deepStrictEqual(results.map((r) => r.status), [200, 200]);
    const all = (await call('get', '', login, { unlock })).body;
    assert.deepStrictEqual([all.customer.sidebarColor, all.admin.sidebarColor], ['#14264b', '#14264b']);
  });

  await t.test('invalid settings are refused and nothing is stored', async () => {
    const { login, unlock } = await seedUnlocked();
    const { buttonColor, ...withoutButton } = NAVY;
    const bad = [
      ...['red', '#fff', '#12345g', '#12345678', '064b4d', '#064b4d;}body{display:none', ' #064b4d', '#064b4d\n', null, 5, ['#064b4d']].map((sidebarColor) => ({ ...NAVY, sidebarColor })),
      ...['url(x)', '', 0].map((value) => ({ ...NAVY, buttonColor: value })),
      ...[-1, 101, 1.5, '50', null].map((noiseIntensity) => ({ ...NAVY, noiseIntensity })),
      ...['huge', 'Fine', null, ['fine']].map((noiseSize) => ({ ...NAVY, noiseSize })),
      { ...NAVY, noiseEnabled: 'true' }, { ...NAVY, applyToPage: 1 },
      { ...NAVY, css: 'body{}' }, { ...NAVY, updated_by: 1 }, { ...NAVY, $set: {} },
      withoutButton, {}, [NAVY],
    ];
    for (const body of bad) {
      const res = await call('put', '/admin', login, { unlock, body });
      assert.deepStrictEqual([res.status, res.body.code], [400, 'APPEARANCE_INVALID'], JSON.stringify(body));
    }
    assert.strictEqual((await call('put', '/landing', login, { unlock, body: NAVY })).status, 404);
    assert.strictEqual(await PlatformAppearance.countDocuments({}), 0);
  });

  await t.test('reset puts one panel back to the default', async () => {
    const { login, unlock } = await seedUnlocked();
    await call('put', '/customer', login, { unlock, body: NAVY });
    await call('put', '/admin', login, { unlock, body: NAVY });
    const res = await call('post', '/admin/reset', login, { unlock });
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual((await request(app).get('/api/public/appearance/admin')).body.theme, DEFAULT);
    assert.deepStrictEqual((await request(app).get('/api/public/appearance/customer')).body.theme, NAVY_STORED);
    assert.strictEqual((await events('APPEARANCE_RESET'))[0].target_id, 'admin');
  });

  await t.test('public route: theme values only, short cache, safe with a bad row', async () => {
    const { login, unlock } = await seedUnlocked();
    await call('put', '/customer', login, { unlock, body: NAVY });
    const res = await request(app).get('/api/public/appearance/customer');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(res.body, { panel: 'customer', theme: NAVY_STORED });
    assert.strictEqual(res.headers['cache-control'], 'public, max-age=60');
    assert.strictEqual((await request(app).get('/api/public/appearance/other')).status, 404);
    assert.strictEqual((await request(app).get('/api/public/appearance/__proto__')).status, 404);
    await PlatformAppearance.updateOne({ key: 'platform' }, { $set: { 'customer.sidebarColor': 'red;}' } });
    assert.deepStrictEqual((await request(app).get('/api/public/appearance/customer')).body.theme, DEFAULT);
  });
});
