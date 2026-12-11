/**
 * #515 waitlist: POST /api/public/waitlist (no login) and GET /api/admin/waitlist (staff).
 * In-memory MongoDB.
 */
const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

let app;
const good = { name: 'Test Shop', business: 'Fake Bakery', phone: '98765 43210', email: 'test@example.com', source: 'instagram', source_detail: 'reel', opt_in: true };

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.MFA_ENFORCED = 'false';
  await startTestDb();
  ({ app } = require('../server'));
});
test.after(stopTestDb);
test.beforeEach(() => clearCollections());

test('a valid sign-up is saved with consent wording and time', async () => {
  const r = await request(app).post('/api/public/waitlist').set('Origin', 'https://getnera.in').send(good);
  assert.strictEqual(r.status, 201);
  assert.strictEqual(r.headers['access-control-allow-origin'], 'https://getnera.in');
  const { WaitlistSignups } = require('../models');
  const row = await WaitlistSignups.findOne({}).lean();
  assert.strictEqual(row.phone, '919876543210');
  assert.strictEqual(row.source, 'instagram');
  assert.strictEqual(row.opt_in, true);
  assert.match(row.opt_in_text, /may contact me on WhatsApp/);
  assert.ok(row.opt_in_at instanceof Date);
  assert.strictEqual(row.tenant_id, undefined);
});

test('no tick-box, no source or a bad phone is refused and nothing is saved', async () => {
  for (const bad of [{ opt_in: false }, { opt_in: 'true' }, { source: '' }, { source: 'tv' }, { phone: '12345' }, { name: '' }]) {
    const r = await request(app).post('/api/public/waitlist').send({ ...good, ...bad });
    assert.strictEqual(r.status, 400, JSON.stringify(bad));
    assert.ok(r.body.fields);
  }
  const { WaitlistSignups } = require('../models');
  assert.strictEqual(await WaitlistSignups.countDocuments({}), 0);
});

test('the same phone twice is stored once; the honeypot saves nothing', async () => {
  await request(app).post('/api/public/waitlist').send(good);
  const again = await request(app).post('/api/public/waitlist').send({ ...good, phone: '+919876543210' });
  assert.strictEqual(again.status, 200);
  assert.strictEqual(again.body.already, true);
  const bot = await request(app).post('/api/public/waitlist').send({ ...good, phone: '9123456780', website: 'spam.example' });
  assert.strictEqual(bot.status, 201);
  const { WaitlistSignups } = require('../models');
  assert.strictEqual(await WaitlistSignups.countDocuments({}), 1);
});

test('staff can list sign-ups; a workspace owner and no login cannot', async () => {
  await request(app).post('/api/public/waitlist').send(good);
  const { Users } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const createUser = async (fields) => (await runAsSystem(() => Users.create({ is_active: true, token_version: 0, password_hash: 'x', ...fields }), 'test')).toObject();
  const staff = await createUser({ tenant_id: null, is_platform_staff: true, staff_role: 'ops', email: 'ops@nera.test', name: 'Ops' });
  const owner = await createUser({ tenant_id: 7, role: 'owner', email: 'owner@nera.test', name: 'Owner' });
  const ok = await request(app).get('/api/admin/waitlist').set('Authorization', `Bearer ${makeToken(staff, { mfa: true })}`);
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
  assert.strictEqual(ok.body.total, 1);
  assert.strictEqual(ok.body.signups[0].business, 'Fake Bakery');
  const no = await request(app).get('/api/admin/waitlist').set('Authorization', `Bearer ${makeToken(owner, { mfa: true })}`);
  assert.ok([401, 403].includes(no.status));
  assert.ok([401, 403].includes((await request(app).get('/api/admin/waitlist')).status));
});
