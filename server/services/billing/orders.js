/**
 * Payments: Razorpay orders for a plan or a wallet top-up, checkout signature
 * verification, webhook handling and fulfilment.
 *
 *   createOrder   server-side order; the amount comes from the plans table or
 *                 a validated top-up amount, never from the browser
 *   verifyCheckout the browser returns payment_id + signature; the signature
 *                 is checked with the key secret; a plan order is activated
 *                 right away, a wallet top-up waits for the webhook
 *   handleWebhook signed by the webhook secret; credits the wallet once per
 *                 Razorpay payment id (ledger unique key) and activates
 *                 plan orders that the checkout callback never reached
 *
 * The tenant of a payment is always read from the billing_orders row, found
 * by razorpay_order_id — never from the webhook notes.
 */
const { BillingOrders, Invoices, Subscriptions, Tenants } = require('../../models');
const messagingApiGate = require('../messagingApiGate');
const { runAsSystem, runAsTenant, requireTenantId } = require('../tenantContext');
const { withLock } = require('../../db/mongo');
const audit = require('../audit');
const plansService = require('./plans');
const apiPlans = require('./apiPlans');
const periods = require('./paidPeriods');
const subscriptions = require('./subscriptions');
const wallet = require('./wallet');
const alerts = require('./alerts');
const customerAlerts = require('../alerts');
const razorpay = require('./razorpay');
const invoices = require('./invoices');
const { notifyStaff, notifyWorkspace } = require('../realtime');

class BillingError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const PURPOSES = Object.freeze(['subscription', 'wallet_topup', 'api_plan']);
// One Messaging API plan payment buys this many days.
const API_PLAN_DAYS = 30;

/**
 * What an API plan costs before GST. A paid plan that is still running counts:
 * a bigger plan costs the price difference for the time left (never below ₹1)
 * and keeps the current end date, like a Getnera plan upgrade; a smaller plan
 * waits until the current one ends. The same plan, no plan, or a plan staff set by
 * hand (no end date) pays the full price. The difference is counted from the price
 * that was paid, not from today's price of the current plan, and bigger or
 * smaller goes by the order of the plans, so it holds when a bigger plan is
 * the cheaper one. rate_paise is the price the new period counts as paid.
 */
function apiPlanQuote({ settings, next, now = new Date() }) {
  const price = plansService.toPaise(next.price_inr);
  const full = { base_paise: price, credit_paise: 0, upgrade: false, downgrade: false, rate_paise: price };
  const current = apiPlans.cached()[settings?.api_plan];
  const until = settings?.api_plan_until;
  if (!current || !until || until <= now || current.code === next.code) return full;
  if (apiPlans.tier(next.code) < apiPlans.tier(current.code)) return { ...full, downgrade: true, from_name: current.name, until };
  const periodMs = API_PLAN_DAYS * subscriptions.DAY_MS;
  const fraction = (until.getTime() - now.getTime()) / periodMs;
  const paid = periods.averageRate(settings.api_plan_periods, { now, until, fallback: plansService.toPaise(current.price_inr) });
  return { base_paise: Math.max(100, Math.round((price - paid) * fraction)), credit_paise: 0, upgrade: true, downgrade: false, from_code: current.code, until, rate_paise: Math.max(price, Math.round(paid)) };
}

/**
 * Sets the paid Messaging API plan on the tenant. The same plan bought again
 * adds 30 days to what is left; another plan starts now for 30 days. The price
 * paid and the messages bought are kept with it (paidPeriods.js).
 * Returns { api_plan, api_plan_until }.
 */
