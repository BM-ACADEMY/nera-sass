/**
 * #651 OTP limits (Kamar, 18 Dec): every limit is a setting and is tested here.
 *   per number 3/hour 5/day, resend 60 s, expiry 5 min, 5 wrong codes then the
 *   number is blocked 30 min, per IP 10/hour 30/day, whole system 500/day then
 *   stop and alert.
 * In-memory MongoDB. The demo route is used for the end-to-end checks; the
 * Meta send is replaced by a stub that records the code.
 */
const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections } = require('./setup');

let app;
let limits;
let sent = [];
let alerts = [];

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.MFA_ENFORCED = 'false';
  process.env.OTP_DEMO_ENABLED = 'true';
  process.env.OTP_DEMO_SECRET = 'demo-test-secret';
  process.env.OTP_DEMO_DAILY_CAP = '100000';
  process.env.WHATSAPP_OTP_TEMPLATE_APPROVED = 'true';
  process.env.PLATFORM_WA_PHONE_NUMBER_ID = '1336121909591575';
  process.env.PLATFORM_WA_ACCESS_TOKEN = 'test-token';
  await startTestDb();
  const platformInbox = require('../services/platformInbox');
  platformInbox.sendAuthCode = async ({ to, payload }) => {
    sent.push({ to, code: payload.template.components[0].parameters[0].text });
    return { wa_message_id: `wamid.${sent.length}` };
  };
  limits = require('../services/otpLimits');
  limits.setAlertHook(async (a) => { alerts.push(a); });
  ({ app } = require('../server'));
});
test.after(stopTestDb);
test.beforeEach(async () => { sent = []; alerts = []; await clearCollections(); limits.clearCache(); });

const T0 = new Date('2026-12-18T06:00:00Z'); // 11:30 India time
const at = (seconds) => new Date(T0.getTime() + seconds * 1000);
const take = (phone, ip, seconds) => limits.take({ phone, ip, now: at(seconds) });
const refusedWith = async (promise, code) => {
  await assert.rejects(promise, (e) => { assert.strictEqual(e.code, code); assert.strictEqual(e.status, 429); return true; });
};

test('defaults are Kamar\'s numbers and each one is a setting', async () => {
  const s = await limits.getSettings({ fresh: true });
  assert.deepStrictEqual({ ...s }, {
    per_phone_hour: 3, per_phone_day: 5, resend_seconds: 60, expiry_minutes: 5, wrong_attempts: 5, block_minutes: 30, per_ip_hour: 10, per_ip_day: 30, system_day: 500,
    api_expiry_minutes: 5, api_max_attempts: 3, api_resend_seconds: 30, api_per_phone_day: 10,
  });
  const changed = await limits.updateSettings({ per_phone_hour: 4, system_day: 800 });
  assert.strictEqual(changed.per_phone_hour, 4);
  assert.strictEqual(changed.system_day, 800);
  await assert.rejects(limits.updateSettings({ per_phone_hour: 0 }), /whole number/);
  await assert.rejects(limits.updateSettings({ nope: 3 }), /Unknown OTP limit/);
  await assert.rejects(limits.updateSettings({ resend_seconds: 1.5 }), /whole number/);
});

test('per phone: 3 codes an hour', async () => {
  await take('919876543210', '1.1.1.1', 0);
  await take('919876543210', '1.1.1.2', 61);
  await take('919876543210', '1.1.1.3', 122);
  await refusedWith(take('919876543210', '1.1.1.4', 183), 'OTP_PHONE_HOUR_LIMIT');
  // A refused send is not counted; after the hour the number may get codes again.
  await take('919876543210', '1.1.1.5', 3601);
});

test('per phone: 5 codes a day', async () => {
  for (const s of [0, 61, 122]) await take('919876543210', null, s);
  await take('919876543210', null, 3700);
  await take('919876543210', null, 3761);
  await refusedWith(take('919876543210', null, 7400), 'OTP_PHONE_DAY_LIMIT');
});

test('resend: 60 seconds before another code to the same number', async () => {
  await take('919876543210', null, 0);
  await assert.rejects(take('919876543210', null, 30), (e) => e.code === 'OTP_RESEND_WAIT' && e.extra.retry_after_seconds === 30);
  await take('919876543210', null, 60);
  // Another number is not affected.
  await take('919811112222', null, 61);
});

test('resend: two parallel requests to one number send only one code', async () => {
  const results = await Promise.allSettled([take('919876543210', null, 0), take('919876543210', null, 0)]);
  assert.strictEqual(results.filter((r) => r.status === 'fulfilled').length, 1);
});

