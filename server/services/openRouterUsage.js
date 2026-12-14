const { AiReplyLogs, Tenants } = require('../models');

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
    read('credits', process.env.OPENROUTER_MANAGEMENT_KEY),
  ]);
  const k = key.data || {};
  const c = credits.data || {};
  const balance = Number.isFinite(c.total_credits) && Number.isFinite(c.total_usage)
    ? c.total_credits - c.total_usage : null;
  return {
    status: key.status, creditsStatus: credits.status, balance,
    threshold: positive(process.env.OPENROUTER_LOW_BALANCE_USD) ?? 5,
    remaining: numeric(k.limit_remaining), today: numeric(k.usage_daily),
    week: numeric(k.usage_weekly), month: numeric(k.usage_monthly), lifetime: numeric(k.usage),
  };
}

async function breakdown(from, now) {
  const group = id => ({ $group: {
    _id: id, sent: { $sum: 1 },
    tokens: { $sum: '$total_tokens' }, cost: { $sum: '$cost_usd' },
    unknown: { $sum: { $cond: [{ $isNumber: '$cost_usd' }, 0, 1] } },
  } });
  const [result] = await AiReplyLogs.aggregate([
    { $match: { created_at: { $gte: from, $lte: now }, status: 'sent' } },
    { $facet: {
      workspaces: [group('$tenant_id'), { $sort: { cost: -1, sent: -1 } }],
      models: [group('$model'), { $sort: { cost: -1, sent: -1 } }],
    } },
  ]).option({ maxTimeMS: 10000 });
  const names = await Tenants.find({ id: { $in: result.workspaces.map(w => w._id) } }, { id: 1, name: 1 }).lean();
  const byId = new Map(names.map(t => [t.id, t.name]));
  return {
    workspaces: result.workspaces.map(({ _id, ...row }) => ({ ...row, name: byId.get(_id) || 'Workspace #' + _id })),
    models: result.models.map(({ _id, ...row }) => ({ ...row, name: _id || 'No model recorded' })),
  };
}

async function snapshot(days, now = new Date()) {
  // Include today from midnight in India, matching the admin calendar.
  const day = 86400000;
  const offset = 330 * 60000;
  const from = new Date((Math.floor((now.getTime() + offset) / day) - days + 1) * day - offset);
  const [usage, logs] = await Promise.all([provider(), breakdown(from, now)]);
  return { from, now, usage, ...logs, inrPerUsd: positive(process.env.OPENROUTER_INR_PER_USD) };
}

module.exports = { snapshot };