async function activateApiPlan({ tenantId, planCode, now, keepUntil = false, pricePaise = null, terms = null }) {
  const tenant = await runAsSystem(() => Tenants.findOne({ id: tenantId }, { _id: 0, messaging_api: 1 }).lean(), 'billing:api-plan');
  const current = messagingApiGate.settingsOf(tenant, now);
  const running = current.api_plan_until && current.api_plan_until > now ? current.api_plan_until : null;
  const renewal = Boolean(running) && !keepUntil && current.api_plan === planCode;
  const plan = (await apiPlans.load())[planCode];
  const planPrice = plansService.toPaise(plan.price_inr);
  // An upgrade pays only for the time left, so the end date stays.
  const until = keepUntil && running ? running
    : new Date((current.api_plan === planCode && running ? running : now).getTime() + API_PLAN_DAYS * subscriptions.DAY_MS);
  const earlier = renewal ? periods.running(current.api_plan_periods, now) : [];
  if (renewal && !earlier.length) earlier.push({ from: now, until: running, price_paise: planPrice, terms: apiPlans.termsOf(plan) });
  const bought = { from: renewal ? running : now, until, price_paise: pricePaise ?? planPrice, terms: terms || apiPlans.termsOf(plan) };
  await runAsSystem(() => Tenants.updateOne({ id: tenantId }, {
    $set: { 'messaging_api.api_plan': planCode, 'messaging_api.api_plan_until': until, 'messaging_api.api_plan_periods': [...earlier, bought], updated_at: now },
  }), 'billing:api-plan');
  return { api_plan: planCode, api_plan_until: until };
}
const topupMinInr = () => Number(process.env.WALLET_TOPUP_MIN_INR || 100);
const topupMaxInr = () => Number(process.env.WALLET_TOPUP_MAX_INR || 100000);

const publicOrder = (order) => order && ({
  id: order.id,
  purpose: order.purpose,
  plan_code: order.plan_code,
  amount_paise: order.amount_paise,
  amount_inr: order.amount_paise / 100,
  base_paise: order.base_paise ?? order.amount_paise,
  gst_paise: order.gst_paise || 0,
  gst_rate_percent: order.gst_rate_percent || 0,
  upgrade: Boolean(order.meta?.upgrade),
  currency: order.currency,
  razorpay_order_id: order.razorpay_order_id,
  status: order.status,
  created_at: order.created_at,
  fulfilled_at: order.fulfilled_at,
});

/**
 * What an upgrade costs before GST: the new plan's price minus the unused part
 * of what was already paid, by the day. Never below ₹1. What was paid comes from
 * the subscription; `current` (the plan today) is only for rows without it.
 */
function upgradeQuote({ current, next, subscription, now = new Date() }) {
  const start = new Date(subscription.current_period_start).getTime();
  const end = new Date(subscription.current_period_end).getTime();
  const left = Math.max(0, Math.min(end - now.getTime(), end - start));
  const fraction = end > start ? left / (end - start) : 0;
  const listed = subscription.price_inr != null ? plansService.toPaise(subscription.price_inr) : current.price_paise;
  const paid = periods.averageRate(subscription.periods, { now, until: subscription.current_period_end, fallback: listed });
  const credit = Math.round(paid * fraction);
  return {
    credit_paise: credit,
    base_paise: Math.max(100, next.price_paise - credit),
    rate_paise: Math.max(next.price_paise, Math.round(paid)),
    days_left: Math.ceil(left / subscriptions.DAY_MS),
  };
}

/**
 * createOrder({ purpose, planCode?, amountInr?, userId }) in the tenant context.
 * Returns what Razorpay Checkout needs: order id, amount, currency, key id.
 */
