/**
 * Admin "Forgot password" by email code: forgot-code -> verify-code -> reset.
 * Real server.js app on an in-memory MongoDB; email goes to the memory outbox.
 */
const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections } = require('./setup');

let app;

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.EMAIL_DELIVERY = 'memory';
  await startTestDb();
  ({ app } = require('../server'));
});

test.after(async () => { await stopTestDb(); });

const NEW_PASSWORD = 'Brand-New-Pass-9';

test('Forgot password by email code', async (t) => {
  const { Users } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const notify = require('../services/notify');
  const sys = (fn) => runAsSystem(fn, 'test');

  async function seed() {
    await clearCollections();
    notify.clearOutbox();
    const make = (fields) => sys(() => Users.create({
      password_hash: bcrypt.hashSync('Original-Pass-1', 4), is_active: true, token_version: 0, ...fields,
    }));
    await make({ tenant_id: null, is_platform_staff: true, staff_role: 'ops', email: 'ops@nera.test', name: 'Ops' });
    await make({ tenant_id: 7, role: 'owner', email: 'owner@shop.test', name: 'Owner' });
  }
  const codeOf = (mail) => (mail.text.match(/password: (\d{6})/) || [])[1];
  const askCode = (email) => request(app).post('/api/auth/password/forgot-code').send({ email });
  const verify = (email, code) => request(app).post('/api/auth/password/verify-code').send({ email, code });
  const resetCode = async (patch) => sys(() => Users.updateOne({ email: 'ops@nera.test' }, { $set: patch }));

  await t.test('F1. Staff get a branded code email; the subject never carries the code', async () => {
    await seed();
    const res = await askCode('OPS@nera.test').expect(200);
    assert.strictEqual(res.body.success, true);
    const mail = notify.outbox()[0];
    assert.strictEqual(mail.to, 'ops@nera.test');
    const code = codeOf(mail);
    assert.match(code, /^\d{6}$/);
    assert.ok(!mail.subject.includes(code));
    assert.ok(mail.html.includes(code) && mail.html.includes('<img') && mail.html.includes('support@getnera.in'));
  });

  await t.test('F2. Unknown emails and customer accounts get the same answer and no email', async () => {
    await seed();
    const staff = await askCode('ops@nera.test');
    notify.clearOutbox();
    const unknown = await askCode('nobody@nera.test').expect(200);
    const customer = await askCode('owner@shop.test').expect(200);
    assert.deepStrictEqual(unknown.body, staff.body);
    assert.deepStrictEqual(customer.body, staff.body);
    assert.strictEqual(notify.outbox().length, 0);
  });

  await t.test('F3. A second request within 60 seconds sends nothing new', async () => {
    await seed();
    await askCode('ops@nera.test');
    await askCode('ops@nera.test').expect(200);
    assert.strictEqual(notify.outbox().length, 1);
  });

  await t.test('F4. Right code gives a token that resets the password once', async () => {
    await seed();
    await askCode('ops@nera.test');
    const code = codeOf(notify.outbox()[0]);
    const ok = await verify('ops@nera.test', code).expect(200);
    assert.ok(ok.body.token);
    await verify('ops@nera.test', code).expect(400);
    await request(app).post('/api/auth/password/reset').send({ token: ok.body.token, password: NEW_PASSWORD }).expect(200);
    await request(app).post('/api/auth/password/reset').send({ token: ok.body.token, password: 'Another-Pass-10' }).expect(410);
    const user = await sys(() => Users.findOne({ email: 'ops@nera.test' }).lean());
    assert.ok(bcrypt.compareSync(NEW_PASSWORD, user.password_hash));
  });

  await t.test('F5. Five wrong codes cancel the code, even the right one then fails', async () => {
    await seed();
    await askCode('ops@nera.test');
    const code = codeOf(notify.outbox()[0]);
    const bad = code === '000000' ? '111111' : '000000';
    let last;
    for (let i = 0; i < 5; i += 1) last = await verify('ops@nera.test', bad).expect(400);
    assert.strictEqual(last.body.attempts_left, 0);
    await verify('ops@nera.test', code).expect(400);
  });

  await t.test('F7. Customer login (audience app) emails customers, never staff, without the word admin', async () => {
    await seed();
    await request(app).post('/api/auth/password/forgot-code').send({ email: 'owner@shop.test', audience: 'app' }).expect(200);
    await request(app).post('/api/auth/password/forgot-code').send({ email: 'ops@nera.test', audience: 'app' }).expect(200);
    assert.deepStrictEqual(notify.outbox().map((m) => m.to), ['owner@shop.test']);
    const mail = notify.outbox()[0];
    assert.ok(!mail.html.includes('admin password'));
    assert.ok(mail.html.includes('email-logo.png'));
    const ok = await verify('owner@shop.test', codeOf(mail)).expect(200);
    await request(app).post('/api/auth/password/reset').send({ token: ok.body.token, password: NEW_PASSWORD }).expect(200);
  });

  await t.test('F8. Emails carry Reply-To when EMAIL_REPLY_TO is set', async () => {
    await seed();
    process.env.EMAIL_REPLY_TO = 'support@getnera.in';
    try {
      await askCode('ops@nera.test');
      assert.strictEqual(notify.outbox()[0].replyTo, 'support@getnera.in');
    } finally { delete process.env.EMAIL_REPLY_TO; }
  });

  await t.test('F6. An expired code fails', async () => {
    await seed();
    await askCode('ops@nera.test');
    const code = codeOf(notify.outbox()[0]);
    await resetCode({ reset_code_expires_at: new Date(Date.now() - 1000) });
    const res = await verify('ops@nera.test', code).expect(400);
    assert.strictEqual(res.body.code, 'INVALID_RESET_CODE');
  });
});
