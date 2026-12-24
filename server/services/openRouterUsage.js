const { AiReplyLogs, AssistantUsage, Tenants } = require('../models');

const numeric = value => Number.isFinite(value) ? value : null;
const positive = value => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;

// Never forward upstream errors or key metadata to the browser.
async function read(path, key) {
  if (!key) return { status: 'unconfigured' };
  try {
    const response = await fetch('https://openrouter.ai/api/v1/' + path, {
      headers: { Authorization: 'Bearer ' + key },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if ([401, 403].includes(response.status)) return { status: 'denied' };
    if (!response.ok) return { status: 'unavailable' };
    const { data } = await response.json();
    if (!data || typeof data !== 'object') return { status: 'unavailable' };
    return { status: 'connected', data };
  } catch {
    return { status: 'unavailable' };
  }
}

async function provider() {
  const [key, credits] = await Promise.all([
    read('key', process.env.OPENROUTER_API_KEY),
    read('credits', process.env.OPENROUTER_MANAGEMENT_KEY || process.env.OPENROUTER_API_KEY),
  ]);
  const k = key.data || {};
  const c = credits.data || {};
  const balance = Number.isFinite(c.total_credits) && Number.isFinite(c.total_usage)
    ? Number((c.total_credits - c.total_usage).toFixed(10)) : null;
  return {
    status: key.status, creditsStatus: credits.status, balance,
    threshold: positive(process.env.OPENROUTER_LOW_BALANCE_USD) ?? 5,
    limit: numeric(k.limit), remaining: numeric(k.limit_remaining), today: numeric(k.usage_daily),
    week: numeric(k.usage_weekly), month: numeric(k.usage_monthly), lifetime: numeric(k.usage),
  };
}

// Only the public currency pair goes to the rate service. Share lookups across tabs.
let lastRate;
let nextLookup = 0;
let pending;
async function exchange() {
  const fixed = positive(process.env.OPENROUTER_INR_PER_USD);
  if (fixed) return { inrPerUsd: fixed, rateSource: 'Configured' };
  if (Date.now() < nextLookup) return lastRate;
  if (!pending) pending = (async () => {
    try {
      const res = await fetch('https://api.frankfurter.dev/v2/rate/USD/INR', { signal: AbortSignal.timeout(3500) });
      if (!res.ok) throw new Error();
      const { date, base, quote, rate } = await res.json();
      if (base !== 'USD' || quote !== 'INR' || !positive(rate) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error();
      lastRate = { inrPerUsd: Number(rate), rateSource: 'Frankfurter', rateDate: date };
      nextLookup = Date.now() + 3600000;
    } catch {
      nextLookup = Date.now() + 60000;
      lastRate = { ...lastRate, rateSource: lastRate ? 'Cached Frankfurter' : 'Unavailable' };
    }
    return lastRate;
  })().finally(() => { pending = null; });
  return pending;
}

async function breakdown(from, now, hourly) {
  const group = id => ({ $group: {
    _id: id, sent: { $sum: 1 },
    tokens: { $sum: '$total_tokens' }, cost: { $sum: '$cost_usd' },
    unknown: { $sum: { $cond: [{ $isNumber: '$cost_usd' }, 0, 1] } },
  } });
  const [result] = await AiReplyLogs.aggregate([
    { $match: { created_at: { $gte: from, $lte: now }, status: 'sent' } },
    { $facet: {
      series: [group({
        period: { $dateToString: { date: '$created_at', format: hourly ? '%Y-%m-%d %H:00' : '%Y-%m-%d', timezone: 'Asia/Kolkata' } },
        model: '$model',
      }), { $sort: { '_id.period': 1 } }],
      workspaces: [group('$tenant_id'), { $sort: { cost: -1, sent: -1 } }],
      models: [group('$model'), { $sort: { cost: -1, sent: -1 } }],
    } },
  ]).option({ maxTimeMS: 10000 });
  const names = await Tenants.find({ id: { $in: result.workspaces.map(w => w._id) } }, { id: 1, name: 1 }).lean();
  const byId = new Map(names.map(t => [t.id, t.name]));
  return {
    series: result.series.map(({ _id, ...row }) => ({ ...row, period: _id.period, name: _id.model || 'No model recorded' })),
    workspaces: result.workspaces.map(({ _id, ...row }) => ({ ...row, name: byId.get(_id) || 'Workspace #' + _id })),
    models: result.models.map(({ _id, ...row }) => ({ ...row, name: _id || 'No model recorded' })),
  };
}

// Our own assistant key (services/assistantModel.js): never part of the reply figures above.
async function assistantUsage(from, now) {
  const rows = await AssistantUsage.aggregate([
    { $match: { created_at: { $gte: from, $lte: now }, calls: { $gt: 0 } } },
    { $group: {
      _id: { feature: '$feature', panel: '$panel' }, requests: { $sum: 1 },
      input_tokens: { $sum: '$input_tokens' }, output_tokens: { $sum: '$output_tokens' }, cost: { $sum: '$cost_usd' },
      unknown: { $sum: { $cond: [{ $isNumber: '$cost_usd' }, 0, 1] } },
    } },
    { $sort: { '_id.feature': 1, '_id.panel': 1 } },
  ]).option({ maxTimeMS: 10000 });
  return rows.map(({ _id, ...row }) => ({ feature: _id.feature, panel: _id.panel, ...row }));
}

async function snapshot(days, now = new Date()) {
  // Include today from midnight in India, matching the admin calendar.
  const day = 86400000;
  const offset = 330 * 60000;
  const from = new Date((Math.floor((now.getTime() + offset) / day) - days + 1) * day - offset);
  const [usage, logs, rate, assistant] = await Promise.all([provider(), breakdown(from, now, days === 1), exchange(), assistantUsage(from, now)]);
  return { from, now, usage, ...logs, ...rate, assistant };
}

module.exports = { snapshot };