async function createOrder({ purpose, planCode = null, amountInr = null, userId = null }) {
  const tenantId = requireTenantId();
  if (!PURPOSES.includes(purpose)) throw new BillingError(400, 'Unknown purchase type');

  let amountPaise;
  let plan = null;
  let tax = null;
  let orderMeta = {};
  if (purpose === 'subscription') {
    plan = await plansService.planByCode(planCode);
    if (!plan || !plan.is_active) throw new BillingError(400, 'Please choose one of the available plans');
    let basePaise = plan.price_paise;
    orderMeta = { rate_paise: plan.price_paise };
    const live = await subscriptions.active(null, new Date());
    // A free trial is not a paid period: no downgrade block, no upgrade credit, full price.
    if (live?.plan && !live.subscription.trial && live.plan.id !== plan.id) {
      // The order of the plans decides, not the price: staff may price them in any order.
      if (plan.sort_order < live.plan.sort_order) {
        throw new BillingError(409, `You are on ${live.plan.name} until ${new Date(live.subscription.current_period_end).toDateString()}. You can move to ${plan.name} when this period ends.`, 'DOWNGRADE_AT_RENEWAL');
      }
      // Upgrade: pay the difference for the days left; the period end does not move.
      const quote = upgradeQuote({ current: live.plan, next: plan, subscription: live.subscription });
      basePaise = quote.base_paise;
      orderMeta = { upgrade: true, from_plan_code: live.plan.code, credit_paise: quote.credit_paise, days_left: quote.days_left, rate_paise: quote.rate_paise };
    }
    orderMeta.terms = plansService.termsOf(plan);
    tax = plansService.withGst(basePaise);
    amountPaise = tax.total_paise;
  } else if (purpose === 'api_plan') {
    const apiPlan = apiPlans.CODES.includes(planCode) ? (await apiPlans.load())[planCode] : null;
    if (!apiPlan?.is_active) throw new BillingError(400, 'Please choose one of the API plans');
    const tenant = await runAsSystem(() => Tenants.findOne({ id: tenantId }, { _id: 0, messaging_api: 1 }).lean(), 'billing:api-plan');
    if (!messagingApiGate.isEnabled(tenant)) {
      throw new BillingError(409, 'The Messaging API is not switched on for this workspace yet. Contact us to switch it on.', 'MESSAGING_API_NOT_ENABLED');
    }
    plan = { code: apiPlan.code, name: `${apiPlan.name} API plan` };
    const quote = apiPlanQuote({ settings: messagingApiGate.settingsOf(tenant), next: apiPlan });
    if (quote.downgrade) {
      throw new BillingError(409, `You are on the ${quote.from_name} API plan until ${quote.until.toDateString()}. You can move to ${apiPlan.name} when it ends.`, 'DOWNGRADE_AT_RENEWAL');
    }
    if (quote.upgrade) orderMeta = { upgrade: true, from_plan_code: quote.from_code, keep_until: quote.until };
    Object.assign(orderMeta, { rate_paise: quote.rate_paise, terms: apiPlans.termsOf(apiPlan) });
    tax = plansService.withGst(quote.base_paise);
    amountPaise = tax.total_paise;
  } else {
    const inr = Number(amountInr);
    if (!Number.isFinite(inr) || inr < topupMinInr() || inr > topupMaxInr() || Math.round(inr * 100) !== inr * 100) {
      throw new BillingError(400, `Top-up amount must be between ₹${topupMinInr()} and ₹${topupMaxInr().toLocaleString('en-IN')}`);
    }
    amountPaise = Math.round(inr * 100);
  }
  if (!Number.isInteger(amountPaise) || amountPaise < 100) throw new BillingError(400, 'Amount must be at least ₹1');

  const receiptKind = { subscription: 'plan', wallet_topup: 'wallet', api_plan: 'api' }[purpose];
  const receipt = `t${tenantId}-${receiptKind}-${Date.now().toString(36)}`;
  const created = await razorpay.gateway.createOrder({
    amountPaise,
    currency: 'INR',
    receipt,
    notes: { tenant_id: String(tenantId), purpose, plan_code: plan?.code || '' },
  });
  if (purpose === 'api_plan') orderMeta = { ...orderMeta, api_plan_days: API_PLAN_DAYS };
  const order = await BillingOrders.create({
    purpose,
    plan_id: plan?.id ?? null,
    plan_code: plan?.code ?? null,
    amount_paise: amountPaise,
    base_paise: tax ? tax.base_paise : amountPaise,
    gst_paise: tax ? tax.gst_paise : 0,
    gst_rate_percent: tax ? tax.gst_rate_percent : 0,
    currency: 'INR',
    razorpay_order_id: created.id,
    status: 'created',
    created_by: userId,
    meta: { receipt, ...orderMeta },
    created_at: new Date(),
    updated_at: new Date(),
  });
  return { order: publicOrder(order.toObject()), price: tax || undefined, checkout: { key_id: razorpay.keyId(), order_id: created.id, amount: amountPaise, currency: 'INR', name: plan?.name || 'Wallet top-up' } };
}

