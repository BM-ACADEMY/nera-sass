/**
 * Announcement banners: staff rules, unsafe links and images, and who sees
 * them when. Real server.js app on an in-memory MongoDB.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { startTestDb, stopTestDb, makeToken } = require('./setup');

let app;
test.before(async () => {
  process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nera-announce-'));
  Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory' });
  await startTestDb();
  ({ app } = require('../server'));
});
test.after(async () => {
  await stopTestDb();
  fs.rmSync(process.env.UPLOADS_DIR, { recursive: true, force: true });
});

test('Announcements', async (t) => {
  const { Users, Tenants, UserSessions, AuditEvents, Announcements, AnnouncementViews } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { issueAccessToken } = require('../middleware/authMiddleware');
  const sessions = require('../services/sessions');
  const service = require('../services/announcements');
  const images = require('../services/platformImages');
  const { dayOf } = require('../services/indiaDates');
  const sys = (fn) => runAsSystem(fn, 'test');
  const day = (offset) => dayOf(Date.now() + offset * 86400000);
  const picture = (width = 1600, height = 900) => images.sharp({ create: { width, height, channels: 3, background: '#0d9488' } }).jpeg().toBuffer();

  await sys(() => Tenants.create({ id: 1, name: 'Full', status: 'active' }));
  await sys(() => Tenants.create({ id: 2, name: 'Api', status: 'active', workspace_type: 'api_only' }));
  const staffUser = async (role) => makeToken((await sys(() => Users.create({ tenant_id: null, is_platform_staff: true, staff_role: role, email: `${role}@n.test`, name: role, is_active: true, token_version: 0 }))).toObject(), { mfa: true });
  const founder = await staffUser('founder');
  const ops = await staffUser('ops');
  const member = async (tenant, email) => (await runAsTenant(tenant, () => Users.create({ role: 'owner', email, name: email, is_active: true, token_version: 0 }))).toObject();
  const full = await member(1, 'full@n.test');
  const full2 = await member(1, 'full2@n.test');
  const api = await member(2, 'api@n.test');
  const login = async (user) => issueAccessToken(user, { sid: await sessions.createSession(user) });

  const admin = (method, url, body, token = founder) => request(app)[method](`/api/admin/announcements${url}`).set('Authorization', `Bearer ${token}`).send(body);
  const upload = (id, file, token = founder) => request(app).put(`/api/admin/announcements/${id}/image`).set('Authorization', `Bearer ${token}`).attach('image', file, 'x.png');
  const me = (method, url, token, body) => request(app)[method](`/api/announcements${url}`).set('Authorization', `Bearer ${token}`).send(body);
  const current = async (token) => (await me('get', '/current', token)).body.announcement;
  const tell = (event, token, a) => me('post', `/${a.id}/${event}`, token, { version: a.version });
  const reset = () => sys(() => Promise.all([Announcements, AnnouncementViews, AuditEvents].map((m) => m.collection.deleteMany({}))));
  const GOOD = { title: 'Diwali offer', alt: 'Diwali offer: 20% off', link: '/billing', starts_on: day(0), ends_on: day(5), audience: 'all' };
  async function make(changes = {}, { publish = true } = {}) {
    const made = await admin('post', '', { ...GOOD, ...changes });
    assert.strictEqual(made.status, 201, JSON.stringify(made.body));
    const { id } = made.body.announcement;
    assert.strictEqual((await upload(id, await picture())).status, 200);
    if (publish) {
      const res = await admin('post', `/${id}/publish`);
      assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    }
    return id;
  }

  await t.test('only the founder may manage them', async () => {
    await reset();
    const id = await make({}, { publish: false });
    for (const token of [ops, await login(full)]) {
      for (const [method, url] of [['get', ''], ['post', ''], ['patch', `/${id}`], ['post', `/${id}/publish`], ['post', `/${id}/stop`], ['post', `/${id}/show-again`]]) {
        assert.strictEqual((await admin(method, url, {}, token)).status, 403, `${method} ${url}`);
      }
      assert.strictEqual((await upload(id, await picture(), token)).status, 403);
    }
    assert.strictEqual((await request(app).get('/api/admin/announcements')).status, 401);
    assert.strictEqual((await request(app).get('/api/announcements/current')).status, 401);
    assert.strictEqual((await me('get', '/current', founder)).status, 403);
    const list = await admin('get', '');
    assert.strictEqual(list.headers['cache-control'], 'no-store');
    assert.deepStrictEqual([list.body.announcements[0].status, list.body.announcements[0].counts], ['draft', { seen: 0, closed: 0, clicked: 0 }]);
  });

  await t.test('unsafe links, unknown fields and bad values are refused', async () => {
    await reset();
    for (const link of ['javascript:alert(1)', 'JaVaScript:alert(1)', 'data:text/html,x', '//evil.test', '/\\evil.test', '\\\\evil.test', 'http://a.test', 'https:/\\evil.test', 'https://a:b@evil.test', '/a\tb', 'billing', ' //evil.test', 'https:evil.test', 5, {}]) {
      assert.strictEqual((await admin('post', '', { ...GOOD, link })).status, 400, String(link));
    }
    for (const bad of [{ version: 9 }, { published: true }, { image: { small: 'x' } }, { title: '' }, { audience: 'staff' }, { frequency: 'always' }, { max_times: 0 }, { max_times: 1.5 }, { max_times: '3' }, { starts_on: '2026-02-30' }]) {
      assert.strictEqual((await admin('post', '', { ...GOOD, ...bad })).status, 400, JSON.stringify(bad));
    }
    assert.strictEqual(service.cleanLink('https://getnera.in/x?y=1'), 'https://getnera.in/x?y=1');
    assert.strictEqual(service.cleanLink('/billing?tab=a'), '/billing?tab=a');
    assert.strictEqual(service.cleanLink(''), null);
  });

  await t.test('images: re-encoded in two widths; fake, SVG and oversized files refused', async () => {
    await reset();
    const id = await make({}, { publish: false });
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"><script/></svg>');
    assert.strictEqual((await upload(id, svg)).status, 400);
    assert.strictEqual((await upload(id, Buffer.from('not an image at all, only text'))).status, 400);
    assert.strictEqual((await upload(id, Buffer.alloc(images.MAX_BYTES + 1, 1))).status, 413);
    assert.strictEqual((await upload(id, await picture(100, 100))).status, 400);
    const before = (await admin('get', '')).body.announcements[0].image;
    const { image } = (await upload(id, await picture(1000, 500))).body.announcement;
    assert.deepStrictEqual([image.small_width, image.width, image.height], [640, 1000, 500], 'never enlarged');
    assert.strictEqual((await request(app).get(before.small)).status, 404, 'the old files are gone');
    const served = await request(app).get(image.large);
    assert.strictEqual(served.headers['content-type'], 'image/webp');
    assert.match(served.headers['cache-control'], /immutable/);
    // A noisy photo still ends under the target size.
    const noisy = await images.sharp({ create: { width: 2000, height: 1200, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 12 } } }).jpeg({ quality: 70 }).toBuffer();
    const big = (await upload(id, noisy)).body.announcement.image;
    for (const url of [big.small, big.large]) assert.ok(fs.statSync(path.join(images.folder(), path.basename(url))).size <= 150 * 1024, url);
  });

  await t.test('publishing needs an image, alt text and dates; no two at once for the same people', async () => {
    await reset();
    const bare = (await admin('post', '', { title: 'Bare' })).body.announcement.id;
    assert.strictEqual((await admin('post', `/${bare}/publish`)).status, 400);
    const noAlt = await make({ alt: '' }, { publish: false });
    assert.match((await admin('post', `/${noAlt}/publish`)).body.error, /Describe/);
    const past = await make({ starts_on: day(-5), ends_on: day(-1) }, { publish: false });
    assert.strictEqual((await admin('post', `/${past}/publish`)).status, 400);
    const one = await make({ audience: 'full' });
    const two = await make({ audience: 'api_only' });
    const all = await make({ audience: 'all' }, { publish: false });
    const clash = await admin('post', `/${all}/publish`);
    assert.deepStrictEqual([clash.status, clash.body.code], [409, 'ANNOUNCEMENT_OVERLAP']);
    assert.strictEqual((await admin('patch', `/${two}`, { audience: 'full' })).status, 409, 'a running one cannot be moved onto another');
    assert.strictEqual((await admin('patch', `/${all}`, { starts_on: day(6), ends_on: day(8) })).status, 200);
    assert.strictEqual((await admin('post', `/${all}/publish`)).body.announcement.status, 'scheduled');
    assert.strictEqual((await admin('post', `/${one}/publish`)).status, 409, 'already published');
    assert.strictEqual((await admin('post', `/${one}/stop`)).body.announcement.status, 'ended');
    assert.strictEqual((await admin('post', `/${one}/stop`)).status, 409);
    // Two at the same moment: one wins.
    await reset();
    const pair = [await make({ title: 'A' }, { publish: false }), await make({ title: 'B' }, { publish: false })];
    const results = await Promise.all(pair.map((id) => admin('post', `/${id}/publish`)));
    assert.deepStrictEqual(results.map((r) => r.status).sort(), [200, 409]);
    const names = (await sys(() => AuditEvents.find({}, { event: 1 }).lean())).map((e) => e.event);
    assert.ok(names.includes('ANNOUNCEMENT_PUBLISHED') && names.includes('ANNOUNCEMENT_SAVED'));
  });

  await t.test('status and days follow midnight in India', async () => {
    const row = { published: true, starts_on: '2026-11-08', ends_on: '2026-11-09' };
    const at = (iso) => service.statusOf(row, new Date(iso));
    assert.strictEqual(at('2026-11-07T18:29:59Z'), 'scheduled');
    assert.strictEqual(at('2026-11-07T18:30:00Z'), 'live');
    assert.strictEqual(at('2026-11-09T18:29:59Z'), 'live');
    assert.strictEqual(at('2026-11-09T18:30:00Z'), 'ended');
  });

  await t.test('once per login, two tabs, the limit, and a click ends it', async () => {
    await reset();
    await make({ max_times: 2 });
    const first = await login(full);
    const a = await current(first);
    assert.deepStrictEqual(Object.keys(a).sort(), ['alt', 'id', 'image', 'link', 'version'], 'no internal title');
    // Closed before it was seen: nothing to record.
    await tell('closed', first, a);
    assert.ok(await current(first));
    const tabs = await Promise.all([1, 2, 3].map(() => tell('seen', first, a)));
    assert.ok(tabs.every((r) => r.body.show === true));
    assert.strictEqual(await sys(() => AnnouncementViews.countDocuments({})), 1, 'three tabs count once');
    assert.ok(await current(first), 'a refresh before closing shows it again');
    await tell('closed', first, a);
    assert.strictEqual(await current(first), null);
    assert.strictEqual((await tell('seen', first, a)).body.show, false, 'another tab may not open it any more');
    const second = await login(full);
    assert.ok(await current(second));
    await tell('seen', second, a);
    await tell('closed', second, a);
    assert.strictEqual(await current(await login(full)), null, 'the limit of 2 is reached');

    // A click is final, in every login.
    const other = await login(full2);
    await tell('seen', other, a);
    await tell('clicked', other, a);
    assert.strictEqual(await current(other), null);
    assert.strictEqual(await current(await login(full2)), null);
    assert.deepStrictEqual((await admin('get', '')).body.announcements[0].counts, { seen: 2, closed: 1, clicked: 1 }, 'people, not views');

    // Show again to everyone: a new version.
    await admin('post', `/${a.id}/show-again`);
    const again = await current(await login(full2));
    assert.strictEqual(again.version, a.version + 1);
    assert.strictEqual((await tell('seen', other, a)).body.show, false, 'the old version no longer opens');
  });

  await t.test('"once only", older tokens without a session, audience, stop and end', async () => {
    await reset();
    const id = await make({ frequency: 'once', audience: 'full' });
    const token = await login(full);
    const a = await current(token);
    await tell('seen', token, a);
    assert.strictEqual(await current(await login(full)), null, 'seen once, without closing it');
    assert.strictEqual(await current(await login(api)), null, 'not for API-only workspaces');
    const old = makeToken(full2);
    assert.ok(await current(old));
    await tell('seen', old, a);
    await tell('closed', old, a);
    assert.strictEqual(await current(old), null);
    await admin('post', `/${id}/show-again`);
    assert.ok(await current(old));
    await admin('post', `/${id}/stop`);
    assert.strictEqual(await current(old), null);
    for (const body of [{}, { version: '1' }, { version: 1, user_id: 5 }]) assert.strictEqual((await me('post', `/${id}/seen`, old, body)).status, 400);
    assert.strictEqual((await me('post', `/${id}/delete`, old, { version: 1 })).status, 404);
  });
});
