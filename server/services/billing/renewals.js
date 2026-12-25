/**
 * What the renewal reminder of the customer panel shows: every paid plan that
 * ends within 7 days, ends today or has ended, with its price and what really
 * stops. Read only: a lapsed plan stays lapsed.
 *
 * Days are counted in India time. Left out: a plan without an end date (set by
 * staff), a cancelled plan that ended more than 7 days ago, and an API plan
 * while the Messaging API is switched off (it could not be renewed). A cancelled
 * plan that still runs carries `cancelled: true`: it works until its end date. Runs in the tenant context.
 */
const { Tenants } = require('../../models');
const { runAsSystem, requireTenantId } = require('../tenantContext');
const gate = require('../messagingApiGate');
const rules = require('../messagingApiRules');
const workspaceType = require('../workspaceType');
const { DEFAULT_SEATS } = require('./limits');
const { SECTION_LABELS } = require('../permissions');
const plansService = require('./plans');
const apiPlans = require('./apiPlans');
const periods = require('./paidPeriods');
const razorpay = require('./razorpay');
const subscriptions = require('./subscriptions');

const FIRST_STAGE_DAYS = 7;
const count = (n) => Number(n).toLocaleString('en-IN');
const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / subscriptions.DAY_MS;

/** { stage, days_left } or null when the end is more than 7 India days away. */
function stageOf(endsAt, now = new Date()) {
  const end = new Date(endsAt);
  if (end <= now) return { stage: 'expired', days_left: 0 };
  const left = dayNumber(rules.indiaDay(end)) - dayNumber(rules.indiaDay(now));
  if (left > FIRST_STAGE_DAYS) return null;
  if (left === 0) return { stage: 'today', days_left: 0 };
  return { stage: left === 1 ? 'day1' : left <= 3 ? 'days3' : 'days7', days_left: left };
}

// Each line matches a check in the code: aiAllowance.check (AI replies),
// limits.js with invitations.js (team logins), subscriptions.activate (extras)
// and messagingApiRules.INCLUDED_OTPS (free OTPs).
function subscriptionStops({ sub, plan, tenant, messagingApi }) {
  const stops = [];
  const quota = Number(tenant?.ai_reply_quota_month);
  if (sub.trial) stops.push('AI replies stop.');
  else if (quota > 0) stops.push(`AI replies are limited to ${count(quota)} a month.`);
  else if (process.env.BILLING_REQUIRE_PLAN === 'true') stops.push('AI replies stop.');
  const seats = Number(plan?.seats_included || 0) + Number(sub.extra_seats || 0);
  if (seats > DEFAULT_SEATS) stops.push(`Team logins go from ${seats} to ${DEFAULT_SEATS}. People already in the team stay, but you cannot invite new ones.`);
  if (sub.extra_seats || sub.extra_numbers) stops.push('Extra seats and numbers you bought for this period end.');
  const otps = Number(rules.INCLUDED_OTPS[sub.plan_code] || 0);
  if (messagingApi && otps) stops.push(`Your ${count(otps)} free OTPs a month end.`);
  return stops;
}

/** The sections that lock when this plan ends. Empty while plans lock nothing (PLAN_ACCESS_MODE). */
function locksOf(tenant, plan, subscription, now) {
  const planAccess = require('../planAccess'); // here: it reads the billing services itself
  if (!planAccess.enforced()) return [];
  const extras = new Set(planAccess.runningExtras(tenant, new Date(Math.max(now, new Date(subscription.current_period_end)))).map((row) => row.section));
  const held = plansService.withTerms(plan, periods.at(subscription.periods, new Date(Math.min(now, new Date(subscription.current_period_end) - 1)))?.terms);
  return (held?.sections || plansService.PLAN_SECTIONS).filter((section) => !extras.has(section)).map((section) => ({ section, label: SECTION_LABELS[section] }));
}

const apiPlanStops = (plan) => [
  `Your allowance of ${count(plan.messages_month)} messages a month ends.`,
  'Usage alerts at 80% and 100% of the plan stop.',
];

async function due(now = new Date()) {
  const tenantId = requireTenantId();
  const tenant = await runAsSystem(() => Tenants.findOne({ id: tenantId }, { _id: 0, id: 1, messaging_api: 1, workspace_type: 1, ai_reply_quota_month: 1, extra_sections: 1 }).lean(), 'billing:renewals');
  const api = gate.settingsOf(tenant, now);
  const items = [];

  if (!workspaceType.isApiOnly(tenant)) {
    const sub = await subscriptions.current();
    // Also after the daily job marked it expired: cancelled_at stays on the row.
    const cancelled = Boolean(sub && (sub.status === 'cancelled' || (sub.cancelled_at && sub.status === 'expired')));
    const longOver = cancelled && now - new Date(sub.current_period_end) > FIRST_STAGE_DAYS * subscriptions.DAY_MS;
    const at = sub?.current_period_end && !longOver ? stageOf(sub.current_period_end, now) : null;
    if (at) {
      const plan = await plansService.planById(sub.plan_id);
      items.push({
        kind: 'subscription', plan_code: sub.plan_code, plan_name: `${sub.plan_name} plan`, trial: Boolean(sub.trial), cancelled,
        ends_at: sub.current_period_end, ...at, period_label: 'a month',
        // A plan that is no longer sold cannot be renewed online.
        price: plan?.is_active ? plansService.withGst(plansService.toPaise(plan.price_inr)) : null,
        locks: locksOf(tenant, plan, sub, now),
        stops: subscriptionStops({ sub, plan: plansService.withTerms(plan, periods.at(sub.periods, now)?.terms), tenant, messagingApi: api.enabled }),
      });
    }
  }

  const code = api.api_plan || api.last_api_plan;
  const until = api.api_plan ? api.api_plan_until : api.last_api_plan_until;
  const at = api.enabled && code && until ? stageOf(until, now) : null;
  if (at) {
    const plan = (await apiPlans.load())[code];
    items.push({
      kind: 'api_plan', plan_code: code, plan_name: `${plan.name} API plan`, trial: false,
      ends_at: until, ...at, period_label: 'for 30 days',
      price: plan.is_active ? plansService.withGst(plansService.toPaise(plan.price_inr)) : null,
      stops: apiPlanStops(apiPlans.held(api, now) || plan),
    });
  }

  return { today: rules.indiaDay(now), payments_enabled: razorpay.paymentsEnabled(tenantId) && razorpay.isConfigured(), items };
}

module.exports = { stageOf, due };