// The price and allowances of the moment the order was made, whatever the plan
// says by the time it is paid. Orders from before these were kept: a full
// payment is its own price; an upgrade was the new price less the credit.
function paidFor(order) {
  const upgrade = Boolean(order.meta?.upgrade);
  const older = upgrade ? (order.meta.credit_paise ? order.base_paise + order.meta.credit_paise : null) : order.base_paise;
  return { pricePaise: order.meta?.rate_paise ?? older ?? null, terms: order.meta?.terms ?? null };
}

/**
 * Applies a paid order exactly once. Caller holds the tenant context.
 * `source` is 'checkout' (signature verified) or 'webhook'. Wallet top-ups
 * are credited from the webhook only.
 */
async function fulfil(order, { paymentId, source, now = new Date() }) {
  return withLock(`billing-order:${order.razorpay_order_id}`, async () => {
    const fresh = await BillingOrders.findOne({ id: order.id }, { _id: 0 }).lean();
    if (!fresh) throw new BillingError(404, 'Order not found');
    if (fresh.status === 'fulfilled') {
      // A repeat (webhook after checkout, or a retried webhook) also finishes an invoice an earlier run left undone.
      await invoices.ensureForOrder(fresh, { now }).catch((error) => console.error('[billing/orders] Invoice not issued:', error.message));
      return { fulfilled: false, duplicate: true, order: fresh };
    }

    const changes = { razorpay_payment_id: paymentId, updated_at: now };
    let outcome = {};
    // Two paid orders of one workspace add their periods one after the other.
    const onePlanChange = (fn) => withLock(`billing-plan:${fresh.tenant_id}`, fn, { ttlMs: 15000, waitMs: 10000 });
    if (fresh.purpose === 'subscription') {
      const plan = await plansService.planById(fresh.plan_id);
      if (!plan) throw new BillingError(409, 'The plan on this order no longer exists');
      const { subscription, renewal } = await onePlanChange(() => subscriptions.activate({ plan, orderId: fresh.razorpay_order_id, paymentId, now, source, keepPeriod: Boolean(fresh.meta?.upgrade), ...paidFor(fresh) }));
      Object.assign(changes, { status: 'fulfilled', fulfilled_at: now, fulfilled_by: source });
      outcome = { subscription: subscriptions.publicSubscription(subscription, now), renewal };
      await audit.record(audit.EVENTS.SUBSCRIPTION_ACTIVATED, {
        tenantId: fresh.tenant_id, targetType: 'subscription', targetId: subscription.id,
        actor: { actor_type: 'system', actor_user_id: null },
        meta: { plan_code: plan.code, price_inr: subscription.price_inr, base_paise: fresh.base_paise, gst_paise: fresh.gst_paise, total_paise: fresh.amount_paise, upgrade: Boolean(fresh.meta?.upgrade), order_id: fresh.razorpay_order_id, payment_id: paymentId, source, renewal },
      });
    } else if (fresh.purpose === 'api_plan') {
      const activated = await onePlanChange(() => activateApiPlan({ tenantId: fresh.tenant_id, planCode: fresh.plan_code, now, keepUntil: Boolean(fresh.meta?.upgrade), ...paidFor(fresh) }));
      Object.assign(changes, { status: 'fulfilled', fulfilled_at: now, fulfilled_by: source });
      outcome = { api_plan: activated };
      await audit.record(audit.EVENTS.SUBSCRIPTION_ACTIVATED, {
        tenantId: fresh.tenant_id, targetType: 'messaging_api_plan', targetId: fresh.tenant_id,
        actor: { actor_type: 'system', actor_user_id: null },
        meta: { api_plan: fresh.plan_code, until: activated.api_plan_until, base_paise: fresh.base_paise, gst_paise: fresh.gst_paise, total_paise: fresh.amount_paise, order_id: fresh.razorpay_order_id, payment_id: paymentId, source },
      });
    } else if (fresh.purpose === 'wallet_topup') {
      if (source !== 'webhook') {
        // The checkout callback only proves the browser saw a success; the money
        // lands in the wallet when Razorpay's signed webhook confirms the capture.
        Object.assign(changes, { status: 'paid', signature_verified_at: fresh.signature_verified_at || now });
        await BillingOrders.updateOne({ id: fresh.id }, { $set: changes });
        return { fulfilled: false, pending_webhook: true, order: { ...fresh, ...changes } };
      }
      const credited = await wallet.credit({
        amountPaise: fresh.amount_paise,
        reason: 'topup',
        referenceType: 'razorpay_payment',
        referenceId: paymentId,
        description: 'Wallet top-up',
        meta: { order_id: fresh.razorpay_order_id },
      });
      Object.assign(changes, { status: 'fulfilled', fulfilled_at: now, fulfilled_by: source });
      outcome = { credited: !credited.duplicate, balance_paise: credited.balance_paise };
      // A top-up lands: the low-wallet and failed-payment notices no longer apply.
      await customerAlerts.evaluateWallet().catch((error) => console.error('[billing/orders] Wallet notice failed:', error.message));
      await customerAlerts.resolve('payment_failed').catch((error) => console.error('[billing/orders] Notice close failed:', error.message));
      await audit.record(audit.EVENTS.PAYMENT_VERIFIED, {
        tenantId: fresh.tenant_id, targetType: 'wallet_ledger', targetId: credited.row?.id,
        actor: { actor_type: 'system', actor_user_id: null },
        meta: { amount_paise: fresh.amount_paise, order_id: fresh.razorpay_order_id, payment_id: paymentId, duplicate: credited.duplicate },
      });
    }
    await BillingOrders.updateOne({ id: fresh.id }, { $set: changes });
    notifyStaff('nav:changed'); // the Payments dot in the admin sidebar
    if (fresh.purpose !== 'wallet_topup') notifyWorkspace('workspace:changed', { reason: 'payment' }); // every open tab loads its plan again
    if (fresh.purpose === 'subscription' || fresh.purpose === 'api_plan') {
      // Issued in the same flow as the plan. The payment is already safe, so an
      // error here does not undo it: invoices.issueMissing (job in server.js)
      // issues whatever is still missing.
      await invoices.ensureForOrder({ ...fresh, ...changes }, { now }).catch((error) => console.error('[billing/orders] Invoice not issued:', error.message));
    }
    return { fulfilled: true, duplicate: false, order: { ...fresh, ...changes }, ...outcome };
  }, { ttlMs: 20000, waitMs: 15000 });
}

