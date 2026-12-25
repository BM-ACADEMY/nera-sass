// What the Billing tab shows, worked out from the server's own answers
// (GET /api/billing/summary and /plans). The server checks every change again.

// ₹299, but ₹555.50 and never ₹555.5.
export const formatRupees = (inr) => {
  const value = Number(inr || 0);
  return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};

export const formatInr = (paise) => formatRupees(Number(paise || 0) / 100);

export const canManageBilling = (summary) => Boolean(summary?.permissions?.manage_billing);

// Online payment is open only when the server says so (BILLING_PAYMENTS_ENABLED).
// While it is closed, no pay / buy / upgrade / top-up control is shown.
export const paymentsOpen = (summary) => summary?.payments_enabled === true;
export const PAYMENTS_SOON_NOTICE = 'Online payment opens soon. To change your plan, contact us.';

// Plan replies used, as a 0-100 bar; null when the plan has no limit.
export function allowanceBar(ai) {
  if (!ai || ai.allowance == null || ai.allowance < 0) return null;
  if (ai.allowance === 0) return null; // a plan without AI replies
  const used = Math.min(Number(ai.used || 0), ai.allowance);
  const percent = Math.round((used / ai.allowance) * 100);
  const leftFraction = (ai.allowance - used) / ai.allowance;
  const tone = leftFraction <= 0 ? 'error' : leftFraction <= 0.2 ? 'warn' : 'ok';
  return { percent, tone, label: `${used.toLocaleString('en-IN')} of ${ai.allowance.toLocaleString('en-IN')} AI replies used` };
}

// The one sentence that tells the owner where AI replies stand.
export function aiStatusLine(summary) {
  const ai = summary?.ai;
  if (!ai) return '';
  if (ai.allowance === 0) return 'AI replies are not included in this plan.';
  if (!ai.allowed) return ai.reason || 'AI replies are paused.';
  if (ai.source === 'legacy') return `${ai.left} AI replies left this month on your workspace quota.`;
  if (ai.source === 'none') return 'AI replies are on with no limit.';
  if (ai.trial) return `${Number(ai.left || 0).toLocaleString('en-IN')} of ${Number(ai.allowance || 0).toLocaleString('en-IN')} free trial AI replies left.`;
  if (ai.allowance === -1) return 'Your plan includes unlimited AI replies.';
  if (ai.left > 0) return `${ai.left.toLocaleString('en-IN')} plan replies left this period.`;
  return `Plan allowance used; each reply now costs ${formatInr(ai.overage_price_paise)} from the wallet.`;
}

export const planLabel = (plan) => (plan ? `${plan.name} · ${formatRupees(plan.price_inr)} a month` : 'No plan');

export const isTrial = (subscription) => Boolean(subscription?.trial && subscription.status === 'active');

const trialDate = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

// "Free trial · ends 21 Dec 2026 · AI replies 12 of 50" while the free trial runs; '' otherwise.
export function trialLine(summary) {
  const sub = summary?.subscription;
  if (!isTrial(sub)) return '';
  const cap = sub.ai_reply_cap ?? summary?.ai?.allowance ?? 0;
  const used = Math.min(Number(summary?.ai?.used || 0), cap);
  return `Free trial · ends ${trialDate(sub.current_period_end)} · AI replies ${used} of ${cap}`;
}

const day = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

// A cancelled plan keeps working until the end of the paid period.
export const cancelledLine = (sub) => (sub?.cancelled && sub.status === 'active' ? `Cancelled, works until ${day(sub.current_period_end)}` : '');

const isAiLine = (text) => /\bAI repl(y|ies)\b/i.test(text);
const counted = (n, one) => `${Number(n).toLocaleString('en-IN')} ${one}${Number(n) === 1 ? '' : 's'}`;

/**
 * The list on a plan card: { text, included }. When plans open sections
 * (`enforced`) it comes from the plan's real sections and limits, and what is
 * not included is listed last. Otherwise from the plan's own texts, as nothing
 * is locked. `labels`: [{ key, label }] in menu order.
 */
export function planLines(plan, { enforced = false, labels = [] } = {}) {
  const opens = (key) => !Array.isArray(plan.sections) || plan.sections.includes(key);
  const yes = (text) => ({ text, included: true });
  const replies = plan.ai_replies_month;
  const ai = [];
  if (replies !== 0 && (!enforced || opens('ai_brain'))) {
    const after = plan.ai_overage_price_paise > 0 ? `, then ${formatInr(plan.ai_overage_price_paise)} each` : '';
    ai.push(yes(replies === -1 ? 'Unlimited AI replies' : `${Number(replies).toLocaleString('en-IN')} AI replies a month${after}`));
  }
  const seat = plan.extra_seat_price_inr > 0 ? [yes(`Extra seat ${formatRupees(plan.extra_seat_price_inr)}`)] : [];
  if (!enforced) return [...plan.features.filter((text) => !isAiLine(text)).map(yes), ...ai, ...seat];
  const sections = labels.filter(({ key }) => key !== 'dashboard');
  return [
    ...sections.filter(({ key }) => opens(key)).map(({ label }) => yes(label)),
    ...ai, yes(counted(plan.seats_included, 'seat')), yes(counted(plan.numbers_included, 'WhatsApp number')), ...seat,
    ...sections.filter(({ key }) => !opens(key)).map(({ label }) => ({ text: label, included: false })),
  ];
}

// The date a smaller plan can be bought: the server refuses it while a bigger
// paid plan runs (DOWNGRADE_AT_RENEWAL). null when it can be bought now.
export function availableFrom(plan, subscription, current = null) {
  if (!subscription || subscription.status !== 'active' || subscription.trial || subscription.plan_code === plan.code) return null;
  return current?.sort_order != null && plan.sort_order < current.sort_order ? day(subscription.current_period_end) : null;
}

// Button text on a plan card given the current subscription. The order of the
// plans says which one is bigger, not the price (`current`: the plan held now).
export function planAction(plan, subscription, current = null) {
  if (!subscription || subscription.status !== 'active' || subscription.trial) return 'Choose plan';
  if (subscription.plan_code === plan.code) return 'Renew for a month';
  const bigger = current?.sort_order != null && plan.sort_order != null ? plan.sort_order > current.sort_order : plan.price_inr > (subscription.price_inr || 0);
  return bigger ? 'Upgrade' : 'Switch';
}

// Whole rupees between the server's limits.
export function validTopup(value, wallet) {
  const inr = Number(value);
  if (!Number.isInteger(inr)) return { ok: false, reason: 'Enter a whole number of rupees' };
  const min = wallet?.topup_min_inr ?? 100;
  const max = wallet?.topup_max_inr ?? 100000;
  if (inr < min || inr > max) return { ok: false, reason: `Between ${formatRupees(min)} and ${formatRupees(max)}` };
  return { ok: true, inr };
}

export const LEDGER_LABELS = {
  topup: 'Top-up',
  ai_overage: 'AI reply (beyond plan)',
  extra_seat: 'Extra seat',
  extra_number: 'Extra number',
  adjustment: 'Adjustment by Getnera',
  refund: 'Refund',
};
export const ledgerLabel = (reason) => LEDGER_LABELS[reason] || reason;
