// Plan renewal reminder rules (views/billing/RenewalReminder.jsx). The server
// (GET /api/billing/renewals) decides what is due and counts the days in India
// time; this file only words it and remembers what was already shown today.
// No browser or Vite dependencies, so `node --test` can load it.

export const TONES = { days7: 'teal', days3: 'amber', day1: 'amber', today: 'red', expired: 'red' };
export const toneOf = (stage) => TONES[stage] || 'teal';

const days = (n) => `${n} day${n === 1 ? '' : 's'}`;

/** The sentence at the top, e.g. "Your plan expires in 3 days". */
export function headline(item) {
  if (!item) return '';
  const what = item.kind === 'api_plan' ? 'API plan' : 'plan';
  if (item.cancelled) return item.stage === 'expired' ? 'Your cancelled plan has ended' : `Cancelled, works until ${dateLabel(item.ends_at)}`;
  if (item.stage === 'expired') return item.trial ? 'Your trial has ended' : `Your ${what} has expired`;
  const verb = item.trial ? 'Your trial ends' : `Your ${what} expires`;
  return item.stage === 'today' ? `${verb} today` : `${verb} in ${days(item.days_left)}`;
}

export const daysLeftLabel = (item) => {
  if (item.stage === 'expired') return item.trial ? 'Ended' : 'Expired';
  return item.stage === 'today' ? 'Last day' : `${days(item.days_left)} left`;
};

export const dateLabel = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** The ring starts full: a month for a plan, the whole trial for a trial. */
export const ringMax = (item) => Math.max(item.trial ? 7 : 30, item.days_left || 0);
export const ringFraction = (item) => (item.stage === 'expired' ? 0 : Math.max(0, item.days_left || 0) / ringMax(item));

/** The most urgent item first. */
export const byUrgency = (items) => [...(items || [])].sort((a, b) => new Date(a.ends_at) - new Date(b.ends_at));

export const seenKey = (tenantId, userId) => `getnera_renewal_seen:${tenantId}:${userId}`;
const stageKey = (item) => `${item.kind}:${item.stage}`;

/** True when at least one item is at a stage this person has not seen today. */
export function shouldShow(items, stored, today) {
  if (!items?.length) return false;
  const seen = stored?.day === today && Array.isArray(stored.seen) ? stored.seen : [];
  return items.some((item) => !seen.includes(stageKey(item)));
}

/** What to store once the reminder was shown; another day starts a new list. */
export function markSeen(items, stored, today) {
  const seen = stored?.day === today && Array.isArray(stored.seen) ? stored.seen : [];
  return { day: today, seen: [...new Set([...seen, ...items.map(stageKey)])] };
}

export function parseSeen(raw) {
  try { return JSON.parse(raw) || null; } catch { return null; }
}

/** The new end date in the answer of POST /api/billing/orders/verify. */
export const newEndDate = (kind, verified) => (kind === 'api_plan' ? verified?.api_plan?.api_plan_until : verified?.subscription?.current_period_end) || null;

/** Fired after a verified payment; pages that show a plan load again. */
export const BILLING_CHANGED = 'getnera:billing-changed';