/**
 * Checkout callback from the browser (tenant context, owner/admin):
 * { razorpay_order_id, razorpay_payment_id, razorpay_signature }.
 */
async function verifyCheckout({ orderId, paymentId, signature, userId = null }) {
  const order = await BillingOrders.findOne({ razorpay_order_id: String(orderId || '') }, { _id: 0 }).lean();
  if (!order) throw new BillingError(404, 'Order not found');
  if (!razorpay.verifyPaymentSignature({ orderId: order.razorpay_order_id, paymentId, signature })) {
    await audit.record(audit.EVENTS.PAYMENT_VERIFIED, {
      tenantId: order.tenant_id, targetType: 'billing_order', targetId: order.id,
      actor: { actor_type: 'user', actor_user_id: userId },
      meta: { order_id: order.razorpay_order_id, verified: false },
    });
    throw new BillingError(400, 'The payment could not be verified. If money was taken, it will be matched automatically or refunded.', 'SIGNATURE_INVALID');
  }
  if (['created', 'failed'].includes(order.status)) {
    await BillingOrders.updateOne({ id: order.id }, { $set: { signature_verified_at: new Date(), updated_at: new Date() } });
  }
  const result = await fulfil(order, { paymentId: String(paymentId), source: 'checkout' });
  return { ...result, order: publicOrder(result.order) };
}

const WEBHOOK_EVENTS = new Set(['payment.captured', 'order.paid']);
const REFUND_EVENTS = new Set(['refund.created', 'refund.processed', 'refund.failed', 'payment.dispute.created', 'payment.dispute.lost', 'payment.dispute.won', 'payment.dispute.closed']);

/**
 * A refund or a dispute on a billing payment is recorded (audit) and nothing
 * else changes by itself: our policy is to make good with extra validity, not
 * money, and staff decide that (POST /api/admin/tenants/:id/billing/extend).
 * The tenant comes from our own order row, found by the payment id.
 */
