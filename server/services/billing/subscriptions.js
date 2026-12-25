/**
 * Subscriptions: which plan a workspace is on and until when. One row per
 * workspace (models/Subscriptions.js); a renewal extends the paid period, a
 * plan change replaces the plan from now. Activation happens only from a
 * verified payment (services/billing/orders.js) or a staff grant.
 * Runs in the caller's tenant context unless a tenantId is given.
 */
const { Subscriptions } = require('../../models');
const { runAsTenant, currentTenantId } = require('../tenantContext');
const plansService = require('./plans');
const periods = require('./paidPeriods');

const DAY_MS = 24 * 60 * 60 * 1000;
// Free trial (#526): the Complete plan for 7 days, AI replies capped for the whole trial.
const TRIAL_PLAN_CODE = 'complete';
const TRIAL_DAYS = 7;
const TRIAL_AI_REPLY_CAP = 50;

const inTenant = (tenantId, fn) => (tenantId != null && Number(tenantId) !== currentTenantId() ? runAsTenant(tenantId, fn) : fn());

/** One calendar month after `from` (31 Jan -> 28/29 Feb, as Razorpay does). */
function addOneMonth(from) {
  const date = new Date(from);
  const day = date.getUTCDate();
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()));
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, lastDay));
  return next;
}

// A cancelled plan is not renewed, but it was paid: it runs to the end of its period.
const RUNNING_STATUSES = Object.freeze(['active', 'cancelled']);
const isLive = (sub, now = new Date()) => Boolean(sub && RUNNING_STATUSES.includes(sub.status) && sub.current_period_end && new Date(sub.current_period_end) > now);

/** The workspace's subscription row (any status) or null. */
async function current(tenantId = null) {
  return inTenant(tenantId, () => Subscriptions.findOne({}, { _id: 0 }).lean());
}

/**
 * Active, paid subscription with its plan, or null. The plan's allowances are
 * the ones this customer holds: a cut by staff waits for the period to end.
 */
async function active(tenantId = null, now = new Date()) {
  const sub = await current(tenantId);
  if (!isLive(sub, now)) return null;
  const plan = await plansService.planById(sub.plan_id);
  return { subscription: sub, plan: plansService.withTerms(plan, periods.at(sub.periods, now)?.terms) };
}

/** What the customer sees about their subscription. */
function publicSubscription(sub, now = new Date()) {
  if (!sub) return null;
  const live = isLive(sub, now);
  return {
    plan_id: sub.plan_id,
    plan_code: sub.plan_code,
    plan_name: sub.plan_name,
    price_inr: sub.price_inr,
    currency: sub.currency || 'INR',
    status: live ? 'active' : 'expired',
    // Cancelled: runs until current_period_end and is not renewed.
    cancelled: sub.status === 'cancelled',
    current_period_start: sub.current_period_start,
    current_period_end: sub.current_period_end,
    days_left: live ? Math.max(0, Math.ceil((new Date(sub.current_period_end) - now) / DAY_MS)) : 0,
    extra_seats: Number(sub.extra_seats || 0),
    extra_numbers: Number(sub.extra_numbers || 0),
    activated_at: sub.activated_at || null,
    trial: Boolean(sub.trial),
    ai_reply_cap: sub.trial && sub.ai_reply_cap != null ? Number(sub.ai_reply_cap) : null,
  };
}

/**
 * Puts the workspace on `plan` for one month from now, or extends the current
 * period by a month when the same plan is still active (a renewal). Extras
 * carry over on a renewal; a plan change clears them (they are re-bought
 * against the new plan's prices). `pricePaise` is the price before GST the
 * customer paid for a month and `terms` the allowances of that moment; a staff
 * grant leaves both out and takes the plan's.
 */
async function activate({ tenantId = null, plan, orderId = null, paymentId = null, now = new Date(), source = 'payment', keepPeriod = false, pricePaise = null, terms = null }) {
  if (!plan) throw new Error('A plan is required to activate a subscription');
  return inTenant(tenantId, async () => {
    const existing = await Subscriptions.findOne({}, { _id: 0 }).lean();
    // A paid plan replaces a free trial outright: the period starts now, never from the trial.
    const onTrial = Boolean(existing?.trial);
    const renewal = !onTrial && isLive(existing, now) && existing.plan_id === plan.id;
    // keepPeriod: an upgrade paid pro rata. The new plan runs to the end of the
    // period already paid for, and the extras bought for it stay.
    const upgrade = !onTrial && keepPeriod && isLive(existing, now) && existing.plan_id !== plan.id;
    const periodStart = renewal || upgrade ? new Date(existing.current_period_start) : now;
    let periodEnd = addOneMonth(now);
    if (renewal) periodEnd = addOneMonth(new Date(existing.current_period_end));
    if (upgrade) periodEnd = new Date(existing.current_period_end);
    const price = pricePaise ?? plansService.toPaise(plan.price_inr);
    const bought = { from: renewal ? new Date(existing.current_period_end) : now, until: periodEnd, price_paise: price, terms: terms || plansService.termsOf(plan) };
    // A renewal comes after what is already paid for. A row from before periods
    // were kept has none for that part; it had the plan as it was until now.
    const earlier = renewal ? periods.running(existing.periods, now) : [];
    if (renewal && !earlier.length) {
      earlier.push({ from: periodStart, until: bought.from, price_paise: plansService.toPaise(existing.price_inr ?? plan.price_inr), terms: plansService.termsOf(plan) });
    }
    const set = {
      plan_id: plan.id,
      plan_code: plan.code,
      plan_name: plan.name,
      price_inr: price / 100,
      currency: plan.currency || 'INR',
      status: 'active',
      current_period_start: periodStart,
      current_period_end: periodEnd,
      periods: [...earlier, bought],
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      activated_at: existing?.activated_at || now,
      cancelled_at: null,
      updated_at: now,
      'meta.last_activation_source': source,
      trial: false,
      ai_reply_cap: null,
    };
    if (!renewal && !upgrade) Object.assign(set, { extra_seats: 0, extra_numbers: 0 });
    // An upsert skips the model's id hook, so a new row gets its id here. Without it every new
    // subscription was stored with id null, and the unique id index refused the second workspace.
    const insertId = existing ? {} : { id: await Subscriptions.nextId() };
    const sub = await Subscriptions.findOneAndUpdate({}, { $set: set, $setOnInsert: { created_at: now, ...insertId } }, { new: true, upsert: true, projection: { _id: 0 } }).lean();
    return { subscription: sub, renewal };
  });
}