test('expiry: a demo code works for 5 minutes (the setting)', async () => {
  const r = await request(app).post('/api/public/otp-demo/send').send({ phone: '9876543210', opt_in: true });
  assert.strictEqual(r.status, 201, JSON.stringify(r.body));
  assert.strictEqual(r.body.expires_in, 5 * 60);
  await limits.updateSettings({ expiry_minutes: 7 });
  const r2 = await request(app).post('/api/public/otp-demo/send').send({ phone: '9811112222', opt_in: true });
  assert.strictEqual(r2.body.expires_in, 7 * 60);
});

test('expiry and wrong codes: WhatsApp two-step codes use the same limits', async () => {
  const whatsappOtp = require('../services/whatsappOtp');
  const { Users } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const user = (await runAsSystem(() => Users.create({
    email: 'wa@example.com', name: 'WA', password_hash: 'x', is_active: true, token_version: 0, tenant_id: null,
    mfa_whatsapp_enabled: true, mfa_whatsapp_number: '919876543210',
  }))).toObject();
  const out = await whatsappOtp.sendCode(user, 'reauth', { ip: '2.2.2.2' });
  assert.strictEqual(out.expires_minutes, 5);
  assert.strictEqual(out.expires_in, 300);
  // A second code within 60 seconds is refused by the resend limit.
  await assert.rejects(whatsappOtp.sendCode(user, 'reauth', { ip: '2.2.2.2' }), (e) => e.code === 'OTP_RESEND_WAIT' && e.status === 429);
  const wrong = sent.at(-1).code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) assert.strictEqual(await whatsappOtp.verifyCode(user, wrong, 'reauth'), false);
  await assert.rejects(whatsappOtp.verifyCode(user, sent.at(-1).code, 'reauth'), (e) => e.code === 'OTP_NUMBER_BLOCKED');
  whatsappOtp.resetSendCapForTests();
});

test('wrong codes: 5 wrong codes block the number for 30 minutes', async () => {
  const phone = '919876543210';
  for (let i = 0; i < 4; i += 1) assert.strictEqual(await limits.recordWrong(phone, at(i)), false);
  assert.strictEqual(await limits.recordWrong(phone, at(5)), true);
  await refusedWith(take(phone, null, 10), 'OTP_NUMBER_BLOCKED');
  await refusedWith(limits.assertNotBlocked(phone, at(29 * 60)), 'OTP_NUMBER_BLOCKED');
  await limits.assertNotBlocked(phone, at(31 * 60));
  await take(phone, null, 31 * 60);
});

test('wrong codes: a correct code clears the count', async () => {
  const phone = '919876543210';
  for (let i = 0; i < 4; i += 1) await limits.recordWrong(phone, at(i));
  await limits.clearWrong(phone);
  assert.strictEqual(await limits.recordWrong(phone, at(10)), false);
});

test('wrong codes: the demo verify blocks the number after 5 wrong codes', async () => {
  const r = await request(app).post('/api/public/otp-demo/send').send({ phone: '9876543210', opt_in: true });
  assert.strictEqual(r.status, 201);
  const wrong = sent[0].code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) {
    const v = await request(app).post('/api/public/otp-demo/verify').send({ phone: '9876543210', code: wrong });
    assert.strictEqual(v.status, 400);
  }
  const blocked = await request(app).post('/api/public/otp-demo/verify').send({ phone: '9876543210', code: sent[0].code });
  assert.strictEqual(blocked.status, 429);
  assert.strictEqual(blocked.body.code, 'OTP_NUMBER_BLOCKED');
});

test('per IP: 10 codes an hour', async () => {
  for (let i = 0; i < 10; i += 1) await take(`91981111${String(1000 + i)}`, '3.3.3.3', i);
  await refusedWith(take('919822223333', '3.3.3.3', 20), 'OTP_IP_HOUR_LIMIT');
  await take('919822223333', '3.3.3.4', 21);
});

test('per IP: 30 codes a day', async () => {
  await limits.updateSettings({ per_ip_hour: 1000 });
  for (let i = 0; i < 30; i += 1) await take(`91981111${String(1000 + i)}`, '4.4.4.4', i);
  await refusedWith(take('919822223333', '4.4.4.4', 40), 'OTP_IP_DAY_LIMIT');
});