async function handleRefundOrDispute(event) {
  const name = event.event;
  const refund = event?.payload?.refund?.entity;
  const dispute = event?.payload?.dispute?.entity;
  const paymentId = refund?.payment_id || dispute?.payment_id || event?.payload?.payment?.entity?.id;
  if (!paymentId) return { handled: false, status: 200, reason: 'no payment id' };
  const order = await runAsSystem(() => BillingOrders.findOne({ razorpay_payment_id: String(paymentId) }, { _id: 0 }).lean(), 'billing:webhook');
  if (!order) return { handled: false, status: 200, reason: 'not a billing payment' };
  console.warn(`[billing/webhook] ${name} on payment ${paymentId} (tenant ${order.tenant_id}); staff to review`);
  await audit.record(audit.EVENTS.PAYMENT_REFUND_NOTED, {
    tenantId: order.tenant_id, targetType: 'billing_order', targetId: order.id,
    actor: { actor_type: 'system', actor_user_id: null },
    meta: { event: name, payment_id: String(paymentId), order_id: order.razorpay_order_id, amount_paise: Number((refund || dispute)?.amount || 0), status: (refund || dispute)?.status || null },
  });
  return { handled: true, status: 200, tenant_id: order.tenant_id, reason: 'recorded for staff review' };
}

/**
 * A failed payment becomes a notice for the workspace that owns the order. The
 * tenant and amount come from our own order row, never from the webhook notes.
 */
async function handleFailedPayment(event) {
  const payment = event?.payload?.payment?.entity;
  if (!payment?.order_id || !payment?.id) return { handled: false, status: 200, reason: 'no order or payment id' };
  const order = await runAsSystem(() => BillingOrders.findOne({ razorpay_order_id: String(payment.order_id) }, { _id: 0 }).lean(), 'billing:webhook');
  if (!order) return { handled: false, status: 200, reason: 'not a billing order' };
  if (order.status === 'fulfilled') return { handled: true, status: 200, reason: 'order already paid' };
  // Shown as Failed in the payment history. Razorpay lets the customer try again
  // on the same order, and fulfil() still applies a later successful payment.
  await runAsTenant(order.tenant_id, () => BillingOrders.updateOne(
    { id: order.id, status: { $in: ['created', 'failed'] } },
    { $set: { status: 'failed', razorpay_payment_id: String(payment.id), updated_at: new Date() } },
  ));
  await runAsTenant(order.tenant_id, () => customerAlerts.paymentFailed({ reference: payment.id, amount: Number(order.amount_paise) / 100, currency: order.currency || 'INR' }));
  return { handled: true, status: 200, tenant_id: order.tenant_id, reason: 'payment failed' };
}

/**
 * Razorpay webhook (no tenant context: the tenant comes from the order row).
 * Returns { handled, reason } and never throws for a bad payload; the route
 * answers 200 to anything signed so Razorpay does not retry forever.
 */
async function handleWebhook({ rawBody, signature, event }) {
  if (!razorpay.webhookConfigured()) return { handled: false, status: 503, reason: 'RAZORPAY_WEBHOOK_SECRET is not configured' };
  if (!razorpay.verifyWebhookSignature({ rawBody, signature })) return { handled: false, status: 401, reason: 'invalid signature' };
  const name = event?.event;
  if (name === 'payment.failed') return handleFailedPayment(event);
  if (REFUND_EVENTS.has(name)) return handleRefundOrDispute(event);
  if (!WEBHOOK_EVENTS.has(name)) return { handled: false, status: 200, reason: `ignored event ${name || 'unknown'}` };
  const payment = event?.payload?.payment?.entity;
  const razorpayOrderId = payment?.order_id || event?.payload?.order?.entity?.id;
  const paymentId = payment?.id;
  if (!razorpayOrderId || !paymentId) return { handled: false, status: 200, reason: 'no order or payment id' };

  const order = await runAsSystem(() => BillingOrders.findOne({ razorpay_order_id: String(razorpayOrderId) }, { _id: 0 }).lean(), 'billing:webhook');
  if (!order) return { handled: false, status: 200, reason: 'not a billing order' };
  if (payment && (Number(payment.amount) !== Number(order.amount_paise) || (payment.currency && payment.currency !== order.currency))) {
    console.warn(`[billing/webhook] Amount mismatch on ${razorpayOrderId}: expected ${order.amount_paise} ${order.currency}, got ${payment.amount} ${payment.currency}`);
    return { handled: false, status: 200, reason: 'amount mismatch' };
  }
  if (payment && payment.status && payment.status !== 'captured') return { handled: false, status: 200, reason: `payment ${payment.status}` };

  const result = await runAsTenant(order.tenant_id, () => fulfil(order, { paymentId: String(paymentId), source: 'webhook' }));
  return { handled: true, status: 200, tenant_id: order.tenant_id, ...result };
}

