/**
 * N3: plans, subscriptions and the wallet. Real server.js app, in-memory
 * MongoDB, dummy Razorpay keys; the Razorpay API, WhatsApp and the LLM are
 * stubbed, so nothing leaves the test.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { startTestDb, stopTestDb, clearCollections, makeToken, TEST_INTERNAL_KEY } = require('./setup');

const STAFF_PASSWORD = 'Founder-pass-1';
const STAFF_HASH = bcrypt.hashSync(STAFF_PASSWORD, 4);
const KEY_ID = 'rzp_test_dummy_key_id';
const KEY_SECRET = 'test-dummy-razorpay-key-secret';
const WEBHOOK_SECRET = 'test-dummy-razorpay-webhook-secret';
const PROFILE = {
  business_name: 'Sunrise Dental', business_description: 'Family dental clinic', service_area: 'Anna Nagar',
  business_hours: { days: [0, 1, 2, 3, 4, 5, 6], open: '00:00', close: '23:59' }, timezone: 'Asia/Kolkata',
  products_and_services: ['Cleaning'], qualifying_questions: ['Treatment needed?'], conversation_goal: 'book_appointment',
  tone: 'Warm', languages: ['English'], pricing_policy: 'share_listed', after_hours_message: 'Closed', handoff_contacts: 'Front desk',
};

let app;

test.before(async () => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT = 'off';
  process.env.EMAIL_DELIVERY = 'memory';
  process.env.MFA_ENFORCED = 'false';
  process.env.RAZORPAY_KEY_ID = KEY_ID;
  process.env.RAZORPAY_SECRET = KEY_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  delete process.env.BILLING_REQUIRE_PLAN;
  // Top-ups are closed by default (TU1 covers that); the rest of the suite needs them.
  process.env.WALLET_TOPUP_ENABLED = 'true';
  // The N1 per-number send limit (60 a minute) is not what this suite tests;
  // A2 sends over a hundred AI replies in a few seconds.
  process.env.WA_SEND_PER_MINUTE = '100000';
  await startTestDb();
  ({ app } = require('../server'));
});

test.after(async () => {
  await stopTestDb();
});

test('N3: plans, subscriptions and wallet', async (t) => {
  const axios = require('axios');
  const openRouter = require('../services/openrouter');
  const models = require('../models');
  const { Users, Tenants, Clients, Plans, Subscriptions, WalletLedger, BillingOrders, BillingAlerts, BrainProfiles, Leads, Conversations, Messages, AuditEvents } = models;
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const billing = require('../services/billing');
  const notify = require('../services/notify');
  const sys = (fn) => runAsSystem(fn, 'test');
  const bearer = (user) => ({ Authorization: `Bearer ${makeToken(user)}` });
  const service = (tenantId) => ({ 'x-internal-key': TEST_INTERNAL_KEY, 'x-tenant-id': String(tenantId) });

  // Razorpay stand-in: records orders, never calls the network.
  const realCreateOrder = billing.razorpay.gateway.createOrder;
  let gatewayCalls;
  let gatewayFails = false;
  billing.razorpay.gateway.createOrder = async (input) => {
    gatewayCalls.push(input);
    if (gatewayFails) { const err = new Error('socket hang up with secret rzp_live_SHOULD_NOT_LEAK'); throw err; }
    return { id: `order_test_${gatewayCalls.length}`, amount: input.amountPaise, currency: input.currency, status: 'created', receipt: input.receipt };
  };
  const realPost = axios.post;
  const realGenerate = openRouter.models.generateContent;
  let sends;

  t.beforeEach(async () => {
    await clearCollections();
    notify.clearOutbox();
    gatewayCalls = [];
    gatewayFails = false;
    sends = [];
    delete process.env.BILLING_REQUIRE_PLAN;
    // This suite tests the money flow, so online payment is on unless a test turns it off.
    process.env.BILLING_PAYMENTS_ENABLED = 'true';
    await billing.plans.ensureDefaultPlans();
    axios.post = async (url, body) => { sends.push({ url, body }); return { data: { messages: [{ id: `wamid.${sends.length}` }] } }; };
    openRouter.models.generateContent = async () => ({ text: JSON.stringify({ reply: 'Sure, we can help.', handoff: false, handoff_reason: null, lead_updates: {}, opt_out: false }), usage: {} });
  });
  t.after(() => {
    billing.razorpay.gateway.createOrder = realCreateOrder;
    axios.post = realPost;
    openRouter.models.generateContent = realGenerate;
  });

  const createUser = async (fields) => (await sys(() => Users.create({ is_active: true, token_version: 0, password_hash: 'x', ...fields }))).toObject();
  async function workspace(tenantId) {
    const owner = await createUser({ tenant_id: tenantId, role: 'owner', email: `owner${tenantId}@acme.test`, name: `Owner ${tenantId}` });
    await sys(() => Tenants.create({ id: tenantId, name: `Workspace ${tenantId}`, status: 'active', owner_user_id: owner.id, timezone: 'Asia/Kolkata' }));
    const agent = await createUser({ tenant_id: tenantId, role: 'agent', email: `agent${tenantId}@acme.test`, name: 'Agent' });
    const brand = await runAsTenant(tenantId, async () => (await Clients.create({ name: `Brand ${tenantId}`, phone_number_id: `PN${tenantId}`, wa_access_token: 'test-dummy-token' })).toObject());
    return { owner, agent, brand };
  }
  const founder = () => createUser({ tenant_id: null, is_platform_staff: true, staff_role: 'founder', email: 'founder@nera.test', name: 'Founder', password_hash: STAFF_HASH });
  // Saves plan changes the way the admin page does: the version it loaded and the password.
  const changePlan = async (staff, plan, changes) => {
    const list = await request(app).get('/api/admin/billing/plans').set(bearer(staff));
    const { updated_at } = list.body.plans.find((p) => p.id === plan.id);
    return request(app).patch(`/api/admin/billing/plans/${plan.id}`).set(bearer(staff)).send({ changes, updated_at, password: STAFF_PASSWORD });
  };
  const checkoutSignature = (orderId, paymentId) => crypto.createHmac('sha256', KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
  const webhookBody = (orderId, paymentId, amount, extra = {}) => JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: paymentId, order_id: orderId, amount, currency: 'INR', status: 'captured', ...extra } } },
  });
  const signedWebhook = (body, path = '/webhook/razorpay/billing', secret = WEBHOOK_SECRET) => request(app).post(path)
    .set('Content-Type', 'application/json')
    .set('x-razorpay-signature', crypto.createHmac('sha256', secret).update(body).digest('hex'))
    .send(body);
  const balance = (tenantId) => runAsTenant(tenantId, () => billing.wallet.balancePaise());
  const ledgerRows = (tenantId) => runAsTenant(tenantId, () => WalletLedger.find({}).lean());

  // Pays a plan for a workspace the way the browser would: order, then verified checkout.
  async function subscribe(owner, planCode) {
    const created = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'subscription', plan_code: planCode });
    assert.strictEqual(created.status, 201, JSON.stringify(created.body));
    const orderId = created.body.checkout.order_id;
    const paymentId = `pay_${planCode}_${Date.now()}`;
    const verified = await request(app).post('/api/billing/orders/verify').set(bearer(owner))
      .send({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: checkoutSignature(orderId, paymentId) });
    assert.strictEqual(verified.status, 200, JSON.stringify(verified.body));
    return { orderId, paymentId, body: verified.body };
  }
  // Puts money in the wallet the only way money gets in: a signed webhook for a top-up order.
  async function topUp(owner, tenantId, inr) {
    const created = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'wallet_topup', amount_inr: inr });
    assert.strictEqual(created.status, 201, JSON.stringify(created.body));
    const orderId = created.body.checkout.order_id;
    const paymentId = `pay_topup_${tenantId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const res = await signedWebhook(webhookBody(orderId, paymentId, inr * 100));
    assert.strictEqual(res.status, 200);
    return { orderId, paymentId };
  }
  // A workspace with its AI Brain on, a lead and an open chat.
  async function aiWorkspace(tenantId) {
    const ws = await workspace(tenantId);
    const { lead, conversation } = await runAsTenant(tenantId, async () => {
      await BrainProfiles.create({ profile: PROFILE, ai_enabled: true, brain_version: 1, version_type: 'client' });
      const lead = (await Leads.create({ name: 'Ravi', phone: '919876543210', client_id: ws.brand.id, status: 'new', last_inbound_at: new Date() })).toObject();
      const conversation = (await Conversations.create({ lead_id: lead.id, phone: '9876543210', status: 'open' })).toObject();
      return { lead, conversation };
    });
    return { ...ws, lead, conversation };
  }
  const inbound = (tenantId, conversation, content) => runAsTenant(tenantId, async () => (await Messages.create({ conversation_id: conversation.id, direction: 'inbound', content, msg_type: 'text', sent_at: new Date() })).toObject());
  const aiReply = async (tenantId, ws, text) => {
    const msg = await inbound(tenantId, ws.conversation, text);
    return request(app).post('/api/internal/ai/reply').set(service(tenantId)).send({ lead_id: ws.lead.id, message_id: msg.id });
  };
  const tenantOf = (id) => sys(() => Tenants.findOne({ id }).lean());

  // ── Plans ────────────────────────────────────────────────
  await t.test('P1. The three plans come from the plans table, at 799 / 1999 / 3999 rupees, and a price change is read live', async () => {
    const { owner, agent } = await workspace(1);
    const res = await request(app).get('/api/billing/plans').set(bearer(agent));
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(res.body.plans.map((p) => [p.code, p.price_inr]), [['desk', 799], ['whatsapp', 1999], ['complete', 3999]]);
    assert.strictEqual((await request(app).get('/api/billing/plans')).status, 401, 'login required');

    // Platform Admin changes a price in the table; the next order uses it.
    const staff = await founder();
    const desk = res.body.plans[0];
    const patched = await changePlan(staff, desk, { price_inr: 899, ai_replies_month: 250 });
    assert.strictEqual(patched.status, 200, JSON.stringify(patched.body));
    assert.strictEqual(patched.body.plan.price_inr, 899);
    const order = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'subscription', plan_code: 'desk', amount_inr: 1 });
    assert.strictEqual(order.status, 201);
    assert.strictEqual(order.body.checkout.amount, 106082, 'amount comes from the table plus 18% GST, never from the browser');
    assert.strictEqual(gatewayCalls[0].amountPaise, 106082);
    assert.ok(await sys(() => AuditEvents.exists({ event: 'PLAN_UPDATED' })));
    // Seeding again never overwrites an edited price.
    await billing.plans.ensureDefaultPlans();
    assert.strictEqual((await billing.plans.planByCode('desk')).price_inr, 899);
    // Ops staff may look but not change prices.
    const ops = await createUser({ tenant_id: null, is_platform_staff: true, staff_role: 'ops', email: 'ops@nera.test', name: 'Ops' });
    assert.strictEqual((await request(app).patch(`/api/admin/billing/plans/${desk.id}`).set(bearer(ops)).send({ price_inr: 1 })).status, 403);
    assert.strictEqual((await request(app).get('/api/admin/billing/plans').set(bearer(ops))).status, 200);
  });

  // ── Wallet ledger ────────────────────────────────────────
  await t.test('W1. wallet_ledger is append-only, the balance is the sum, and each workspace sees only its own money', async () => {
    await workspace(1);
    await workspace(2);
    await runAsTenant(1, async () => {
      await billing.wallet.credit({ amountPaise: 50000, reason: 'adjustment', referenceType: 'test', referenceId: 'c1' });
      await billing.wallet.debit({ amountPaise: 12500, reason: 'ai_overage', referenceType: 'test', referenceId: 'd1' });
    });
    assert.strictEqual(await balance(1), 37500);
    assert.strictEqual(await balance(2), 0, 'tenant 2 has its own empty wallet');
    assert.strictEqual((await ledgerRows(2)).length, 0);
    const row = (await ledgerRows(1))[0];
    for (const attempt of [
      () => WalletLedger.updateOne({ id: row.id }, { $set: { amount_paise: 1 } }),
      () => WalletLedger.updateMany({}, { $set: { signed_paise: 0 } }),
      () => WalletLedger.findOneAndUpdate({ id: row.id }, { $set: { amount_paise: 1 } }),
      () => WalletLedger.deleteOne({ id: row.id }),
      () => WalletLedger.deleteMany({}),
      () => WalletLedger.findOneAndDelete({ id: row.id }),
      () => WalletLedger.replaceOne({ id: row.id }, { amount_paise: 1 }),
    ]) {
      await assert.rejects(() => runAsTenant(1, attempt), (err) => err.name === 'LedgerImmutableError');
      await assert.rejects(() => sys(attempt), (err) => err.name === 'LedgerImmutableError', 'not even platform code');
    }
    await assert.rejects(() => runAsTenant(1, async () => { const doc = await WalletLedger.findOne({ id: row.id }); doc.amount_paise = 1; await doc.save(); }), (err) => err.name === 'LedgerImmutableError');
    assert.strictEqual(await balance(1), 37500, 'nothing changed');
    // Never below zero; a repeated reference is not applied twice.
    await assert.rejects(() => runAsTenant(1, () => billing.wallet.debit({ amountPaise: 37501, reason: 'extra_seat', referenceType: 'test', referenceId: 'd2' })), (err) => err.code === 'INSUFFICIENT_FUNDS');
    const again = await runAsTenant(1, () => billing.wallet.credit({ amountPaise: 50000, reason: 'adjustment', referenceType: 'test', referenceId: 'c1' }));
    assert.strictEqual(again.duplicate, true);
    assert.strictEqual(await balance(1), 37500);
  });

  // ── Payment switch ───────────────────────────────────────
  await t.test('PO2. BILLING_PAYMENTS_TENANTS opens checkout for the listed workspace only', async () => {
    const test = await workspace(1);
    const other = await workspace(2);
    delete process.env.BILLING_PAYMENTS_ENABLED;
    process.env.BILLING_PAYMENTS_TENANTS = ' 1 , abc,0';
    try {
      const open = await request(app).post('/api/billing/orders').set(bearer(test.owner)).send({ purpose: 'wallet_topup', amount_inr: 500 });
      assert.strictEqual(open.status, 201, JSON.stringify(open.body));
      assert.strictEqual((await request(app).get('/api/billing/summary').set(bearer(test.owner))).body.payments_enabled, true);
      const closed = await request(app).post('/api/billing/orders').set(bearer(other.owner)).send({ purpose: 'wallet_topup', amount_inr: 500 });
      assert.strictEqual(closed.status, 403);
      assert.strictEqual(closed.body.code, 'PAYMENTS_OFF');
      assert.strictEqual((await request(app).get('/api/billing/summary').set(bearer(other.owner))).body.payments_enabled, false);
      process.env.BILLING_PAYMENTS_TENANTS = '';
      assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(test.owner)).send({ purpose: 'wallet_topup', amount_inr: 500 })).status, 403, 'off again once the list is empty');
    } finally {
      delete process.env.BILLING_PAYMENTS_TENANTS;
      process.env.BILLING_PAYMENTS_ENABLED = 'true';
    }
  });

  await t.test('PO1. With BILLING_PAYMENTS_ENABLED off, every order/extras route answers 403 PAYMENTS_OFF; verify, invoices and GST details still work', async () => {
    const ws = await workspace(1);
    await subscribe(ws.owner, 'desk'); // payments on: a plan and a pending order to verify later
    const pending = await request(app).post('/api/billing/orders').set(bearer(ws.owner)).send({ purpose: 'wallet_topup', amount_inr: 2000 });
    assert.strictEqual(pending.status, 201);
    const callsBefore = gatewayCalls.length;
    const balanceBefore = await balance(1);

    for (const value of [undefined, '', 'false', 'TRUE', '1', 'yes', ' true']) {
      if (value === undefined) delete process.env.BILLING_PAYMENTS_ENABLED; else process.env.BILLING_PAYMENTS_ENABLED = value;
      const routes = [
        ['/api/billing/orders', { purpose: 'subscription', plan_code: 'complete' }], // upgrade
        ['/api/billing/orders', { purpose: 'subscription', plan_code: 'desk' }], // renew / buy
        ['/api/billing/orders', { purpose: 'wallet_topup', amount_inr: 500 }],
        ['/api/billing/extras', { kind: 'seat', quantity: 1 }],
        ['/api/billing/extras', { kind: 'number', quantity: 1 }],
      ];
      for (const [path, body] of routes) {
        const res = await request(app).post(path).set(bearer(ws.owner)).send(body);
        assert.strictEqual(res.status, 403, `${path} ${JSON.stringify(body)} with ${JSON.stringify(value)}`);
        assert.strictEqual(res.body.code, 'PAYMENTS_OFF');
        assert.strictEqual(res.body.error, 'Online payment is not open yet. Please contact us to change your plan.');
      }
      const summary = await request(app).get('/api/billing/summary').set(bearer(ws.owner));
      assert.strictEqual(summary.status, 200);
      assert.strictEqual(summary.body.payments_enabled, false);
      assert.strictEqual(summary.body.payments.enabled, false);
      assert.strictEqual(summary.body.payments.key_id, null);
      assert.strictEqual(summary.body.plan.code, 'desk', 'the current plan still shows');
    }
    assert.strictEqual(gatewayCalls.length, callsBefore, 'no Razorpay order was created');
    assert.strictEqual(await balance(1), balanceBefore, 'no wallet charge');

    // A payment started before the switch went off still verifies and still credits via the webhook.
    const orderId = pending.body.checkout.order_id;
    const paymentId = 'pay_after_switch_off';
    const verified = await request(app).post('/api/billing/orders/verify').set(bearer(ws.owner))
      .send({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: checkoutSignature(orderId, paymentId) });
    assert.strictEqual(verified.status, 200, JSON.stringify(verified.body));
    assert.strictEqual((await signedWebhook(webhookBody(orderId, paymentId, 200000))).status, 200);
    assert.strictEqual(await balance(1), balanceBefore + 200000);

    // Invoices and GST details keep working.
    assert.strictEqual((await request(app).get('/api/billing/invoices').set(bearer(ws.owner))).status, 200);
    assert.strictEqual((await request(app).get('/api/billing/invoice-details').set(bearer(ws.owner))).status, 200);
    assert.strictEqual((await request(app).put('/api/billing/invoice-details').set(bearer(ws.owner)).send({ legal_name: 'Acme', gstin: 'BAD' })).status, 400, 'GSTIN still validated');
    assert.strictEqual((await request(app).put('/api/billing/invoice-details').set(bearer(ws.owner)).send({ legal_name: 'Acme', state_code: '33', address: 'Chennai' })).status, 200);
    // Permission is still checked first.
    assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(ws.agent)).send({ purpose: 'wallet_topup', amount_inr: 500 })).status, 403);

    // Back on: the same routes work normally.
    process.env.BILLING_PAYMENTS_ENABLED = 'true';
    const on = await request(app).get('/api/billing/summary').set(bearer(ws.owner));
    assert.strictEqual(on.body.payments_enabled, true);
    assert.strictEqual(on.body.payments.enabled, true);
    assert.strictEqual(on.body.payments.key_id, KEY_ID);
    const upgrade = await request(app).post('/api/billing/orders').set(bearer(ws.owner)).send({ purpose: 'subscription', plan_code: 'complete' });
    assert.strictEqual(upgrade.status, 201, JSON.stringify(upgrade.body));
    const topup = await request(app).post('/api/billing/orders').set(bearer(ws.owner)).send({ purpose: 'wallet_topup', amount_inr: 500 });
    assert.strictEqual(topup.status, 201);
    const seat = await request(app).post('/api/billing/extras').set(bearer(ws.owner)).send({ kind: 'seat', quantity: 1 });
    assert.strictEqual(seat.status, 200, JSON.stringify(seat.body));
    const number = await request(app).post('/api/billing/extras').set(bearer(ws.owner)).send({ kind: 'number', quantity: 1 });
    assert.strictEqual(number.status, 409, 'extra numbers are not sold');
    assert.strictEqual(number.body.code, 'EXTRA_NUMBERS_NOT_SOLD');
    assert.strictEqual(gatewayCalls.length, callsBefore + 2);
  });

  await t.test('TU1. Wallet top-ups stay closed unless WALLET_TOPUP_ENABLED is exactly true; plan payments still work', async () => {
    const ws = await workspace(1);
    process.env.BILLING_PAYMENTS_ENABLED = 'true';
    const callsBefore = gatewayCalls.length;
    try {
      for (const value of [undefined, '', 'false', 'TRUE', '1', ' true']) {
        if (value === undefined) delete process.env.WALLET_TOPUP_ENABLED; else process.env.WALLET_TOPUP_ENABLED = value;
        const res = await request(app).post('/api/billing/orders').set(bearer(ws.owner)).send({ purpose: 'wallet_topup', amount_inr: 500 });
        assert.strictEqual(res.status, 403, `top-up with ${JSON.stringify(value)}`);
        assert.strictEqual(res.body.code, 'TOPUP_OFF');
        assert.strictEqual(res.body.error, 'Adding money to the wallet is not available yet.');
        const summary = await request(app).get('/api/billing/summary').set(bearer(ws.owner));
        assert.strictEqual(summary.body.wallet_topup_enabled, false);
        assert.strictEqual(summary.body.payments_enabled, true, 'plan payments stay open');
      }
      assert.strictEqual(gatewayCalls.length, callsBefore, 'no Razorpay order for a closed top-up');
      const plan = await request(app).post('/api/billing/orders').set(bearer(ws.owner)).send({ purpose: 'subscription', plan_code: 'desk' });
      assert.strictEqual(plan.status, 201, JSON.stringify(plan.body));

      process.env.WALLET_TOPUP_ENABLED = 'true';
      assert.strictEqual((await request(app).get('/api/billing/summary').set(bearer(ws.owner))).body.wallet_topup_enabled, true);
      assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(ws.owner)).send({ purpose: 'wallet_topup', amount_inr: 500 })).status, 201);
    } finally {
      process.env.WALLET_TOPUP_ENABLED = 'true';
    }
  });

  // ── Orders and checkout ──────────────────────────────────
  await t.test('O1. Orders are created on the server by owners/admins only; bad input and gateway failures never leak details', async () => {
    const { owner, agent } = await workspace(1);
    assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(agent)).send({ purpose: 'subscription', plan_code: 'desk' })).status, 403);
    assert.strictEqual((await request(app).post('/api/billing/orders').send({ purpose: 'subscription', plan_code: 'desk' })).status, 401);
    assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'subscription', plan_code: 'platinum' })).status, 400);
    assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'wallet_topup', amount_inr: 5 })).status, 400, 'below the minimum');
    assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'wallet_topup', amount_inr: 100.555 })).status, 400);
    assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'gift' })).status, 400);
    assert.strictEqual(gatewayCalls.length, 0);

    const ok = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'wallet_topup', amount_inr: 500 });
    assert.strictEqual(ok.status, 201);
    assert.strictEqual(ok.body.checkout.amount, 50000);
    assert.strictEqual(ok.body.checkout.key_id, KEY_ID, 'public key id only');
    assert.ok(!JSON.stringify(ok.body).includes(KEY_SECRET));
    const stored = await runAsTenant(1, () => BillingOrders.findOne({ razorpay_order_id: ok.body.checkout.order_id }).lean());
    assert.strictEqual(stored.tenant_id, 1);
    assert.strictEqual(stored.status, 'created');

    gatewayFails = true;
    const failed = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'wallet_topup', amount_inr: 500 });
    assert.ok([500, 502].includes(failed.status), `status ${failed.status}`);
    assert.ok(!JSON.stringify(failed.body).includes('SHOULD_NOT_LEAK'), 'the customer never sees the raw error');
    assert.match(failed.body.error, /try again/i, 'a friendly message instead');
    assert.ok(!JSON.stringify(failed.body).includes('socket'));
  });

  await t.test('O2. Checkout: a bad signature is refused; a good one activates the plan for one month and is audited', async () => {
    const { owner } = await workspace(1);
    const created = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'subscription', plan_code: 'whatsapp' });
    const orderId = created.body.checkout.order_id;
    const bad = await request(app).post('/api/billing/orders/verify').set(bearer(owner))
      .send({ razorpay_order_id: orderId, razorpay_payment_id: 'pay_1', razorpay_signature: 'deadbeef' });
    assert.strictEqual(bad.status, 400);
    assert.strictEqual(bad.body.code, 'SIGNATURE_INVALID');
    assert.strictEqual(await runAsTenant(1, () => Subscriptions.countDocuments({})), 0);

    const before = Date.now();
    const good = await request(app).post('/api/billing/orders/verify').set(bearer(owner))
      .send({ razorpay_order_id: orderId, razorpay_payment_id: 'pay_1', razorpay_signature: checkoutSignature(orderId, 'pay_1') });
    assert.strictEqual(good.status, 200, JSON.stringify(good.body));
    assert.strictEqual(good.body.subscription.plan_code, 'whatsapp');
    assert.strictEqual(good.body.subscription.status, 'active');
    const end = new Date(good.body.subscription.current_period_end).getTime();
    assert.ok(end > before + 27 * 86400000 && end < before + 32 * 86400000, 'about a month');
    assert.strictEqual(good.body.order.status, 'fulfilled');
    assert.ok(await sys(() => AuditEvents.exists({ event: 'SUBSCRIPTION_ACTIVATED', tenant_id: 1 })));

    // Replaying the callback changes nothing; a second verify is idempotent.
    const replay = await request(app).post('/api/billing/orders/verify').set(bearer(owner))
      .send({ razorpay_order_id: orderId, razorpay_payment_id: 'pay_1', razorpay_signature: checkoutSignature(orderId, 'pay_1') });
    assert.strictEqual(replay.status, 200);
    assert.strictEqual(await runAsTenant(1, () => Subscriptions.countDocuments({})), 1);
    const sub = await runAsTenant(1, () => Subscriptions.findOne({}).lean());
    assert.strictEqual(new Date(sub.current_period_end).getTime(), end, 'not extended twice');

    // Summary and /api/tenant reflect the plan.
    const summary = await request(app).get('/api/billing/summary').set(bearer(owner));
    assert.strictEqual(summary.status, 200);
    assert.strictEqual(summary.body.plan.code, 'whatsapp');
    assert.strictEqual(summary.body.ai.allowance, 1000);
    assert.strictEqual(summary.body.seats.limit, 2);
    assert.strictEqual(summary.body.wallet.balance_paise, 0);
    const tenant = await request(app).get('/api/tenant').set(bearer(owner));
    assert.strictEqual(tenant.body.usage.max_users, 2);
    assert.strictEqual(tenant.body.subscription.plan_code, 'whatsapp');
    assert.strictEqual(tenant.body.permissions.manage_billing, true);

    // Another workspace cannot verify this order.
    const other = await workspace(2);
    const foreign = await request(app).post('/api/billing/orders/verify').set(bearer(other.owner))
      .send({ razorpay_order_id: orderId, razorpay_payment_id: 'pay_1', razorpay_signature: checkoutSignature(orderId, 'pay_1') });
    assert.strictEqual(foreign.status, 404);
  });

  await t.test('O3. Renewal of the same plan extends the period; an upgrade keeps the paid period', async () => {
    const { owner } = await workspace(1);
    const first = await subscribe(owner, 'desk');
    const end1 = new Date(first.body.subscription.current_period_end).getTime();
    const second = await subscribe(owner, 'desk');
    const end2 = new Date(second.body.subscription.current_period_end).getTime();
    assert.ok(end2 > end1 + 27 * 86400000, 'a renewal adds a month to the paid period');
    const upgraded = await subscribe(owner, 'complete');
    assert.strictEqual(upgraded.body.subscription.plan_code, 'complete');
    assert.strictEqual(new Date(upgraded.body.subscription.current_period_end).getTime(), end2, 'an upgrade keeps the period already paid for');
    assert.strictEqual(await runAsTenant(1, () => Subscriptions.countDocuments({})), 1, 'one row per workspace');
  });

  // ── Webhook ──────────────────────────────────────────────
  await t.test('H1. The wallet is credited only by a signed webhook, once per payment id, for the right amount and tenant', async () => {
    const { owner } = await workspace(1);
    await workspace(2);
    const created = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'wallet_topup', amount_inr: 1000 });
    const orderId = created.body.checkout.order_id;

    // The checkout callback alone puts no money in the wallet.
    const verified = await request(app).post('/api/billing/orders/verify').set(bearer(owner))
      .send({ razorpay_order_id: orderId, razorpay_payment_id: 'pay_w1', razorpay_signature: checkoutSignature(orderId, 'pay_w1') });
    assert.strictEqual(verified.status, 200);
    assert.strictEqual(verified.body.wallet_credit_pending, true);
    assert.strictEqual(await balance(1), 0);

    // Unsigned or wrongly signed: refused, no credit.
    const body = webhookBody(orderId, 'pay_w1', 100000);
    assert.strictEqual((await request(app).post('/webhook/razorpay/billing').set('Content-Type', 'application/json').send(body)).status, 401);
    assert.strictEqual((await signedWebhook(body, '/webhook/razorpay/billing', 'wrong-secret')).status, 401);
    assert.strictEqual(await balance(1), 0);

    // Wrong amount: ignored.
    await signedWebhook(webhookBody(orderId, 'pay_w1', 1000));
    assert.strictEqual(await balance(1), 0);

    // Signed and correct: credited once, however often Razorpay retries.
    assert.strictEqual((await signedWebhook(body)).status, 200);
    assert.strictEqual(await balance(1), 100000);
    await signedWebhook(body);
    await signedWebhook(body);
    assert.strictEqual(await balance(1), 100000);
    assert.strictEqual((await ledgerRows(1)).length, 1);
    assert.strictEqual((await ledgerRows(1))[0].reference_id, 'pay_w1');
    assert.strictEqual(await balance(2), 0, 'the other workspace got nothing');
    const order = await runAsTenant(1, () => BillingOrders.findOne({ razorpay_order_id: orderId }).lean());
    assert.strictEqual(order.status, 'fulfilled');
    assert.strictEqual(order.fulfilled_by, 'webhook');
    assert.ok(await sys(() => AuditEvents.exists({ event: 'PAYMENT_VERIFIED', tenant_id: 1 })));

    // A webhook naming an unknown order, or carrying tenant notes, does nothing.
    await signedWebhook(webhookBody('order_unknown', 'pay_x', 100000, { notes: { tenant_id: '1' } }));
    assert.strictEqual(await balance(1), 100000);

    // The older /webhook/razorpay address forwards billing payments too.
    const second = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'wallet_topup', amount_inr: 200 });
    await signedWebhook(webhookBody(second.body.checkout.order_id, 'pay_w2', 20000), '/webhook/razorpay');
    await new Promise((resolve) => setTimeout(resolve, 150)); // that route answers before it works
    assert.strictEqual(await balance(1), 120000);
  });

  await t.test('H2. A plan payment that only reaches the webhook still activates, once', async () => {
    const { owner } = await workspace(1);
    const created = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'subscription', plan_code: 'desk' });
    const orderId = created.body.checkout.order_id;
    await signedWebhook(webhookBody(orderId, 'pay_s1', 94282)); // ₹799 + 18% GST
    await signedWebhook(webhookBody(orderId, 'pay_s1', 94282));
    const sub = await runAsTenant(1, () => Subscriptions.findOne({}).lean());
    assert.strictEqual(sub.plan_code, 'desk');
    assert.strictEqual(sub.status, 'active');
    const end = new Date(sub.current_period_end).getTime();
    assert.ok(end < Date.now() + 32 * 86400000, 'one month, not two');
    assert.strictEqual(await balance(1), 0, 'a plan payment is not wallet money');
  });

  // ── AI replies: allowance, wallet, blocking, warnings ────
  await t.test('A1. AI replies stop when the plan allowance is used and the wallet is empty; the owner is told once', async () => {
    const ws = await aiWorkspace(1);
    const staff = await founder();
    const desk = await billing.plans.planByCode('desk');
    await changePlan(staff, desk, { ai_replies_month: 2 });
    await subscribe(ws.owner, 'desk');

    assert.strictEqual((await aiReply(1, ws, 'one')).body.sent, true);
    assert.strictEqual((await aiReply(1, ws, 'two')).body.sent, true);
    const blocked = await aiReply(1, ws, 'three');
    assert.strictEqual(blocked.body.sent, false, JSON.stringify(blocked.body));
    assert.match(blocked.body.reason, /wallet is empty/);
    assert.strictEqual(sends.length, 2, 'the third reply never reached WhatsApp');
    assert.strictEqual((await runAsTenant(1, () => Leads.findOne({ id: ws.lead.id }).lean())).needs_human, true, 'the team is told to take over');

    const alerts = await runAsTenant(1, () => BillingAlerts.find({}).sort({ id: 1 }).lean());
    assert.deepStrictEqual(alerts.map((a) => a.kind), ['ai_allowance_low', 'ai_blocked']);
    const mails = notify.outbox();
    assert.strictEqual(mails.filter((m) => m.to === ws.owner.email && /paused/.test(m.subject)).length, 1);
    await aiReply(1, ws, 'four');
    assert.strictEqual((await runAsTenant(1, () => BillingAlerts.countDocuments({ kind: 'ai_blocked' }))), 1, 'told once per period');

    const summary = await request(app).get('/api/billing/summary').set(bearer(ws.owner));
    assert.strictEqual(summary.body.ai.allowed, false);
    assert.strictEqual(summary.body.ai.used, 2);
    assert.strictEqual(summary.body.ai.left, 0);
  });

  await t.test('A2. With money in the wallet, overage replies go out and are debited per reply; 20 percent warnings fire once', async () => {
    const ws = await aiWorkspace(1);
    const staff = await founder();
    const desk = await billing.plans.planByCode('desk');
    // 10 replies included, then ₹1 each from the wallet.
    await changePlan(staff, desk, { ai_replies_month: 10, ai_overage_price_paise: 100 });
    await subscribe(ws.owner, 'desk');
    await topUp(ws.owner, 1, 100); // ₹100 = 10,000 paise... minimum top-up is ₹100
    assert.strictEqual(await balance(1), 10000);

    for (let i = 1; i <= 10; i += 1) assert.strictEqual((await aiReply(1, ws, `q${i}`)).body.sent, true, `reply ${i}`);
    assert.strictEqual(await balance(1), 10000, 'included replies are free');
    const lowAllowance = await runAsTenant(1, () => BillingAlerts.find({ kind: 'ai_allowance_low' }).lean());
    assert.strictEqual(lowAllowance.length, 1, 'warned once when 20 percent was left');
    assert.ok(notify.outbox().some((m) => m.to === ws.owner.email && /running low/.test(m.subject)));

    assert.strictEqual((await aiReply(1, ws, 'overage 1')).body.sent, true);
    assert.strictEqual(await balance(1), 9900, 'one rupee per overage reply');
    const debit = (await ledgerRows(1)).find((r) => r.reason === 'ai_overage');
    assert.strictEqual(debit.direction, 'debit');
    assert.strictEqual(debit.reference_type, 'message');
    assert.strictEqual(debit.tenant_id, 1);

    // Spend down to the 20 percent line: 79 more replies leave ₹20.
    for (let i = 0; i < 79; i += 1) { const r = await aiReply(1, ws, `o${i}`); assert.strictEqual(r.body.sent, true, `overage reply ${i}: ${JSON.stringify(r.body)}`); }
    assert.strictEqual(await balance(1), 2000);
    assert.strictEqual(await runAsTenant(1, () => BillingAlerts.countDocuments({ kind: 'wallet_low' })), 1);
    for (let i = 0; i < 20; i += 1) assert.strictEqual((await aiReply(1, ws, `z${i}`)).body.sent, true);
    assert.strictEqual(await balance(1), 0);
    assert.strictEqual(await runAsTenant(1, () => BillingAlerts.countDocuments({ kind: 'wallet_low' })), 1, 'still one wallet warning for this top-up');
    const empty = await aiReply(1, ws, 'no money');
    assert.strictEqual(empty.body.sent, false);
    assert.strictEqual(await balance(1), 0, 'never negative');
    // A fresh top-up turns the AI back on.
    await topUp(ws.owner, 1, 100);
    assert.strictEqual((await aiReply(1, ws, 'back')).body.sent, true);
    assert.strictEqual(await balance(1), 9900);
  });

  await t.test('A3. The older n8n reply route shares the allowance: 402 when blocked, debited when overage', async () => {
    const ws = await aiWorkspace(1);
    const staff = await founder();
    const desk = await billing.plans.planByCode('desk');
    await changePlan(staff, desk, { ai_replies_month: 1, ai_overage_price_paise: 500 });
    await subscribe(ws.owner, 'desk');
    const send = () => request(app).post('/api/internal/send-reply').set(service(1)).send({ lead_id: ws.lead.id, message: 'Hello from WF1' });
    assert.strictEqual((await send()).status, 200);
    const blocked = await send();
    assert.strictEqual(blocked.status, 402);
    assert.strictEqual(blocked.body.code, 'WALLET_EMPTY');
    assert.strictEqual(sends.length, 1);
    await topUp(ws.owner, 1, 100);
    assert.strictEqual((await send()).status, 200);
    assert.strictEqual(await balance(1), 9500);
  });

  await t.test('A5. A plan period longer than a month resets the AI allowance every month from the plan start; one-month plans are unchanged', async () => {
    const pm = billing.aiAllowance.planMonthStart;
    const start = new Date('2026-11-21T06:02:39Z');
    assert.strictEqual(pm(start, new Date('2026-11-30T00:00:00Z')).toISOString(), start.toISOString());
    assert.strictEqual(pm(start, new Date('2026-12-21T06:02:38Z')).toISOString(), start.toISOString(), 'one second before the month ends');
    assert.strictEqual(pm(start, new Date('2026-12-21T06:02:39Z')).toISOString(), '2026-12-21T06:02:39.000Z');
    assert.strictEqual(pm(start, new Date('2027-03-20T00:00:00Z')).toISOString(), '2027-02-21T06:02:39.000Z');
    const endOfMonth = new Date('2027-01-31T10:00:00Z');
    assert.strictEqual(pm(endOfMonth, new Date('2027-03-01T00:00:00Z')).toISOString(), '2027-02-28T10:00:00.000Z', 'clamped to a short month');
    assert.strictEqual(pm(endOfMonth, new Date('2027-04-01T00:00:00Z')).toISOString(), '2027-03-31T10:00:00.000Z', 'and back to the 31st');

    const ws = await aiWorkspace(1);
    await subscribe(ws.owner, 'desk');
    const tenant = await tenantOf(1);
    const setPeriod = (from, to) => runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { current_period_start: new Date(from), current_period_end: new Date(to), status: 'active' } }));
    const aiSent = (when) => runAsTenant(1, () => Messages.create({ conversation_id: ws.conversation.id, direction: 'outbound', is_ai: true, content: 'reply', msg_type: 'text', sent_at: new Date(when) }));
    const check = (when) => runAsTenant(1, () => billing.aiAllowance.check(tenant, new Date(when)));

    // A four-month staff grant from 10 Jan: three replies in January, one in February.
    await setPeriod('2026-01-10T00:00:00Z', '2026-05-10T00:00:00Z');
    for (const when of ['2026-01-15T00:00:00Z', '2026-01-20T00:00:00Z', '2026-01-25T00:00:00Z', '2026-02-12T00:00:00Z']) await aiSent(when);
    const feb = await check('2026-02-20T00:00:00Z');
    assert.strictEqual(feb.source, 'plan');
    assert.strictEqual(feb.period_start.toISOString(), '2026-02-10T00:00:00.000Z');
    assert.strictEqual(feb.used, 1, 'January replies no longer count in February');
    assert.strictEqual(feb.left, Math.max(feb.allowance - 1, 0));

    // A paid one-month plan counts from its own start, as before.
    await setPeriod('2026-02-12T00:00:00Z', '2026-03-12T00:00:00Z');
    const paid = await check('2026-03-01T00:00:00Z');
    assert.strictEqual(paid.period_start.toISOString(), '2026-02-12T00:00:00.000Z');
    assert.strictEqual(paid.used, 1);
  });

  await t.test('A4. No plan: existing workspaces keep working (legacy quota or no limit) unless BILLING_REQUIRE_PLAN=true', async () => {
    const ws = await aiWorkspace(1);
    assert.strictEqual((await aiReply(1, ws, 'hi')).body.sent, true, 'launch day: no plan, no block');
    assert.strictEqual(await runAsTenant(1, () => WalletLedger.countDocuments({})), 0, 'nothing charged');

    process.env.BILLING_REQUIRE_PLAN = 'true';
    const noPlan = await aiReply(1, ws, 'hi again');
    assert.strictEqual(noPlan.body.sent, false);
    assert.match(noPlan.body.reason, /no active plan/);
    assert.strictEqual(await runAsTenant(1, () => BillingAlerts.countDocuments({ kind: 'ai_blocked' })), 1);
    const relay = await request(app).post('/api/internal/send-reply').set(service(1)).send({ lead_id: ws.lead.id, message: 'WF1' });
    assert.strictEqual(relay.status, 402);
    assert.strictEqual(relay.body.code, 'NO_ACTIVE_PLAN');
    assert.strictEqual((await request(app).post('/api/internal/send-reply').set(service(1)).send({ lead_id: 999999, message: 'WF1' })).status, 404, 'an unknown lead is still 404');
    delete process.env.BILLING_REQUIRE_PLAN;
    assert.strictEqual((await aiReply(1, ws, 'and back')).body.sent, true);

    const legacy = await aiWorkspace(2);
    await sys(() => Tenants.updateOne({ id: 2 }, { $set: { ai_reply_quota_month: 1 } }));
    const wsLegacy = { ...legacy };
    assert.strictEqual((await aiReply(2, wsLegacy, 'a')).body.sent, true);
    const over = await aiReply(2, wsLegacy, 'b');
    assert.strictEqual(over.body.sent, false);
    assert.match(over.body.reason, /limit reached for this month/);
  });

  // ── Extras and seats ─────────────────────────────────────
  await t.test('E1. Extra seats are paid from the wallet and raise the limit; without money they are refused; extra numbers are not sold', async () => {
    const ws = await workspace(1);
    await subscribe(ws.owner, 'desk'); // 1 seat, 1 number, ₹299 / ₹499 extras
    assert.strictEqual((await request(app).get('/api/tenant').set(bearer(ws.owner))).body.usage.max_users, 1);
    const invite = () => request(app).post('/api/team/invitations').set(bearer(ws.owner)).send({ email: 'second@acme.test', role: 'agent', name: 'Second' });
    const refused = await invite();
    assert.strictEqual(refused.status, 409);
    assert.match(refused.body.error, /one login/);

    const broke = await request(app).post('/api/billing/extras').set(bearer(ws.owner)).send({ kind: 'seat', quantity: 1 });
    assert.strictEqual(broke.status, 402);
    assert.strictEqual(broke.body.code, 'INSUFFICIENT_FUNDS');
    assert.ok(!/stack|Error:/.test(JSON.stringify(broke.body)));

    await topUp(ws.owner, 1, 2000);
    // The workspace already has two logins (owner and agent) on a 1-seat plan.
    const seat = await request(app).post('/api/billing/extras').set(bearer(ws.owner)).send({ kind: 'seat', quantity: 1 });
    assert.strictEqual(seat.status, 200, JSON.stringify(seat.body));
    assert.strictEqual(seat.body.subscription.extra_seats, 1);
    assert.strictEqual(seat.body.balance_paise, 200000 - 29900);
    assert.strictEqual((await request(app).get('/api/tenant').set(bearer(ws.owner))).body.usage.max_users, 2);
    const full = await invite();
    assert.strictEqual(full.status, 409);
    assert.match(full.body.error, /all 2 of its seats/);
    const second = await request(app).post('/api/billing/extras').set(bearer(ws.owner)).send({ kind: 'seat', quantity: 1 });
    assert.strictEqual(second.body.subscription.extra_seats, 2);
    assert.strictEqual((await request(app).get('/api/tenant').set(bearer(ws.owner))).body.usage.max_users, 3);
    const accepted = await invite();
    assert.strictEqual(accepted.status, 201, JSON.stringify(accepted.body));
    const third = await request(app).post('/api/team/invitations').set(bearer(ws.owner)).send({ email: 'third@acme.test', role: 'agent' });
    assert.strictEqual(third.status, 409);
    assert.match(third.body.error, /all 3 of its seats/);

    const number = await request(app).post('/api/billing/extras').set(bearer(ws.owner)).send({ kind: 'number', quantity: 1 });
    assert.strictEqual(number.status, 409);
    assert.strictEqual(number.body.code, 'EXTRA_NUMBERS_NOT_SOLD');
    assert.strictEqual(await balance(1), 200000 - 2 * 29900, 'nothing was charged');
    const summary = await request(app).get('/api/billing/summary').set(bearer(ws.owner));
    assert.strictEqual(summary.body.numbers.limit, 1);
    assert.strictEqual((await request(app).post('/api/billing/extras').set(bearer(ws.agent)).send({ kind: 'seat' })).status, 403);
    assert.strictEqual((await request(app).post('/api/billing/extras').set(bearer(ws.owner)).send({ kind: 'car' })).status, 400);
    // The wallet never paid Meta: only AI and seats appear in the ledger.
    const reasons = new Set((await ledgerRows(1)).map((r) => r.reason));
    assert.deepStrictEqual([...reasons].sort(), ['extra_seat', 'topup']);
  });

  await t.test("S1. Staff can grant plans to two workspaces; each subscription gets its own id", async () => {
    await workspace(1);
    await workspace(2);
    const staff = await founder();
    for (const id of [1, 2]) {
      const grant = await request(app).post(`/api/admin/tenants/${id}/billing/grant`).set(bearer(staff)).send({ plan_code: "desk", note: "Invited pilot" });
      assert.strictEqual(grant.status, 200, JSON.stringify(grant.body));
    }
    const rows = await sys(() => Subscriptions.find({}, { _id: 0, id: 1, tenant_id: 1 }).lean());
    assert.strictEqual(rows.length, 2);
    assert.ok(rows.every((r) => Number.isInteger(r.id)), JSON.stringify(rows));
    assert.notStrictEqual(rows[0].id, rows[1].id);
  });

  await t.test('G1. Plan orders add 18% GST on top and record the split; wallet top-ups carry none', async () => {
    const { owner } = await workspace(1);
    const plan = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'subscription', plan_code: 'whatsapp' });
    assert.strictEqual(plan.status, 201);
    assert.strictEqual(plan.body.order.base_paise, 199900);
    assert.strictEqual(plan.body.order.gst_paise, 35982);
    assert.strictEqual(plan.body.order.amount_paise, 235882);
    assert.strictEqual(plan.body.checkout.amount, 235882);
    const topup = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'wallet_topup', amount_inr: 500 });
    assert.strictEqual(topup.body.order.gst_paise, 0);
    assert.strictEqual(topup.body.checkout.amount, 50000);
    const plans = await request(app).get('/api/billing/plans').set(bearer(owner));
    assert.strictEqual(plans.body.plans[0].total_paise, 94282);
  });

  await t.test('U1. An upgrade pays the difference for the days left (plus GST) and keeps the period; a downgrade waits for renewal', async () => {
    const { owner } = await workspace(1);
    const first = await subscribe(owner, 'whatsapp');
    const end = new Date(first.body.subscription.current_period_end).getTime();
    const down = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'subscription', plan_code: 'desk' });
    assert.strictEqual(down.status, 409);
    assert.strictEqual(down.body.code, 'DOWNGRADE_AT_RENEWAL');
    const up = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'subscription', plan_code: 'complete' });
    assert.strictEqual(up.status, 201, JSON.stringify(up.body));
    assert.strictEqual(up.body.order.upgrade, true);
    // Just paid for the month, so nearly all of it is credit: base is a little over 399900 - 199900.
    assert.ok(up.body.order.base_paise >= 200000 && up.body.order.base_paise < 205000, `base ${up.body.order.base_paise}`);
    assert.strictEqual(up.body.order.gst_paise, Math.round(up.body.order.base_paise * 0.18));
    assert.strictEqual(up.body.order.amount_paise, up.body.order.base_paise + up.body.order.gst_paise);
    const orderId = up.body.checkout.order_id;
    await signedWebhook(webhookBody(orderId, 'pay_up1', up.body.order.amount_paise));
    const sub = await runAsTenant(1, () => Subscriptions.findOne({}).lean());
    assert.strictEqual(sub.plan_code, 'complete');
    assert.strictEqual(new Date(sub.current_period_end).getTime(), end, 'the paid period did not move');
  });

  await t.test('AP1. A Messaging API plan is paid with Razorpay: refused while the API is off, 18% GST, 30 days, renewal adds days, invoiced, lapses', async () => {
    const { owner, agent } = await workspace(51);
    const usage = () => request(app).get('/api/api-keys/usage').set(bearer(owner));

    const off = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'api_plan', plan_code: 'growth' });
    assert.strictEqual(off.status, 409);
    assert.strictEqual(off.body.code, 'MESSAGING_API_NOT_ENABLED');
    assert.strictEqual(gatewayCalls.length, 0);

    await sys(() => Tenants.updateOne({ id: 51 }, { $set: { messaging_api: { enabled: true, approved_phone_number_ids: ['111111111111111'], api_plan: null } } }));
    assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'api_plan', plan_code: 'huge' })).status, 400);
    assert.strictEqual((await request(app).post('/api/billing/orders').set(bearer(agent)).send({ purpose: 'api_plan', plan_code: 'growth' })).status, 403);
    const before = await usage();
    assert.strictEqual(before.body.payments.can_pay, true);
    assert.strictEqual(before.body.plan, null);

    const pay = async (code) => {
      const created = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'api_plan', plan_code: code });
      assert.strictEqual(created.status, 201, JSON.stringify(created.body));
      const orderId = created.body.checkout.order_id;
      const paymentId = `pay_api_${code}_${Math.random().toString(36).slice(2, 8)}`;
      const verified = await request(app).post('/api/billing/orders/verify').set(bearer(owner))
        .send({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: checkoutSignature(orderId, paymentId) });
      assert.strictEqual(verified.status, 200, JSON.stringify(verified.body));
      return { created: created.body, verified: verified.body, orderId, paymentId };
    };

    const first = await pay('growth');
    assert.strictEqual(first.created.order.amount_paise, 94282); // 799 + 18% GST
    assert.strictEqual(first.created.order.gst_paise, 14382);
    assert.strictEqual(first.verified.api_plan.api_plan, 'growth');
    assert.match(first.verified.message, /API plan is active until/);
    const until1 = new Date(first.verified.api_plan.api_plan_until).getTime();
    assert.ok(Math.abs(until1 - (Date.now() + 30 * 86400000)) < 60000);
    const after = await usage();
    assert.strictEqual(after.body.plan.code, 'growth');
    assert.ok(after.body.plan_until);

    // The webhook for the same payment changes nothing more.
    assert.strictEqual((await signedWebhook(webhookBody(first.orderId, first.paymentId, 94282))).status, 200);
    const again = await pay('growth');
    assert.strictEqual(new Date(again.verified.api_plan.api_plan_until).getTime(), until1 + 30 * 86400000);

    const invoices = await request(app).get('/api/billing/invoices').set(bearer(owner));
    assert.strictEqual(invoices.body.invoices.length, 2); // before the upgrade below
    const inv = await runAsTenant(51, () => models.Invoices.findOne({}).lean());
    assert.match(inv.lines[0].description, /Growth API plan: Getnera Messaging API \(30 days\)/);

    // Upgrade while Growth runs (about 60 days left): pays the Scale-Growth difference for that time, end date kept.
    const untilBefore = new Date((await usage()).body.plan_until).getTime();
    const up = await pay('scale');
    const expected = Math.round((199900 - 79900) * ((untilBefore - Date.now()) / (30 * 86400000)));
    assert.ok(Math.abs(up.created.order.base_paise - expected) < 50, `${up.created.order.base_paise} vs ${expected}`);
    assert.strictEqual(up.created.order.upgrade, true);
    assert.strictEqual(new Date(up.verified.api_plan.api_plan_until).getTime(), untilBefore);
    assert.strictEqual((await usage()).body.plan.code, 'scale');
    // Downgrade waits for the end of the paid plan.
    const down = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'api_plan', plan_code: 'starter' });
    assert.strictEqual(down.status, 409);
    assert.strictEqual(down.body.code, 'DOWNGRADE_AT_RENEWAL');
    const upInvoice = await runAsTenant(51, () => models.Invoices.findOne({ billing_order_id: up.created.order.id }).lean());
    assert.match(upInvoice.lines[0].description, /^Upgrade to Scale API plan: Getnera Messaging API \(pro rata/);

    // Pure quote: 15 days left on Growth -> Scale costs half the difference; staff plans (no end) pay full price.
    const quote = billing.orders.apiPlanQuote({ settings: { api_plan: 'growth', api_plan_until: new Date(Date.now() + 15 * 86400000) }, next: { code: 'scale', price_inr: 1999 } });
    assert.ok(Math.abs(quote.base_paise - 60000) < 5);
    const staff = billing.orders.apiPlanQuote({ settings: { api_plan: 'growth', api_plan_until: null }, next: { code: 'starter', price_inr: 299 } });
    assert.deepStrictEqual([staff.downgrade, staff.upgrade, staff.base_paise], [false, false, 29900]);

    // A paid plan lapses at its end date.
    await sys(() => Tenants.updateOne({ id: 51 }, { $set: { 'messaging_api.api_plan_until': new Date(Date.now() - 1000) } }));
    assert.strictEqual((await usage()).body.plan, null);
  });

  await t.test('R1. A refund or dispute on a plan payment is recorded for staff and changes nothing; staff make good with extra days', async () => {
    const ws = await workspace(1);
    const paid = await subscribe(ws.owner, 'desk');
    const end = new Date(paid.body.subscription.current_period_end).getTime();
    const refundEvent = JSON.stringify({ event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_1', payment_id: paid.paymentId, amount: 94282, status: 'processed' } } } });
    const res = await signedWebhook(refundEvent);
    assert.strictEqual(res.status, 200);
    assert.ok(await sys(() => AuditEvents.exists({ event: 'PAYMENT_REFUND_NOTED', tenant_id: 1 })));
    assert.strictEqual((await runAsTenant(1, () => Subscriptions.findOne({}).lean())).status, 'active');
    assert.strictEqual(await balance(1), 0);

    const staff = await founder();
    assert.strictEqual((await request(app).post('/api/admin/tenants/1/billing/extend').set(bearer(staff)).send({ days: 5 })).status, 400, 'a note is required');
    const extended = await request(app).post('/api/admin/tenants/1/billing/extend').set(bearer(staff)).send({ days: 5, note: 'Service issue, made good' });
    assert.strictEqual(extended.status, 200, JSON.stringify(extended.body));
    const after = new Date((await runAsTenant(1, () => Subscriptions.findOne({}).lean())).current_period_end).getTime();
    assert.strictEqual(after, end + 5 * 86400000);
    assert.ok(await sys(() => AuditEvents.exists({ event: 'SUBSCRIPTION_EXTENDED', tenant_id: 1 })));
    assert.strictEqual((await request(app).post('/api/admin/tenants/1/billing/extend').set(bearer(ws.owner)).send({ days: 5, note: 'nope nope' })).status, 403);
  });

  await t.test('I1. A paid plan gets one numbered GST invoice: CGST+SGST in Puducherry, IGST elsewhere; wallet top-ups get none', async () => {
    const a = await workspace(1);
    const paid = await subscribe(a.owner, 'desk');
    // Fulfilling twice does not issue a second invoice.
    await signedWebhook(webhookBody(paid.orderId, paid.paymentId, 94282));
    const list = await request(app).get('/api/billing/invoices').set(bearer(a.owner));
    assert.strictEqual(list.status, 200);
    assert.strictEqual(list.body.invoices.length, 1);
    assert.match(list.body.invoices[0].invoice_number, /^AV\/\d{2}-\d{2}\/0001$/);
    assert.strictEqual(list.body.invoices[0].total_paise, 94282);
    const page = await request(app).get(`/api/billing/invoices/${list.body.invoices[0].id}`).set(bearer(a.owner));
    assert.strictEqual(page.status, 200);
    assert.strictEqual(page.headers['cache-control'], 'no-store', 'the invoice page is never cached');
    assert.strictEqual(page.headers['x-content-type-options'], 'nosniff');
    assert.strictEqual(page.headers['referrer-policy'], 'no-referrer');
    assert.match(page.headers['content-security-policy'], /default-src 'none'/);
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.ok(!/<script/i.test(page.text), 'the page needs no script, so the CSP allows none');
    assert.match(page.text, /AFRA VENTURES PRIVATE LIMITED/);
    assert.match(page.text, /34ABGCA7083D1ZS/);
    assert.match(page.text, /CGST @ 9%/);
    assert.match(page.text, /SGST @ 9%/);
    await topUp(a.owner, 1, 500);
    assert.strictEqual((await request(app).get('/api/billing/invoices').set(bearer(a.owner))).body.invoices.length, 1, 'a top-up is not invoiced');

    // A workspace in another state pays IGST; the other workspace cannot see invoice 1.
    const b = await workspace(2);
    const bad = await request(app).put('/api/billing/invoice-details').set(bearer(b.owner)).send({ legal_name: 'Chennai Dental', gstin: 'BAD' });
    assert.strictEqual(bad.status, 400);
    const saved = await request(app).put('/api/billing/invoice-details').set(bearer(b.owner)).send({ legal_name: 'Chennai Dental', state_code: '33', address: 'Anna Nagar, Chennai' });
    assert.strictEqual(saved.status, 200, JSON.stringify(saved.body));
    await subscribe(b.owner, 'desk');
    const listB = await request(app).get('/api/billing/invoices').set(bearer(b.owner));
    assert.strictEqual(listB.body.invoices.length, 1);
    const pageB = await request(app).get(`/api/billing/invoices/${listB.body.invoices[0].id}`).set(bearer(b.owner));
    assert.match(pageB.text, /IGST @ 18%/);
    assert.ok(!/CGST/.test(pageB.text));
    assert.match(pageB.text, /Chennai Dental/);
    assert.notStrictEqual(listB.body.invoices[0].invoice_number, list.body.invoices[0].invoice_number);
    assert.strictEqual((await request(app).get(`/api/billing/invoices/${list.body.invoices[0].id}`).set(bearer(b.owner))).status, 404, 'tenant isolation');
  });

  // ── Invoices: issued at fulfil, retried, numbered without gaps ──
  const invoiceRows = () => sys(() => models.Invoices.find({}, { _id: 0 }).sort({ seq: 1 }).lean());
  // Creates a plan order through the API; returns the Razorpay order id and a unique payment id.
  async function planOrder(owner, planCode = 'desk') {
    const created = await request(app).post('/api/billing/orders').set(bearer(owner)).send({ purpose: 'subscription', plan_code: planCode });
    assert.strictEqual(created.status, 201, JSON.stringify(created.body));
    const orderId = created.body.checkout.order_id;
    return { orderId, paymentId: `pay_${orderId}`, amount: created.body.order.amount_paise };
  }
  const verifyOrder = (owner, { orderId, paymentId }) => request(app).post('/api/billing/orders/verify').set(bearer(owner))
    .send({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: checkoutSignature(orderId, paymentId) });
  // Pays a plan while invoicing is broken, as if the server died between fulfilment and the invoice.
  async function subscribeWithoutInvoice(owner) {
    const original = billing.invoices.ensureForOrder;
    billing.invoices.ensureForOrder = async () => { throw new Error('crash between fulfil and invoice'); };
    try { return await subscribe(owner, 'desk'); } finally { billing.invoices.ensureForOrder = original; }
  }

  await t.test('I2. The invoice is issued in the same flow that fulfils the payment', async () => {
    const ws = await workspace(1);
    const paid = await subscribe(ws.owner, 'desk');
    const rows = await invoiceRows();
    assert.strictEqual(rows.length, 1, 'issued by the checkout call itself, before any invoice list is opened');
    const order = await runAsTenant(1, () => BillingOrders.findOne({ razorpay_order_id: paid.orderId }).lean());
    assert.strictEqual(rows[0].billing_order_id, order.id);
    assert.match(rows[0].invoice_number, /^AV\/\d{2}-\d{2}\/0001$/);
    assert.strictEqual(rows[0].seq, 1);
    assert.strictEqual(rows[0].series, rows[0].invoice_number.slice(0, -5));
    assert.strictEqual(rows[0].tenant_id, 1);
  });

  await t.test('I3. The retry job issues an invoice that a fulfilled payment is missing', async () => {
    const ws = await workspace(1);
    await subscribeWithoutInvoice(ws.owner);
    assert.strictEqual((await invoiceRows()).length, 0);
    assert.strictEqual((await runAsTenant(1, () => BillingOrders.findOne({ purpose: 'subscription' }).lean())).status, 'fulfilled');
    const result = await billing.invoices.issueMissing();
    assert.deepStrictEqual(result, { issued: 1, failed: 0 });
    const rows = await invoiceRows();
    assert.strictEqual(rows.length, 1);
    assert.match(rows[0].invoice_number, /\/0001$/);
    assert.strictEqual(rows[0].tenant_id, 1);
    const list = await request(app).get('/api/billing/invoices').set(bearer(ws.owner));
    assert.strictEqual(list.body.invoices.length, 1);
    assert.deepStrictEqual(await billing.invoices.issueMissing(), { issued: 0, failed: 0 }, 'nothing left to do');
  });

  await t.test('I4. Retry job twice at once and alongside a repeated fulfil still gives one invoice per payment', async () => {
    const a = await workspace(1);
    const b = await workspace(2);
    const paidA = await subscribeWithoutInvoice(a.owner);
    await subscribeWithoutInvoice(b.owner);
    const orderA = await runAsTenant(1, () => BillingOrders.findOne({ razorpay_order_id: paidA.orderId }).lean());
    await Promise.all([
      billing.invoices.issueMissing(),
      billing.invoices.issueMissing(),
      runAsTenant(1, () => billing.orders.fulfil(orderA, { paymentId: paidA.paymentId, source: 'webhook' })),
      signedWebhook(webhookBody(paidA.orderId, paidA.paymentId, orderA.amount_paise)),
      runAsTenant(1, () => billing.invoices.ensureForOrder(orderA)),
    ]);
    const rows = await invoiceRows();
    assert.strictEqual(rows.length, 2, JSON.stringify(rows.map((r) => [r.billing_order_id, r.invoice_number])));
    assert.deepStrictEqual(rows.map((r) => r.seq), [1, 2]);
    assert.strictEqual(new Set(rows.map((r) => r.billing_order_id)).size, 2);
    assert.ok(rows.every((r) => typeof r.invoice_number === 'string'));
    assert.deepStrictEqual(await billing.invoices.issueMissing(), { issued: 0, failed: 0 });
  });

  await t.test('I5. Invoice numbers are consecutive: a failed numbering uses up no number, and parallel payments share the series', async () => {
    const ws = [];
    for (let id = 1; id <= 5; id += 1) ws.push(await workspace(id));
    // Workspace 1: numbering fails once after the row was claimed.
    const realUpdateOne = models.Invoices.updateOne;
    let failNumbering = true;
    models.Invoices.updateOne = function patched(filter, update, ...rest) {
      if (failNumbering && update?.$set?.invoice_number) { failNumbering = false; return Promise.reject(new Error('disk full')); }
      return realUpdateOne.call(this, filter, update, ...rest);
    };
    try {
      assert.strictEqual((await verifyOrder(ws[0].owner, await planOrder(ws[0].owner))).status, 200, 'the payment still goes through');
    } finally { models.Invoices.updateOne = realUpdateOne; }
    const pending = await invoiceRows();
    assert.strictEqual(pending.length, 1);
    assert.strictEqual(pending[0].invoice_number, null, 'claimed, not numbered');
    assert.strictEqual((await request(app).get('/api/billing/invoices').set(bearer(ws[0].owner))).body.invoices.length, 0, 'an unnumbered row is not shown');

    // Workspace 2 pays next and takes 0001: the failure used up nothing.
    assert.strictEqual((await verifyOrder(ws[1].owner, await planOrder(ws[1].owner))).status, 200);
    // The retry job numbers workspace 1 next.
    assert.deepStrictEqual(await billing.invoices.issueMissing(), { issued: 1, failed: 0 });
    // Workspaces 3 to 5 pay at the same moment.
    const orders = [];
    for (const w of ws.slice(2)) orders.push(await planOrder(w.owner));
    const results = await Promise.all(ws.slice(2).map((w, i) => verifyOrder(w.owner, orders[i])));
    for (const res of results) assert.strictEqual(res.status, 200, JSON.stringify(res.body));

    const rows = await invoiceRows();
    assert.strictEqual(rows.length, 5);
    assert.deepStrictEqual(rows.map((r) => r.seq), [1, 2, 3, 4, 5]);
    assert.deepStrictEqual(rows.map((r) => r.invoice_number.slice(-4)), ['0001', '0002', '0003', '0004', '0005']);
    assert.strictEqual(new Set(rows.map((r) => r.series)).size, 1);
    assert.deepStrictEqual(rows.slice(0, 2).map((r) => r.tenant_id), [2, 1]);
    for (let i = 1; i < rows.length; i += 1) assert.ok(new Date(rows[i].issued_at) >= new Date(rows[i - 1].issued_at), 'dates follow numbers');
  });

  await t.test('E2. If adding the extra fails after the wallet was charged, the wallet is refunded', async () => {
    const ws = await workspace(1);
    await subscribe(ws.owner, 'desk');
    await topUp(ws.owner, 1, 2000);
    const original = billing.subscriptions.addExtras;
    billing.subscriptions.addExtras = async () => null;
    try {
      const res = await request(app).post('/api/billing/extras').set(bearer(ws.owner)).send({ kind: 'seat', quantity: 1 });
      assert.strictEqual(res.status, 500);
      assert.strictEqual(res.body.code, 'EXTRAS_FAILED');
    } finally { billing.subscriptions.addExtras = original; }
    assert.strictEqual(await balance(1), 200000, 'the wallet got its money back');
    const rows = await ledgerRows(1);
    assert.ok(rows.some((r) => r.reason === 'refund' && r.reference_type === 'extra_undo'));
  });

  await t.test('E3. A billing error in the old /webhook/razorpay address answers 500 so Razorpay retries', async () => {
    const original = billing.orders.handleWebhook;
    billing.orders.handleWebhook = async () => { throw new Error('database down'); };
    try {
      const res = await signedWebhook(webhookBody('order_x', 'pay_retry', 10000), '/webhook/razorpay');
      assert.strictEqual(res.status, 500);
    } finally { billing.orders.handleWebhook = original; }
  });

  // ── Expiry, staff tools, isolation ───────────────────────
  await t.test('X1. A lapsed period expires (nothing deleted) and the AI then needs a plan; staff can grant and adjust, audited', async () => {
    const ws = await aiWorkspace(1);
    await subscribe(ws.owner, 'desk');
    await runAsTenant(1, () => Subscriptions.updateOne({}, { $set: { current_period_end: new Date(Date.now() - 1000) } }));
    const result = await billing.orders.expireLapsed();
    assert.strictEqual(result.expired, 1);
    assert.strictEqual((await runAsTenant(1, () => Subscriptions.findOne({}).lean())).status, 'expired');
    assert.strictEqual(await runAsTenant(1, () => BillingAlerts.countDocuments({ kind: 'plan_expired' })), 1, 'the owner is told');
    process.env.BILLING_REQUIRE_PLAN = 'true';
    assert.strictEqual((await aiReply(1, ws, 'hi')).body.sent, false, 'an expired plan is no plan');
    const summary = await request(app).get('/api/billing/summary').set(bearer(ws.owner));
    assert.strictEqual(summary.body.subscription.status, 'expired');
    assert.strictEqual(summary.body.ai.allowed, false);

    const staff = await founder();
    const grant = await request(app).post('/api/admin/tenants/1/billing/grant').set(bearer(staff)).send({ plan_code: 'complete', note: 'Paid by bank transfer' });
    assert.strictEqual(grant.status, 200, JSON.stringify(grant.body));
    assert.strictEqual(grant.body.subscription.plan_code, 'complete');
    assert.strictEqual((await aiReply(1, ws, 'hi')).body.sent, true);
    delete process.env.BILLING_REQUIRE_PLAN;

    assert.strictEqual((await request(app).post('/api/admin/tenants/1/billing/wallet/adjust').set(bearer(staff)).send({ amount_inr: 50 })).status, 400, 'a note is required');
    const adjust = await request(app).post('/api/admin/tenants/1/billing/wallet/adjust').set(bearer(staff)).send({ amount_inr: 50, note: 'Goodwill credit' });
    assert.strictEqual(adjust.status, 200);
    assert.strictEqual(adjust.body.balance_paise, 5000);
    assert.ok(await sys(() => AuditEvents.exists({ event: 'WALLET_ADJUSTED', tenant_id: 1 })));
    const view = await request(app).get('/api/admin/tenants/1/billing').set(bearer(staff));
    assert.strictEqual(view.status, 200);
    assert.strictEqual(view.body.wallet.balance_paise, 5000);
    assert.strictEqual(view.body.ledger[0].reason, 'adjustment');
    // Customers cannot reach the staff tools.
    assert.strictEqual((await request(app).post('/api/admin/tenants/1/billing/wallet/adjust').set(bearer(ws.owner)).send({ amount_inr: 50, note: 'x' })).status, 403);
  });

  await t.test('I1. Isolation: ledger, orders, alerts and summary never cross workspaces', async () => {
    const a = await workspace(1);
    const b = await workspace(2);
    await subscribe(a.owner, 'complete');
    await topUp(a.owner, 1, 500);
    const bSummary = await request(app).get('/api/billing/summary').set(bearer(b.owner));
    assert.strictEqual(bSummary.body.wallet.balance_paise, 0);
    assert.strictEqual(bSummary.body.subscription, null);
    assert.strictEqual(bSummary.body.plan, null);
    assert.deepStrictEqual((await request(app).get('/api/billing/wallet/ledger').set(bearer(b.owner))).body.entries, []);
    assert.deepStrictEqual((await request(app).get('/api/billing/orders').set(bearer(b.owner))).body.orders, []);
    const aLedger = await request(app).get('/api/billing/wallet/ledger').set(bearer(a.owner));
    assert.strictEqual(aLedger.body.balance_paise, 50000);
    assert.strictEqual(aLedger.body.entries.length, 1);
    assert.ok(!JSON.stringify(aLedger.body).includes('tenant_id'), 'internal ids stay inside');
    // Raw collections carry the tenant on every row.
    const rows = await sys(() => Promise.all([WalletLedger.find({}).lean(), BillingOrders.find({}).lean(), Subscriptions.find({}).lean()]));
    for (const row of rows.flat()) assert.strictEqual(row.tenant_id, 1);
    // Without a context, billing collections fail closed.
    await assert.rejects(() => WalletLedger.find({}), (err) => err.name === 'TenantContextError');
    await assert.rejects(() => Subscriptions.find({}), (err) => err.name === 'TenantContextError');
  });
  // ── Free trial (#526) ────────────────────────────────────
  const DAY = 24 * 60 * 60 * 1000;
  const startTrial = (staff, id, body = { note: 'Demo call trial' }) => request(app).post(`/api/admin/tenants/${id}/billing/trial`).set(bearer(staff)).send(body);
  const fakeAiReplies = (tenantId, ws, n) => runAsTenant(tenantId, () => Messages.insertMany(Array.from({ length: n }, () => ({ conversation_id: ws.conversation.id, direction: 'outbound', is_ai: true, content: 'ai', msg_type: 'text', sent_at: new Date() }))));

  await t.test('T1. Staff starts a 7-day Complete trial once: note required, audited, second time refused, permission needed', async () => {
    const ws = await workspace(1);
    const staff = await founder();
    assert.strictEqual((await startTrial(staff, 1, {})).status, 400, 'a note is required');
    const ops = await createUser({ tenant_id: null, is_platform_staff: true, staff_role: 'ops', email: 'ops@nera.test', name: 'Ops' });
    assert.strictEqual((await startTrial(ops, 1)).status, 403);
    assert.strictEqual((await startTrial(ws.owner, 1)).status, 403);
    const before = Date.now();
    const res = await startTrial(staff, 1);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    const sub = res.body.subscription;
    assert.strictEqual(sub.plan_code, 'complete');
    assert.strictEqual(sub.trial, true);
    assert.strictEqual(sub.ai_reply_cap, 50);
    assert.strictEqual(sub.days_left, 7);
    await runAsTenant(1, async () => {
      assert.equal(await billing.subscriptions.extendDays({ days: 1 }), null);
      await assert.rejects(billing.orders.buyExtra({ kind: 'seat' }), { code: 'TRIAL_EXTRAS_DISABLED' });
    });
    const length = new Date(sub.current_period_end) - new Date(sub.current_period_start);
    assert.strictEqual(length, 7 * DAY, 'exactly 7 days');
    assert.ok(new Date(sub.current_period_start).getTime() >= before);
    assert.ok((await tenantOf(1)).trial_used_at, 'durable marker on the tenant');
    assert.ok(await sys(() => AuditEvents.exists({ event: 'SUBSCRIPTION_TRIAL_STARTED', tenant_id: 1 })));
    const again = await startTrial(staff, 1);
    assert.strictEqual(again.status, 409);
    assert.strictEqual(again.body.code, 'TRIAL_ALREADY_USED');
    // Still refused after the trial row is gone (marker lives on the tenant).
    await runAsTenant(1, () => Subscriptions.deleteMany({}));
    assert.strictEqual((await startTrial(staff, 1)).body.code, 'TRIAL_ALREADY_USED');
    const summary = await request(app).get('/api/billing/summary').set(bearer(ws.owner));
    assert.strictEqual(summary.body.subscription, null);
    const view = await request(app).get('/api/admin/tenants/1/billing').set(bearer(staff));
    assert.ok(view.body.trial_used_at);
  });

  await t.test('T2. A workspace with a live paid plan cannot start a trial', async () => {
    const { owner } = await workspace(1);
    await subscribe(owner, 'desk');
    const staff = await founder();
    const res = await startTrial(staff, 1);
    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.code, 'PLAN_ALREADY_ACTIVE');
    assert.strictEqual((await tenantOf(1)).trial_used_at ?? null, null, 'a refused trial does not use up the trial');
  });

  await t.test('T3. Trial AI replies stop at 50 with a clear reason and the wallet is never charged', async () => {
    const ws = await aiWorkspace(1);
    await topUp(ws.owner, 1, 500);
    const staff = await founder();
    assert.strictEqual((await startTrial(staff, 1)).status, 200);
    await fakeAiReplies(1, ws, 49);
    const fiftieth = await aiReply(1, ws, 'hi');
    assert.strictEqual(fiftieth.body.sent, true, JSON.stringify(fiftieth.body));
    const summary = await request(app).get('/api/billing/summary').set(bearer(ws.owner));
    assert.strictEqual(summary.body.ai.trial, true);
    assert.strictEqual(summary.body.ai.allowance, 50);
    assert.strictEqual(summary.body.ai.used, 50);
    assert.strictEqual(summary.body.ai.allowed, false);
    assert.match(summary.body.ai.reason, /free trial includes 50 AI replies/);
    const fiftyFirst = await aiReply(1, ws, 'hello again');
    assert.strictEqual(fiftyFirst.body.sent, false, '51st reply refused');
    // The AI Brain path uses the same gate.
    const gate = await runAsTenant(1, () => billing.aiAllowance.check({ id: 1 }));
    assert.strictEqual(gate.allowed, false);
    assert.strictEqual(gate.code, 'TRIAL_CAP_REACHED');
    assert.strictEqual(gate.charge_paise, 0);
    assert.strictEqual(await balance(1), 50000, 'the wallet was never charged');
    assert.ok(!(await ledgerRows(1)).some((r) => r.reason === 'ai_overage'));
  });

  await t.test('Concurrent trial replies share the final slot and failed sends release it', async () => {
    const ws = await aiWorkspace(1);
    assert.strictEqual((await startTrial(await founder(), 1)).status, 200);
    await fakeAiReplies(1, ws, 49);
    await runAsTenant(1, async () => {
      const gate = await billing.aiAllowance.check({ id: 1 });
      const send = billing.aiAllowance.sendWithTrialLimit;
      await assert.rejects(send(gate, async () => { throw new Error('offline'); }), /offline/);
      const results = await Promise.allSettled([send(gate, async () => 1), send(gate, async () => 2)]);
      assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
      assert.equal(results.find(r => r.status === 'rejected').reason.code, 'TRIAL_CAP_REACHED');
    });
  });

  await t.test('T4. The trial ends by itself after 7 days and the workspace is back to no plan', async () => {
    const ws = await aiWorkspace(1);
    const staff = await founder();
    assert.strictEqual((await startTrial(staff, 1)).status, 200);
    const sub = await runAsTenant(1, () => Subscriptions.findOne({}).lean());
    assert.strictEqual((await billing.orders.expireLapsed(new Date(sub.current_period_end.getTime() - 1000))).expired, 0, 'still running on day 7');
    const result = await billing.orders.expireLapsed(new Date(sub.current_period_start.getTime() + 7 * DAY));
    assert.strictEqual(result.expired, 1);
    assert.strictEqual((await runAsTenant(1, () => Subscriptions.findOne({}).lean())).status, 'expired');
    delete process.env.BILLING_REQUIRE_PLAN;
    assert.equal((await runAsTenant(1, () => billing.aiAllowance.check({ ai_reply_quota_month: 500 }))).code, 'TRIAL_ENDED');
    assert.strictEqual((await aiReply(1, ws, 'hi')).body.sent, false, 'an ended trial is no plan');
    delete process.env.BILLING_REQUIRE_PLAN;
  });

  await t.test('T5. Paying for a plan during the trial replaces it: trial off, normal allowance, period from payment', async () => {
    const ws = await aiWorkspace(1);
    const staff = await founder();
    assert.strictEqual((await startTrial(staff, 1)).status, 200);
    await fakeAiReplies(1, ws, 50);
    // A cheaper plan is not a downgrade from a trial, and nothing is credited.
    const order = await request(app).post('/api/billing/orders').set(bearer(ws.owner)).send({ purpose: 'subscription', plan_code: 'desk' });
    assert.strictEqual(order.status, 201, JSON.stringify(order.body));
    assert.ok(!order.body.order.upgrade);
    const before = Date.now();
    const paid = await subscribe(ws.owner, 'complete');
    const sub = paid.body.subscription;
    assert.strictEqual(sub.trial, false);
    assert.strictEqual(sub.ai_reply_cap, null);
    assert.ok(new Date(sub.current_period_start).getTime() >= before, 'period starts from the payment');
    assert.ok(new Date(sub.current_period_end) > new Date(Date.now() + 27 * DAY), 'a full month, not trial end + a month or less');
    assert.ok(new Date(sub.current_period_end) < new Date(Date.now() + 32 * DAY));
    const summary = await request(app).get('/api/billing/summary').set(bearer(ws.owner));
    assert.strictEqual(summary.body.ai.trial, false);
    assert.notStrictEqual(summary.body.ai.allowance, 50);
    assert.strictEqual(summary.body.ai.allowed, true);
    assert.strictEqual((await aiReply(1, ws, 'hi')).body.sent, true);
    // A trial cannot be started again after paying.
    assert.strictEqual((await startTrial(staff, 1)).body.code, 'TRIAL_ALREADY_USED');
  });
});
