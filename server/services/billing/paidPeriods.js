/**
 * What a customer paid for and until when. Every activation adds one period:
 *   { from, until, price_paise, terms }
 * price_paise is the plan price before GST that was really paid, for one plan
 * month; terms holds the allowances bought with it. Plan prices and allowances
 * can change later: a running period keeps its own. Rows older than this list
 * have no periods and use the plan as it is now; a plan change by staff writes
 * the old values on them first (apiPlans.js, plans.js).
 */
const time = (value) => new Date(value).getTime();
const list = (periods) => (Array.isArray(periods) ? periods : []);

/** The period `now` falls in, or null. */
const at = (periods, now = new Date()) => list(periods).find((p) => time(p.from) <= time(now) && time(now) < time(p.until)) || null;

/** The average price of the time left, weighted by days; `fallback` where no period says. */
function averageRate(periods, { now = new Date(), until, fallback }) {
  const start = time(now);
  const end = time(until);
  if (end <= start) return fallback;
  let covered = 0;
  let sum = 0;
  for (const p of list(periods)) {
    const ms = Math.min(time(p.until), end) - Math.max(time(p.from), start);
    if (ms <= 0) continue;
    covered += ms;
    sum += ms * Number(p.price_paise);
  }
  return (sum + Math.max(0, end - start - covered) * fallback) / Math.max(end - start, covered);
}

/** Moves the end of the last period (staff added days); periods that are over are dropped. */
function extended(periods, { until, now = new Date(), fallback }) {
  const rows = list(periods);
  const live = rows.filter((p) => time(p.until) > time(now));
  if (live.length) return [...live.slice(0, -1), { ...live[live.length - 1], until }];
  const last = rows[rows.length - 1];
  return [{ price_paise: last?.price_paise ?? fallback.price_paise, terms: last?.terms ?? fallback.terms, from: now, until }];
}

const running = (periods, now = new Date()) => list(periods).filter((p) => time(p.until) > time(now));

module.exports = { at, averageRate, extended, running };