/**
 * Extra seats and numbers are paid from the wallet for the current period.
 * Tenant context; returns the new subscription and wallet balance.
 */
async function buyExtra({ kind, quantity = 1, userId = null, now = new Date() }) {
  // A workspace can use one WhatsApp number today, so a second one is not sold.
  if (kind === 'number') throw new BillingError(409, 'Extra WhatsApp numbers are not available yet. Your wallet was not charged.', 'EXTRA_NUMBERS_NOT_SOLD');
  if (kind !== 'seat') throw new BillingError(400, 'kind must be seat');
  const count = Number(quantity);
  if (!Number.isInteger(count) || count < 1 || count > 50) throw new BillingError(400, 'quantity must be between 1 and 50');
  const live = await subscriptions.active(null, now);
  if (!live?.plan) throw new BillingError(409, 'Choose a plan before adding extras', 'NO_ACTIVE_PLAN');
  if (live.subscription.trial) throw new BillingError(409, 'Choose a paid plan before adding extras', 'TRIAL_EXTRAS_DISABLED');
  const unitInr = kind === 'seat' ? live.plan.extra_seat_price_inr : live.plan.extra_number_price_inr;
  const amountPaise = plansService.toPaise(unitInr) * count;
  if (amountPaise <= 0) throw new BillingError(409, `Extra ${kind}s are not sold on the ${live.plan.name} plan`);
  const reference = `extra_${kind}:${live.subscription.id}:${now.getTime()}:${Math.random().toString(36).slice(2, 8)}`;
  let debit;
  try {
    debit = await wallet.debit({
      amountPaise, reason: kind === 'seat' ? 'extra_seat' : 'extra_number', referenceType: 'extra', referenceId: reference,
      description: `${count} extra WhatsApp ${kind}${count > 1 ? 's' : ''} until ${new Date(live.subscription.current_period_end).toDateString()}`,
      createdBy: userId, meta: { kind, quantity: count, unit_inr: unitInr },
    });
  } catch (error) {
    if (error instanceof wallet.WalletError) throw new BillingError(402, `Not enough money in the wallet: ${count} extra ${kind}${count > 1 ? 's' : ''} cost ${wallet.formatInr(amountPaise)}. Top up the wallet first.`, 'INSUFFICIENT_FUNDS');
    throw error;
  }
  let sub;
  try {
    sub = await subscriptions.addExtras({ kind, quantity: count, now });
    if (!sub) throw new Error('extras were not added');
  } catch (error) {
    // The wallet was already charged; give it back so nobody pays for nothing.
    await wallet.credit({
      amountPaise, reason: 'refund', referenceType: 'extra_undo', referenceId: reference,
      description: `Refund: extra WhatsApp ${kind}${count > 1 ? 's' : ''} could not be added`,
      createdBy: userId, meta: { kind, quantity: count },
    });
    throw new BillingError(500, 'Could not add the extras; your wallet was refunded. Please try again.', 'EXTRAS_FAILED');
  }
  await audit.record(audit.EVENTS.ENTITLEMENT_CHANGED, {
    tenantId: requireTenantId(), targetType: 'subscription', targetId: sub?.id,
    actor: { actor_type: 'user', actor_user_id: userId },
    meta: { kind, quantity: count, amount_paise: amountPaise },
  });
  return { subscription: subscriptions.publicSubscription(sub, now), balance_paise: debit.balance_paise, charged_paise: amountPaise };
}

/**
 * Daily job: a subscription whose paid period ended is marked expired, and
 * its owner told. A cancelled plan ends the same way; one that ended longer ago
 * (before cancelled plans were part of this job) is marked without a notice.
 * Nothing is deleted. Runs in the system context.
 */
