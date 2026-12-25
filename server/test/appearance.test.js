/**
 * Admin panel Customization: the password lock, the theme settings and the
 * public theme route. Real server.js app on an in-memory MongoDB.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { startTestDb, stopTestDb, makeToken, TEST_JWT_SECRET } = require('./setup');

const PASSWORD = 'Founder-pass-1';
const hash = bcrypt.hashSync(PASSWORD, 4);
let app;

test.before(async () => {
  process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nera-appearance-'));
  Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory' });
  await startTestDb();
  ({ app } = require('../server'));
});
test.after(async () => {
  await stopTestDb();
  fs.rmSync(process.env.UPLOADS_DIR, { recursive: true, force: true });
});

test('Customization', async (t) => {
  const { Users, Tenants, UserSessions, AuditEvents, PlatformAppearance } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { issueAccessToken } = require('../middleware/authMiddleware');
  const sessions = require('../services/sessions');
  const sys = (fn) => runAsSystem(fn, 'test');
  const DEFAULT = { sidebarColor: '#064b4d', noiseEnabled: false, noiseIntensity: 35, noiseSize: 'medium', applyToPage: false, buttonColor: null };
  const NAVY = { sidebarColor: '#14264B', noiseEnabled: true, noiseIntensity: 60, noiseSize: 'fine', applyToPage: true, buttonColor: '#AA3300' };
  const NAVY_STORED = { ...NAVY, sidebarColor: '#14264b', buttonColor: '#aa3300' };

  const LOOK = { size: 'medium', shape: 'square', ratio: 1 };
  const BUNDLED = { logo: null, logo_look: LOOK };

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
    assert.deepStrictEqual(first.body, { customer: { ...DEFAULT, updated_by: null, updated_at: null }, admin: { ...DEFAULT, updated_by: null, updated_at: null }, logos: { customer: BUNDLED, admin: BUNDLED }, effects: { customer: [], admin: [] } });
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
    assert.deepStrictEqual(res.body, { panel: 'customer', theme: NAVY_STORED, ...BUNDLED, effects: [] });
    assert.strictEqual(res.headers['cache-control'], 'public, max-age=60');
    assert.strictEqual((await request(app).get('/api/public/appearance/other')).status, 404);
    assert.strictEqual((await request(app).get('/api/public/appearance/__proto__')).status, 404);
    await PlatformAppearance.updateOne({ key: 'platform' }, { $set: { 'customer.sidebarColor': 'red;}' } });
    assert.deepStrictEqual((await request(app).get('/api/public/appearance/customer')).body.theme, DEFAULT);
  });

  // ── Logo ──
  const sharp = require('sharp');
  const folder = path.join(process.env.UPLOADS_DIR, 'platform');
  const stored = () => (fs.existsSync(folder) ? fs.readdirSync(folder) : []);
  const picture = (width, height, format = 'png') => sharp({ create: { width, height, channels: 3, background: '#cc2200' } }).toFormat(format).toBuffer();
  const sendLogo = (panel, login, unlock, file, { fields = {}, name = 'logo.png', type = 'image/png' } = {}) => {
    const req = request(app).put(`/api/admin/appearance/${panel}/logo`).set('Authorization', `Bearer ${login}`);
    if (unlock) req.set('x-appearance-unlock', unlock);
    for (const [key, value] of Object.entries(fields)) req.field(key, value);
    return file ? req.attach('image', file, { filename: name, contentType: type }) : req;
  };
  const publicOf = async (panel) => (await request(app).get(`/api/public/appearance/${panel}`)).body;

  await t.test('logo: always a new 192px WebP; replacing and removing delete the old file', async () => {
    const { login, unlock } = await seedUnlocked();
    const jpg = await sharp(await picture(600, 300)).withExif({ IFD0: { Copyright: 'secret-note' } }).jpeg().toBuffer();
    // The name and type are ignored.
    const first = await sendLogo('admin', login, unlock, jpg, { name: '../../evil.html', type: 'text/html', fields: { background: '#FFFFFF' } });
    assert.strictEqual(first.status, 200, JSON.stringify(first.body));
    assert.match(first.body.logo, /^\/uploads\/platform\/[a-f0-9]{32}\.webp$/);
    const file = await request(app).get(first.body.logo).buffer(true).parse((res, done) => { const parts = []; res.on('data', (d) => parts.push(d)); res.on('end', () => done(null, Buffer.concat(parts))); });
    assert.deepStrictEqual([file.status, file.headers['content-type'], file.headers['cache-control']], [200, 'image/webp', 'public, max-age=31536000, immutable']);
    const meta = await sharp(file.body).metadata();
    assert.deepStrictEqual([meta.format, meta.width, meta.height, meta.exif], ['webp', 192, 192, undefined]);
    const { data } = await sharp(file.body).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.ok(data[0] > 240 && data[1] > 240, 'white above a wide logo');
    const middle = (96 * 192 + 96) * 3;
    assert.ok(data[middle] > 180 && data[middle + 1] < 60, 'the logo in the middle');

    assert.strictEqual((await publicOf('admin')).logo, first.body.logo);
    assert.strictEqual((await publicOf('customer')).logo, null);
    const second = await sendLogo('admin', login, unlock, await picture(300, 300, 'webp'), { fields: { crop: '{"x":50,"y":50,"width":100,"height":100}', background: 'none' } });
    assert.strictEqual(second.status, 200, JSON.stringify(second.body));
    assert.notStrictEqual(second.body.logo, first.body.logo);
    assert.deepStrictEqual(stored(), [path.basename(second.body.logo)]);
    assert.strictEqual((await sharp(fs.readFileSync(path.join(folder, stored()[0]))).metadata()).width, 100, 'never enlarged');
    assert.strictEqual((await request(app).get(first.body.logo)).status, 404);
    // Saving or resetting the colours leaves the logo alone.
    await call('put', '/admin', login, { unlock, body: NAVY });
    await call('post', '/admin/reset', login, { unlock });
    assert.strictEqual((await publicOf('admin')).logo, second.body.logo);

    assert.strictEqual((await call('delete', '/admin/logo', login, { unlock })).status, 200);
    assert.strictEqual((await publicOf('admin')).logo, null);
    assert.deepStrictEqual(stored(), []);
    assert.strictEqual((await events('APPEARANCE_LOGO_CHANGED')).length, 3);
  });

  await t.test('logo: fake, broken, animated, huge and unknown input is refused; the old one stays', async () => {
    const { login, unlock } = await seedUnlocked();
    const good = (await sendLogo('customer', login, unlock, await picture(200, 200))).body.logo;
    const png = await picture(200, 200);
    const noise = await sharp(require('node:crypto').randomBytes(300 * 300 * 3), { raw: { width: 300, height: 300, channels: 3 } }).jpeg().toBuffer();
    const acTL = Buffer.concat([Buffer.from([0, 0, 0, 8]), Buffer.from('acTL'), Buffer.alloc(12)]);
    const frames = await sharp(Buffer.alloc(20 * 40 * 3).fill(255, 0, 1200), { raw: { width: 20, height: 40, channels: 3, pageHeight: 20 } }).webp({ loop: 0, delay: [100, 100] }).toBuffer();
    assert.strictEqual((await sharp(frames).metadata()).pages, 2, 'the test file is animated');
    const bad = {
      svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><script>alert(1)</script></svg>'),
      gif: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
      html: Buffer.from('<!doctype html><script>alert(1)</script>'),
      'a cut-off jpg': noise.subarray(0, 4000),
      'a png header only': png.subarray(0, 40),
      'animated png': Buffer.concat([png.subarray(0, 33), acTL, png.subarray(33)]),
      'animated webp': frames,
      'too many pixels': await picture(8000, 6000),
      empty: Buffer.alloc(0),
    };
    for (const [name, file] of Object.entries(bad)) {
      const res = await sendLogo('customer', login, unlock, file);
      assert.deepStrictEqual([res.status, res.body.code], [400, 'IMAGE_INVALID'], `${name} ${JSON.stringify(res.body)}`);
    }
    assert.strictEqual((await sendLogo('customer', login, unlock, Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]))).status, 413);
    assert.strictEqual((await sendLogo('customer', login, unlock, null)).status, 400);
    for (const fields of [{ crop: 'x' }, { crop: '{"x":0,"y":0}' }, { crop: '{"x":0,"y":0,"width":"9","height":9}' }, { crop: '{"x":0,"y":0,"size":100}' }, { crop: '{"x":900,"y":900,"width":100,"height":100}' }, { crop: '{"x":0,"y":0,"width":5,"height":5}' }, { crop: '{"x":0,"y":0,"width":200,"height":100}' }, { crop: '{"x":0,"y":0,"width":100,"height":100}', shape: 'wide' }, { crop: '{"x":0,"y":0,"width":180,"height":60}', shape: 'wide' }, { shape: 'round' }, { shape: 'constructor' }, { size: 'huge' }, { size: '' }, { background: 'red' }, { file: '../x' }]) {
      assert.strictEqual((await sendLogo('customer', login, unlock, png, { fields })).status, 400, JSON.stringify(fields));
    }
    assert.strictEqual((await publicOf('customer')).logo, good);
    assert.deepStrictEqual(stored(), [path.basename(good)]);

    // The database fails: the old logo stays in use and no file is left over.
    const real = PlatformAppearance.findOneAndUpdate;
    PlatformAppearance.findOneAndUpdate = () => ({ lean: async () => { throw new Error('database down'); } });
    try {
      assert.strictEqual((await sendLogo('customer', login, unlock, png)).status, 500);
    } finally {
      PlatformAppearance.findOneAndUpdate = real;
    }
    assert.deepStrictEqual(stored(), [path.basename(good)]);
  });

  const pixels = async (res) => sharp(fs.readFileSync(path.join(folder, path.basename(res.body.logo)))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // A red block on an empty canvas.
  const bordered = async (canvas, block, left, top) => sharp({ create: { width: canvas[0], height: canvas[1], channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await picture(...block), left, top }]).png().toBuffer();

  await t.test('logo: size and shape are kept for each panel; the size also without a logo', async () => {
    const { login, unlock } = await seedUnlocked();
    const setSize = (panel, body) => call('put', `/${panel}/logo-size`, login, { unlock, body });
    assert.deepStrictEqual((await setSize('admin', { size: 'large' })).body, { panel: 'admin', logo: null, logo_look: { ...LOOK, size: 'large' } });
    assert.deepStrictEqual((await publicOf('customer')).logo_look, LOOK);
    const wide = await sendLogo('admin', login, unlock, await picture(900, 600), { fields: { shape: 'wide', crop: '{"x":0,"y":0,"width":900,"height":600}' } });
    assert.deepStrictEqual([wide.status, wide.body.logo_look], [200, { size: 'large', shape: 'wide', ratio: 1.5 }]);
    const { info } = await pixels(wide);
    assert.deepStrictEqual([info.width, info.height], [288, 192]);
    // Wider than 2.2 times: the box stops there, with empty space above and below.
    const banner = await sendLogo('admin', login, unlock, await picture(1200, 300), { fields: { shape: 'wide', size: 'small' } });
    assert.deepStrictEqual(banner.body.logo_look, { size: 'small', shape: 'wide', ratio: 2.198 });
    assert.deepStrictEqual((await publicOf('admin')).logo_look, banner.body.logo_look);
    assert.deepStrictEqual((await call('get', '', login, { unlock })).body.logos.admin, { logo: banner.body.logo, logo_look: banner.body.logo_look });
    for (const body of [{}, { size: 'huge' }, { size: 'Large' }, { size: ['large'] }, { size: null }, { size: 'large', shape: 'wide' }, ['large']]) {
      const res = await setSize('admin', body);
      assert.deepStrictEqual([res.status, res.body.code], [400, 'APPEARANCE_INVALID'], JSON.stringify(body));
    }
    assert.strictEqual((await setSize('landing', { size: 'large' })).status, 404);
    assert.strictEqual((await call('put', '/admin/logo-size', login, { body: { size: 'large' } })).body.code, 'APPEARANCE_LOCKED');
    // The bundled logo keeps the chosen size.
    assert.deepStrictEqual((await call('delete', '/admin/logo', login, { unlock })).body.logo_look, { ...LOOK, size: 'small' });
  });

  await t.test('logo: empty transparent borders are removed; a fully transparent image is refused', async () => {
    const { login, unlock } = await seedUnlocked();
    const file = await bordered([1000, 800], [400, 200], 300, 500);
    const whole = await sendLogo('customer', login, unlock, file, { fields: { shape: 'wide' } });
    assert.deepStrictEqual([whole.status, whole.body.logo_look.ratio], [200, 2]);
    const { data, info } = await pixels(whole);
    assert.deepStrictEqual([info.width, info.height], [384, 192]);
    for (const at of [0, info.width - 1, data.length / 4 - 1]) assert.ok(data[at * 4 + 3] > 250, `corner ${at} is filled`);
    // The crop counts from the edge of what is left: this one reaches 100 px above it.
    const crop = await sendLogo('customer', login, unlock, file, { fields: { shape: 'square', crop: '{"x":0,"y":-100,"width":200,"height":200}' } });
    assert.strictEqual(crop.status, 200, JSON.stringify(crop.body));
    const square = await pixels(crop);
    const alphaAt = (y) => square.data[(y * square.info.width + 90) * 4 + 3];
    assert.deepStrictEqual([square.info.width, alphaAt(20) < 5, alphaAt(170) > 250], [192, true, true]);

    const empty = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const refused = await sendLogo('customer', login, unlock, empty);
    assert.deepStrictEqual([refused.status, refused.body.code], [400, 'IMAGE_INVALID']);
    assert.match(refused.body.error, /fully transparent/);
    assert.strictEqual((await publicOf('customer')).logo, crop.body.logo);
  });

  await t.test('logo: one saved before sizes and shapes existed keeps working', async () => {
    const { login, unlock } = await seedUnlocked();
    const file = `${'a'.repeat(32)}.webp`;
    const store = ($set) => PlatformAppearance.updateOne({ key: 'platform' }, { $set }, { upsert: true });
    await store({ admin_logo: { file, updated_by: 1, updated_at: new Date() } });
    const old = { logo: `/uploads/platform/${file}`, logo_look: LOOK };
    const { logo, logo_look: look } = await publicOf('admin');
    assert.deepStrictEqual({ logo, logo_look: look }, old);
    assert.deepStrictEqual((await call('put', '/admin/logo-size', login, { unlock, body: { size: 'small' } })).body, { panel: 'admin', logo: old.logo, logo_look: { ...LOOK, size: 'small' } });
    // A bad row can never reach a page.
    await store({ admin_logo: { file, shape: 'wide', ratio: 99 }, admin_logo_size: 'x;}' });
    assert.deepStrictEqual((await publicOf('admin')).logo_look, LOOK);
  });

  const SNOW = { effect: 'snow', start: '2026-12-20', end: '2026-12-26', intensity: 'medium', enabled: true };
  await t.test('logo and effects: founder only, and only while unlocked', async () => {
    const { login } = await seed();
    const ops = makeToken(await staff('ops'), { mfa: true });
    const png = await picture(64, 64);
    for (const [who, code] of [[ops, undefined], [login, 'APPEARANCE_LOCKED']]) {
      for (const res of [await sendLogo('admin', who, null, png), await call('delete', '/admin/logo', who), await call('put', '/admin/effects', who, { body: { effects: [SNOW] } })]) {
        assert.deepStrictEqual([res.status, res.body.code], [403, code]);
      }
    }
    const { unlock } = await seedUnlocked();
    assert.strictEqual((await request(app).get('/uploads/platform/..%2f..%2fserver.js')).status, 404);
    assert.ok(unlock);
  });

  // ── Seasonal effects ──
  await t.test('effects: checked, sorted, no overlapping dates', async () => {
    const { login, unlock } = await seedUnlocked();
    const put = (effects) => call('put', '/customer/effects', login, { unlock, body: { effects } });
    const FIREWORKS = { ...SNOW, effect: 'fireworks', start: '2026-12-27', end: '2027-01-01' };
    const ok = await put([FIREWORKS, SNOW]);
    assert.deepStrictEqual([ok.status, ok.body.effects], [200, [SNOW, FIREWORKS]]);
    const bad = [
      [{ ...SNOW, effect: 'rain' }], [{ ...SNOW, start: '2026-02-30' }], [{ ...SNOW, end: '2026-12-19' }], [{ ...SNOW, intensity: 'max' }],
      [{ ...SNOW, enabled: 1 }], [{ ...SNOW, css: 'x' }], [null], 'x', [SNOW, { ...FIREWORKS, start: '2026-12-26' }],
    ];
    for (const effects of bad) assert.strictEqual((await put(effects)).status, 400, JSON.stringify(effects));
    assert.deepStrictEqual((await call('get', '', login, { unlock })).body.effects, { customer: [SNOW, FIREWORKS], admin: [] });
    assert.strictEqual((await events('APPEARANCE_EFFECTS_CHANGED')).length, 1);
  });

  await t.test('effects: start and stop at midnight in India', () => {
    const { publicEffects } = require('../services/appearance');
    const at = (time, row = SNOW) => publicEffects([row], Date.parse(time));
    const [row] = at('2026-12-21T00:00:00Z');
    assert.deepStrictEqual(row, { effect: 'snow', intensity: 'medium', starts_at: '2026-12-19T18:30:00.000Z', ends_at: '2026-12-26T18:30:00.000Z' });
    assert.strictEqual(at('2026-12-26T18:29:59.999Z').length, 1);
    assert.strictEqual(at('2026-12-26T18:30:00Z').length, 0);
    assert.strictEqual(at('2026-12-21T00:00:00Z', { ...SNOW, enabled: false }).length, 0);
  });
});