test('per IP: the demo route counts the caller\'s IP', async () => {
  await limits.updateSettings({ per_ip_hour: 2 });
  const send = (phone) => request(app).post('/api/public/otp-demo/send').set('X-Forwarded-For', '5.5.5.5').send({ phone, opt_in: true });
  assert.strictEqual((await send('9876543210')).status, 201);
  assert.strictEqual((await send('9811112222')).status, 201);
  const third = await send('9822223333');
  assert.strictEqual(third.status, 429);
  assert.match(third.body.code, /^OTP_IP_HOUR_LIMIT$|^RATE_LIMIT/);
});

test('whole system: 500 a day, then sending stops and staff are alerted once', async () => {
  await limits.updateSettings({ system_day: 3, per_ip_hour: 1000, per_ip_day: 1000 });
  await take('919811111001', null, 0);
  await take('919811111002', null, 1);
  await take('919811111003', null, 2);
  await refusedWith(take('919811111004', null, 3), 'OTP_SYSTEM_LIMIT');
  await refusedWith(take('919811111005', null, 4), 'OTP_SYSTEM_LIMIT');
  assert.strictEqual(alerts.length, 1, 'one alert a day');
  assert.match(alerts[0].text, /limit of 3 codes/);
  const { OtpSendEvents } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  assert.strictEqual(await runAsSystem(() => OtpSendEvents.countDocuments({})), 3, 'refused sends are not counted');
});

test('only keyed hashes are stored for numbers and IPs', async () => {
  await take('919876543210', '6.6.6.6', 0);
  const { OtpSendEvents } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const row = await runAsSystem(() => OtpSendEvents.findOne({}).lean());
  assert.ok(!JSON.stringify(row).includes('9876543210'));
  assert.ok(!JSON.stringify(row).includes('6.6.6.6'));
});

test('admin: staff read and change the limits without a release', async () => {
  const { makeToken } = require('./setup');
  const { Users } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const founder = (await runAsSystem(() => Users.create({
    email: 'founder@nera.test', name: 'Founder', password_hash: 'x', is_active: true, token_version: 0, tenant_id: null, is_platform_staff: true, staff_role: 'founder',
  }))).toObject();
  const auth = { Authorization: `Bearer ${makeToken(founder, { mfa: true })}` };
  const got = await request(app).get('/api/admin/otp-limits').set(auth);
  assert.strictEqual(got.status, 200, JSON.stringify(got.body));
  assert.strictEqual(got.body.limits.find((l) => l.key === 'system_day').value, 500);
  const put = await request(app).put('/api/admin/otp-limits').set(auth).send({ system_day: 600 });
  assert.strictEqual(put.status, 200, JSON.stringify(put.body));
  assert.strictEqual(put.body.limits.find((l) => l.key === 'system_day').value, 600);
  assert.strictEqual((await limits.getSettings()).system_day, 600);
  const bad = await request(app).put('/api/admin/otp-limits').set(auth).send({ system_day: -1 });
  assert.strictEqual(bad.status, 400);
});

test('Messaging API OTP numbers are their own settings (plan numbers), apart from login', async () => {
  const rules = require('../services/messagingApiRules');
  const s = await limits.getSettings({ fresh: true });
  // Login (Kamar 18 Dec) and API (plan, 19 Dec) differ and stay separate.
  assert.deepStrictEqual([s.wrong_attempts, s.resend_seconds, s.per_phone_day], [5, 60, 5]);
  assert.deepStrictEqual([rules.OTP_TTL_SECONDS, rules.OTP_MAX_ATTEMPTS, rules.OTP_RESEND_SECONDS, rules.OTP_DAILY_LIMIT_PER_NUMBER], [300, 3, 30, 10]);
  await limits.updateSettings({ api_per_phone_day: 12, api_resend_seconds: 45 });
  assert.strictEqual(rules.OTP_DAILY_LIMIT_PER_NUMBER, 12);
  assert.strictEqual(rules.OTP_RESEND_SECONDS, 45);
  assert.strictEqual((await limits.getSettings()).per_phone_day, 5, 'changing the API limit does not touch login');
});

test('the system-cap alert goes to support@getnera.in by default', async () => {
  const notify = require('../services/notify');
  const sentMail = [];
  const orig = notify.send;
  notify.send = async (m) => { sentMail.push(m); };
  delete process.env.OTP_ALERT_EMAIL;
  try {
    await limits.updateSettings({ system_day: 1, per_ip_hour: 1000, per_ip_day: 1000 });
    await take('919811111001', null, 0);
    await refusedWith(take('919811111002', null, 1), 'OTP_SYSTEM_LIMIT');
    assert.strictEqual(sentMail.length, 1);
    assert.strictEqual(sentMail[0].to, 'support@getnera.in');
  } finally {
    notify.send = orig;
  }
});
