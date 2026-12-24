/**
 * Embedded Signup (Task 1B): the customer's own token, checked with Meta before
 * anything is stored; a WABA or number the token does not cover is refused.
 * Webhooks signed by either Getnera app pass; others are refused.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

process.env.TOKEN_ENCRYPTION_KEY = process.env.TOKEN_ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
const es = require('../services/embeddedSignup');
const sig = require('../services/metaWebhookSignature');

const ENV = { NERA_ES_APP_ID: '1823481688909030', NERA_ES_APP_SECRET: 'test-secret', NERA_ES_CONFIG_ID: '999' };
const INPUT = { code: 'abc', waba_id: '28853692357597693', phone_number_id: '1342695798933834' };

function fakeMeta({ targetIds = ['28853692357597693'], appId = ENV.NERA_ES_APP_ID, phones = [{ id: '1342695798933834', display_phone_number: '+1 555-674-0157', verified_name: 'Test', status: 'PENDING' }], failRegister = false, failSubscribe = false, scopes = ['whatsapp_business_management', 'whatsapp_business_messaging'], messagingIds = targetIds } = {}) {
  const calls = [];
  return {
    calls,
    async get(url, opts) {
      calls.push(['GET', url.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, '')]);
      if (url.endsWith('/oauth/access_token')) {
        assert.equal(opts.params.client_secret, 'test-secret');
        return { data: { access_token: 'CUSTOMER_TOKEN' } };
      }
      if (url.endsWith('/debug_token')) {
        return { data: { data: { is_valid: true, app_id: appId, granular_scopes: scopes.map((scope) => ({ scope, target_ids: scope === 'whatsapp_business_messaging' ? messagingIds : targetIds })) } } };
      }
      if (url.endsWith('/phone_numbers')) {
        assert.equal(opts.headers.Authorization, 'Bearer CUSTOMER_TOKEN', 'uses the customer token, not the platform one');
        return { data: { data: phones } };
      }
      throw new Error(`unexpected GET ${url}`);
    },
    async post(url, body, opts) {
      calls.push(['POST', url.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, ''), body]);
      assert.equal(opts.headers.Authorization, 'Bearer CUSTOMER_TOKEN');
      if (url.endsWith('/subscribed_apps') && failSubscribe) throw Object.assign(new Error('x'), { response: { data: { error: { message: 'Subscribe refused' } } } });
      if (url.endsWith('/register') && failRegister) throw Object.assign(new Error('x'), { response: { data: { error: { message: 'PIN mismatch' } } } });
      return { data: { success: true } };
    },
  };
}

const free = async () => {};

test('config: off until all three env values are set; never exposes the secret', () => {
  assert.equal(es.signupConfig({}).enabled, false);
  assert.equal(es.signupConfig({ NERA_ES_APP_ID: '1', NERA_ES_CONFIG_ID: '2' }).enabled, false);
  const cfg = es.signupConfig(ENV);
  assert.deepEqual([cfg.enabled, cfg.app_id, cfg.config_id], [true, ENV.NERA_ES_APP_ID, '999']);
  assert.ok(!JSON.stringify(cfg).includes('test-secret'));
});

test('connect: exchanges code, checks token + WABA + number, subscribes, registers; returns what to store', async () => {
  const meta = fakeMeta();
  const out = await es.connectCustomerWaba({ input: INPUT, http: meta, env: ENV, assertAvailable: free, randomPin: () => '123456' });
  assert.deepEqual(meta.calls.map((c) => `${c[0]} ${c[1]}`), [
    'GET /oauth/access_token', 'GET /debug_token', 'GET /28853692357597693/phone_numbers',
    'POST /28853692357597693/subscribed_apps', 'POST /1342695798933834/register',
  ]);
  assert.deepEqual(meta.calls[4][2], { messaging_product: 'whatsapp', pin: '123456' });
  const u = out.update;
  assert.equal(u.phone_number_id, '1342695798933834');
  assert.equal(u.wa_business_id, '28853692357597693');
  assert.equal(u.whatsapp_number, '15556740157');
  assert.equal(u.wa_access_token, 'CUSTOMER_TOKEN');
  assert.equal(u.whatsapp_status, 'verified');
  assert.equal(u.whatsapp_webhook_subscribed, true);
  assert.ok(u.wa_two_step_pin_enc && !u.wa_two_step_pin_enc.includes('123456'), 'PIN stored encrypted');
});

test('connect: already CONNECTED number is not re-registered', async () => {
  const meta = fakeMeta({ phones: [{ id: '1342695798933834', display_phone_number: '15556740157', status: 'CONNECTED' }] });
  const out = await es.connectCustomerWaba({ input: INPUT, http: meta, env: ENV, assertAvailable: free });
  assert.ok(!meta.calls.some((c) => c[1].endsWith('/register')));
  assert.equal(out.update.wa_two_step_pin_enc, null, 'a PIN of another number is never kept');
});

test('connect: refuses a WABA the token does not cover, a token for another app, a number outside the WABA, a taken number', async () => {
  await assert.rejects(es.connectCustomerWaba({ input: INPUT, http: fakeMeta({ targetIds: ['111111'] }), env: ENV, assertAvailable: free }), { code: 'WABA_NOT_GRANTED' });
  await assert.rejects(es.connectCustomerWaba({ input: INPUT, http: fakeMeta({ appId: '42' }), env: ENV, assertAvailable: free }), { code: 'TOKEN_INVALID' });
  await assert.rejects(es.connectCustomerWaba({ input: INPUT, http: fakeMeta({ phones: [{ id: '7777777' }] }), env: ENV, assertAvailable: free }), { code: 'PHONE_NOT_IN_WABA' });
  const taken = async () => { throw Object.assign(new Error('in use'), { code: 'PHONE_NUMBER_IN_USE' }); };
  const meta = fakeMeta();
  await assert.rejects(es.connectCustomerWaba({ input: INPUT, http: meta, env: ENV, assertAvailable: taken }), { code: 'PHONE_NUMBER_IN_USE' });
  assert.ok(!meta.calls.some((c) => c[0] === 'POST'), 'nothing changed at Meta for a taken number');
});

test('connect: bad input and signup off are refused before calling Meta', async () => {
  const meta = fakeMeta();
  await assert.rejects(es.connectCustomerWaba({ input: { ...INPUT, waba_id: 'x' }, http: meta, env: ENV, assertAvailable: free }), { code: 'WABA_MISSING' });
  await assert.rejects(es.connectCustomerWaba({ input: INPUT, http: meta, env: {}, assertAvailable: free }), { code: 'SECURE_SIGNUP_PENDING' });
  assert.equal(meta.calls.length, 0);
});

test('connect: registration failure is saved as pending with the reason, not as verified', async () => {
  const out = await es.connectCustomerWaba({ input: INPUT, http: fakeMeta({ failRegister: true }), env: ENV, assertAvailable: free });
  assert.equal(out.update.whatsapp_status, 'verification_pending');
  assert.match(out.update.whatsapp_verification_error, /PIN mismatch/);
});

test('connect: both WhatsApp permissions are required, for this account', async () => {
  for (const missing of ['whatsapp_business_management', 'whatsapp_business_messaging']) {
    const scopes = ['whatsapp_business_management', 'whatsapp_business_messaging'].filter((s) => s !== missing);
    const meta = fakeMeta({ scopes });
    await assert.rejects(es.connectCustomerWaba({ input: INPUT, http: meta, env: ENV, assertAvailable: free }), { code: 'SCOPE_MISSING' }, missing);
    assert.ok(!meta.calls.some((c) => c[0] === 'POST'));
  }
  await assert.rejects(es.connectCustomerWaba({ input: INPUT, http: fakeMeta({ messagingIds: ['111111'] }), env: ENV, assertAvailable: free }), { code: 'WABA_NOT_GRANTED' });
});

test('connect: a failed webhook subscription is pending with the reason, not verified', async () => {
  const out = await es.connectCustomerWaba({ input: INPUT, http: fakeMeta({ failSubscribe: true }), env: ENV, assertAvailable: free });
  assert.equal(out.update.whatsapp_status, 'verification_pending');
  assert.equal(out.update.whatsapp_verified_at, null);
  assert.equal(out.update.whatsapp_webhook_subscribed, false);
  assert.match(out.update.whatsapp_verification_error, /Subscribe refused/);
});

test('connect: a retry registers with the PIN of the earlier attempt', async () => {
  const meta = fakeMeta();
  await es.connectCustomerWaba({ input: INPUT, http: meta, env: ENV, assertAvailable: free, savedPin: (id) => (id === INPUT.phone_number_id ? '654321' : null), randomPin: () => '000000' });
  assert.equal(meta.calls.find((c) => c[1].endsWith('/register'))[2].pin, '654321');
});

test('webhook signature: either Getnera app secret passes; primary secret still required', () => {
  const body = Buffer.from('{"a":1}');
  const sign = (s) => `sha256=${crypto.createHmac('sha256', s).update(body).digest('hex')}`;
  const run = (header, env) => {
    const saved = { a: process.env.NERA_META_APP_SECRET, b: process.env.NERA_ES_APP_SECRET };
    process.env.NERA_META_APP_SECRET = env.a || ''; process.env.NERA_ES_APP_SECRET = env.b || '';
    let status = 200;
    const res = { status(c) { status = c; return { json() {} }; } };
    sig.requireMetaSignature({ rawBody: body, get: () => header }, res, () => {});
    process.env.NERA_META_APP_SECRET = saved.a || ''; process.env.NERA_ES_APP_SECRET = saved.b || '';
    return status;
  };
  assert.equal(run(sign('old'), { a: 'old', b: 'new' }), 200);
  assert.equal(run(sign('new'), { a: 'old', b: 'new' }), 200);
  assert.equal(run(sign('other'), { a: 'old', b: 'new' }), 401);
  assert.equal(run(sign('new'), { a: '', b: 'new' }), 503, 'fail closed without the primary secret');
});
