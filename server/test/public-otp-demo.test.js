/**
 * #518 OTP demo: POST /api/public/otp-demo/send and /verify (no login).
 * In-memory MongoDB; the Meta send is replaced by a stub that records the code.
 */
const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections } = require('./setup');

let app;
let sent = [];
let failNext = null;

test.before(async () => {
  Object.assign(process.env, require('./otpLimitsRelaxed')); // #651 limits are tested in otp-limits.test.js
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.MFA_ENFORCED = 'false';
  process.env.OTP_DEMO_ENABLED = 'true';
  process.env.OTP_DEMO_SECRET = 'demo-test-secret';
  process.env.WHATSAPP_OTP_TEMPLATE_APPROVED = 'true';
  process.env.PLATFORM_WA_PHONE_NUMBER_ID = '1336121909591575';
  process.env.PLATFORM_WA_ACCESS_TOKEN = 'test-token';
  await startTestDb();
  const platformInbox = require('../services/platformInbox');
  platformInbox.sendAuthCode = async ({ to, payload }) => {
    if (failNext) { const e = failNext; failNext = null; throw e; }
    sent.push({ to, code: payload.template.components[0].parameters[0].text, template: payload.template.name });
    return { wa_message_id: `wamid.${sent.length}` };
  };
  ({ app } = require('../server'));
});
test.after(stopTestDb);
test.beforeEach(async () => { sent = []; failNext = null; await clearCollections(); });

const send = (body) => request(app).post('/api/public/otp-demo/send').send(body);
const verify = (body) => request(app).post('/api/public/otp-demo/verify').send(body);

test('a visitor gets one code and can verify it; only hashes are stored', async () => {
  const r = await send({ phone: '98765 43210', opt_in: true });
  assert.strictEqual(r.status, 201, JSON.stringify(r.body));
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].to, '919876543210');
  assert.match(sent[0].code, /^\d{6}$/);
  const { OtpDemoSends } = require('../models');
  const row = await OtpDemoSends.findOne({}).lean();
  assert.ok(!JSON.stringify(row).includes('9876543210'), 'raw number stored');
  assert.ok(!JSON.stringify(row).includes(sent[0].code), 'raw code stored');
  assert.strictEqual(row.opt_in, true);
  assert.match(row.opt_in_text, /one verification code/);
  const ok = await verify({ phone: '+91 98765 43210', code: sent[0].code });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.body.verified, true);
  const again = await verify({ phone: '9876543210', code: sent[0].code });
  assert.strictEqual(again.status, 400, 'code is single use');
});

test('one code per number per day', async () => {
  assert.strictEqual((await send({ phone: '9876543210', opt_in: true })).status, 201);
  const second = await send({ phone: '+919876543210', opt_in: true });
  assert.strictEqual(second.status, 429);
  assert.strictEqual(second.body.code, 'ONE_PER_DAY');
  assert.strictEqual(sent.length, 1);
});

test('no tick-box, a non-Indian or bad number, or the honeypot sends nothing', async () => {
  for (const bad of [{ phone: '9876543210' }, { phone: '9876543210', opt_in: 'true' }, { phone: '12345', opt_in: true }, { phone: '+14155550100', opt_in: true }, { phone: '5876543210', opt_in: true }]) {
    const r = await send(bad);
    assert.strictEqual(r.status, 400, JSON.stringify(bad));
  }
  const bot = await send({ phone: '9123456780', opt_in: true, website: 'x' });
  assert.strictEqual(bot.status, 200);
  assert.strictEqual(sent.length, 0);
});

test('five wrong tries lock the code', async () => {
  await send({ phone: '9876543210', opt_in: true });
  const wrong = sent[0].code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) assert.strictEqual((await verify({ phone: '9876543210', code: wrong })).status, 400);
  const right = await verify({ phone: '9876543210', code: sent[0].code });
  assert.strictEqual(right.status, 400);
  assert.strictEqual(right.body.code, 'NO_CODE');
});

test('a Meta refusal gives the day back; the AFRA number is never a sender; off by default', async () => {
  failNext = Object.assign(new Error('Not sent: invalid number'), { refused: true });
  assert.strictEqual((await send({ phone: '9876543210', opt_in: true })).status, 502);
  assert.strictEqual((await send({ phone: '9876543210', opt_in: true })).status, 201);

  process.env.PLATFORM_WA_PHONE_NUMBER_ID = '1437780719414090';
  assert.strictEqual((await send({ phone: '9123456780', opt_in: true })).status, 503);
  process.env.PLATFORM_WA_PHONE_NUMBER_ID = '1336121909591575';
  // Extra blocked sender ids come from OTP_FORBIDDEN_SENDER_IDS (no release needed).
  process.env.OTP_FORBIDDEN_SENDER_IDS = '5555, 1336121909591575';
  assert.strictEqual((await send({ phone: '9123456780', opt_in: true })).status, 503);
  delete process.env.OTP_FORBIDDEN_SENDER_IDS;

  process.env.OTP_DEMO_ENABLED = '';
  assert.strictEqual((await send({ phone: '9123456780', opt_in: true })).status, 503);
  process.env.OTP_DEMO_ENABLED = 'true';
  assert.strictEqual(sent.length, 1);
});