/**
 * Starts the one free trial: the trial plan for TRIAL_DAYS from now, with
 * trial: true and the AI reply cap on the row. The caller checks that the
 * workspace never had a trial and has no live paid plan, and marks the tenant.
 */
async function startTrial({ tenantId = null, plan, now = new Date(), source = 'trial' }) {
  if (!plan) throw new Error('A plan is required to start a trial');
  return inTenant(tenantId, async () => {
    const existing = await Subscriptions.findOne({}, { _id: 0 }).lean();
    const set = {
      plan_id: plan.id,
      plan_code: plan.code,
      plan_name: plan.name,
      price_inr: plan.price_inr,
      currency: plan.currency || 'INR',
      status: 'active',
      current_period_start: now,
      current_period_end: new Date(now.getTime() + TRIAL_DAYS * DAY_MS),
      periods: [{ from: now, until: new Date(now.getTime() + TRIAL_DAYS * DAY_MS), price_paise: 0, terms: plansService.termsOf(plan) }],
      razorpay_order_id: null,
      razorpay_payment_id: null,
      activated_at: existing?.activated_at || now,
      cancelled_at: null,
      updated_at: now,
      extra_seats: 0,
      extra_numbers: 0,
      trial: true,
      trial_replies: 0,
      ai_reply_cap: TRIAL_AI_REPLY_CAP,
      'meta.last_activation_source': source,
    };
    const insertId = existing ? {} : { id: await Subscriptions.nextId() };
    return Subscriptions.findOneAndUpdate({}, { $set: set, $setOnInsert: { created_at: now, ...insertId } }, { new: true, upsert: true, projection: { _id: 0 } }).lean();
  });
}

/**
 * Adds whole days to the paid period (how a service problem is made good
 * instead of refunding money). Works on a live period, or restarts a lapsed one
 * from now. Staff only; the caller audits it.
 */
async function extendDays({ tenantId = null, days, now = new Date() }) {
  const n = Number(days);
  if (!Number.isInteger(n) || n < 1 || n > 365) throw new Error('days must be a whole number from 1 to 365');
  return inTenant(tenantId, async () => {
    const existing = await Subscriptions.findOne({}, { _id: 0 }).lean();
    if (!existing || existing.trial) return null;
    const base = isLive(existing, now) ? new Date(existing.current_period_end) : now;
    const end = new Date(base.getTime() + n * DAY_MS);
    // Free days do not undo a cancellation.
    const status = existing.status === 'cancelled' && isLive(existing, now) ? 'cancelled' : 'active';
    const set = { current_period_end: end, status, updated_at: now };
    // Free days keep the price and the allowances of the period they extend.
    if (existing.periods?.length) set.periods = periods.extended(existing.periods, { until: end, now });
    return Subscriptions.findOneAndUpdate({}, { $set: set }, { new: true, projection: { _id: 0 } }).lean();
  });
}

/** Stops renewals at the end of the paid period (access stays until then). Null when no plan is running. */
async function cancel({ tenantId = null, now = new Date() }) {
  return inTenant(tenantId, async () => {
    const sub = await Subscriptions.findOneAndUpdate({ status: { $in: RUNNING_STATUSES }, current_period_end: { $gt: now } }, { $set: { status: 'cancelled', cancelled_at: now, updated_at: now } }, { new: true, projection: { _id: 0 } }).lean();
    return sub;
  });
}

/** Adds extras to the current period (the wallet debit happens in orders.js). */
async function addExtras({ tenantId = null, kind, quantity, now = new Date() }) {
  const field = kind === 'seat' ? 'extra_seats' : 'extra_numbers';
  return inTenant(tenantId, () => Subscriptions.findOneAndUpdate(
    { status: { $in: RUNNING_STATUSES }, current_period_end: { $gt: now } },
    { $inc: { [field]: Number(quantity) }, $set: { updated_at: now } },
    { new: true, projection: { _id: 0 } },
  ).lean());
}

module.exports = { DAY_MS, RUNNING_STATUSES, TRIAL_PLAN_CODE, TRIAL_DAYS, TRIAL_AI_REPLY_CAP, startTrial, addOneMonth, isLive, current, active, publicSubscription, activate, cancel, addExtras, extendDays };