async function expireLapsed(now = new Date()) {
  const lapsed = await runAsSystem(() => Subscriptions.find({ status: { $in: subscriptions.RUNNING_STATUSES }, current_period_end: { $lte: now } }, { _id: 0, id: 1, tenant_id: 1, plan_name: 1, status: 1, current_period_end: 1 }).lean(), 'billing:expire');
  for (const sub of lapsed) {
    await runAsTenant(sub.tenant_id, async () => {
      const marked = await Subscriptions.updateOne({ id: sub.id, status: sub.status, current_period_end: { $lte: now } }, { $set: { status: 'expired', updated_at: now } });
      if (!marked.modifiedCount) return;
      notifyWorkspace('workspace:changed', { reason: 'plan_ended' });
      if (sub.status === 'cancelled' && now - new Date(sub.current_period_end) > 2 * subscriptions.DAY_MS) return;
      await alerts.raise({ key: `plan_expired:${sub.id}:${now.toISOString().slice(0, 10)}`, kind: 'plan_expired', message: `Your ${sub.plan_name} plan has ended. Renew it in Settings > Billing to keep AI replies on.`, meta: {} });
    });
  }
  return { expired: lapsed.length };
}

/** Orders of the current tenant, newest first, each with its payment id, plan name and invoice. */
async function listOrders(limit = 20) {
  requireTenantId();
  const rows = await BillingOrders.find({}, { _id: 0 }).sort({ id: -1 }).limit(Math.min(Number(limit) || 20, 100)).lean();
  const [issued, plans] = await Promise.all([
    Invoices.find({ billing_order_id: { $in: rows.map((r) => r.id) }, invoice_number: { $type: 'string' } }, { _id: 0, id: 1, billing_order_id: 1, invoice_number: 1 }).lean(),
    Promise.all([...new Set(rows.filter((r) => r.purpose === 'subscription').map((r) => r.plan_id))].map((id) => plansService.planById(id))),
  ]);
  const invoiceOf = new Map(issued.map((i) => [i.billing_order_id, i]));
  const planNames = new Map(plans.filter(Boolean).map((p) => [p.id, p.name]));
  return rows.map((row) => {
    const apiPlan = row.purpose === 'api_plan' ? apiPlans.cached()[row.plan_code] : null;
    return {
      ...publicOrder(row),
      plan_name: apiPlan ? `${apiPlan.name} API plan` : planNames.get(row.plan_id) || null,
      razorpay_payment_id: row.razorpay_payment_id || null,
      invoice_id: invoiceOf.get(row.id)?.id ?? null,
      invoice_number: invoiceOf.get(row.id)?.invoice_number || null,
    };
  });
}

/**
 * The same orders for staff (admin workspace page): also how each was paid and
 * its invoice, when one is issued. Tenant context.
 */
async function listOrdersForStaff(limit = 20) {
  requireTenantId();
  const size = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 100);
  const rows = await BillingOrders.find({}, { _id: 0 }).sort({ id: -1 }).limit(size).lean();
  const issued = rows.length
    ? await Invoices.find({ billing_order_id: { $in: rows.map((r) => r.id) }, invoice_number: { $type: 'string' } }, { _id: 0, id: 1, invoice_number: 1, billing_order_id: 1 }).lean()
    : [];
  const invoiceOf = new Map(issued.map((inv) => [inv.billing_order_id, inv]));
  return rows.map((row) => ({
    ...publicOrder(row),
    razorpay_payment_id: row.razorpay_payment_id || null,
    fulfilled_by: row.fulfilled_by || null,
    api_plan_days: row.meta?.api_plan_days || null,
    invoice_id: invoiceOf.get(row.id)?.id ?? null,
    invoice_number: invoiceOf.get(row.id)?.invoice_number ?? null,
  }));
}

module.exports = { listOrdersForStaff, API_PLAN_DAYS, apiPlanQuote, activateApiPlan, upgradeQuote, BillingError, PURPOSES, topupMinInr, topupMaxInr, publicOrder, createOrder, fulfil, verifyCheckout, handleWebhook, buyExtra, expireLapsed, listOrders };
