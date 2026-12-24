/**
 * The Messaging API price list (collection api_plans), edited by platform staff.
 * The rules of the API are read synchronously, so the list is kept in memory
 * like otpLimits.js does: cached() answers at once and reloads in the
 * background when it is older than CACHE_MS; a save reloads it straight away.
 */
const mongoose = require('mongoose');
const { ApiPlans, Tenants } = require('../../models');
const { runAsSystem } = require('../tenantContext');
const { insertIgnore } = require('../../db/mongo');
const { PlanError, checkName, checkPrice, nextStamp, toPaise } = require('./plans');
const periods = require('./paidPeriods');

const sys = (fn) => runAsSystem(fn, 'billing:api-plans');
// Smallest plan first. This order, not the price, decides what is an upgrade.
const CODES = Object.freeze(['starter', 'growth', 'scale']);
const DEFAULTS = Object.freeze({
  starter: Object.freeze({ code: 'starter', name: 'Starter', price_inr: 299, messages_month: 10000, is_active: true }),
  growth: Object.freeze({ code: 'growth', name: 'Growth', price_inr: 799, messages_month: 30000, is_active: true }),
  scale: Object.freeze({ code: 'scale', name: 'Scale', price_inr: 1999, messages_month: 100000, is_active: true }),
});
const EDITABLE = ['name', 'price_inr', 'messages_month', 'is_active'];
const MAX_MESSAGES = 100000000;
const CACHE_MS = 15 * 1000;

let cache = null;
let cacheAt = 0;
let loading = null;

const clean = (row) => Object.freeze({
  code: row.code, name: row.name, price_inr: Number(row.price_inr), messages_month: Number(row.messages_month), is_active: row.is_active !== false,
});

/** { starter, growth, scale }, read from the database. */
async function load() {
  const rows = await sys(() => ApiPlans.find({ code: { $in: CODES } }, { _id: 0 }).lean());
  const byCode = new Map(rows.map((r) => [r.code, clean(r)]));
  cache = Object.freeze(Object.fromEntries(CODES.map((code) => [code, byCode.get(code) || DEFAULTS[code]])));
  cacheAt = Date.now();
  return cache;
}

/** The last list read (or the launch prices), for code that cannot wait. */
function cached() {
  if (Date.now() - cacheAt >= CACHE_MS && !loading && mongoose.connection.readyState === 1) {
    loading = load().catch((error) => console.error('[billing/apiPlans] Not reloaded:', error.message)).finally(() => { loading = null; });
  }
  return cache || DEFAULTS;
}

function clearCache() { cache = null; cacheAt = 0; }

/** Adds the launch plans that are missing. An existing row is never overwritten. */
async function ensureDefaultApiPlans() {
  return sys(async () => {
    let seeded = 0;
    for (const code of CODES) {
      if (await insertIgnore(ApiPlans, { ...DEFAULTS[code], created_at: new Date(), updated_at: new Date() })) seeded += 1;
    }
    await load();
    return { seeded };
  });
}

const tier = (code) => CODES.indexOf(code);

/** What a customer may buy now. */
const onSale = async () => Object.values(await load()).filter((p) => p.is_active)
  .map(({ code, name, price_inr, messages_month }) => ({ code, name, price_inr, messages_month }));

/**
 * The plan of a workspace as it holds it: the price paid, and the larger of the
 * messages bought and the messages the plan has now. Null without a plan.
 * `settings` is messagingApiGate.settingsOf(tenant).
 */
function held(settings, now = new Date()) {
  const plan = cached()[settings?.api_plan];
  if (!plan) return null;
  const period = periods.at(settings.api_plan_periods, now);
  return {
    code: plan.code,
    name: plan.name,
    price_inr: period ? period.price_paise / 100 : plan.price_inr,
    messages_month: Math.max(plan.messages_month, Number(period?.terms?.messages_month) || 0),
  };
}

const termsOf = (plan) => ({ messages_month: plan.messages_month });

// Workspaces whose plan is running, `now` included.
const runningFilter = (code, now) => ({ 'messaging_api.api_plan': code, 'messaging_api.api_plan_until': { $gt: now } });

/** The price list for staff, with how many workspaces hold each plan. */
async function listForStaff(now = new Date()) {
  const [rows, counts] = await sys(() => Promise.all([
    ApiPlans.find({ code: { $in: CODES } }, { _id: 0 }).lean(),
    Promise.all(CODES.map((code) => Tenants.countDocuments({
      status: { $ne: 'deleted' }, 'messaging_api.api_plan': code,
      $or: [{ 'messaging_api.api_plan_until': null }, { 'messaging_api.api_plan_until': { $gt: now } }],
    }))),
  ]));
  return CODES.map((code, i) => {
    const row = rows.find((r) => r.code === code);
    return { ...(row ? clean(row) : DEFAULTS[code]), updated_at: row?.updated_at || null, customers: counts[i] };
  });
}

function validate(changes) {
  const set = {};
  for (const [field, value] of Object.entries(changes)) {
    if (!EDITABLE.includes(field)) throw new PlanError(400, `Unknown field: ${field}`);
    if (field === 'name') set.name = checkName(value);
    if (field === 'price_inr') set.price_inr = checkPrice(value, 'The price');
    if (field === 'messages_month') {
      if (!Number.isInteger(value) || value < 1 || value > MAX_MESSAGES) throw new PlanError(400, 'Messages a month must be a whole number of at least 1');
      set.messages_month = value;
    }
    if (field === 'is_active') {
      if (typeof value !== 'boolean') throw new PlanError(400, 'is_active must be true or false');
      set.is_active = value;
    }
  }
  if (!Object.keys(set).length) throw new PlanError(400, 'Nothing to update');
  return set;
}

// Running plans bought before periods were kept get today's values written on
// them, so the change below cannot reach them.
async function keepRunning(plan, now) {
  const rows = await sys(() => Tenants.find({ ...runningFilter(plan.code, now), 'messaging_api.api_plan_periods.0': { $exists: false } }, { _id: 0, id: 1, messaging_api: 1 }).lean());
  for (const row of rows) {
    const until = row.messaging_api.api_plan_until;
    await sys(() => Tenants.updateOne(
      { id: row.id, 'messaging_api.api_plan': plan.code, 'messaging_api.api_plan_until': until, 'messaging_api.api_plan_periods.0': { $exists: false } },
      { $set: { 'messaging_api.api_plan_periods': [{ from: now, until, price_paise: toPaise(plan.price_inr), terms: termsOf(plan) }] } },
    ));
  }
}

/**
 * Staff edit. `expected` is the updated_at the editor saw: when the row has
 * moved on, nothing is saved (409). Returns { before, after }.
 */
async function update(code, changes, { expected = null, now = new Date() } = {}) {
  if (!CODES.includes(code)) throw new PlanError(404, 'Plan not found');
  const set = validate(changes);
  const row = await sys(() => ApiPlans.findOne({ code }, { _id: 0 }).lean());
  if (!row) throw new PlanError(404, 'Plan not found');
  const stamp = nextStamp(row.updated_at, expected, now);
  const before = clean(row);
  await keepRunning(before, now);
  const after = await sys(() => ApiPlans.findOneAndUpdate({ code, updated_at: row.updated_at }, { $set: { ...set, updated_at: stamp } }, { new: true, projection: { _id: 0 } }).lean());
  if (!after) throw new PlanError(409, 'Someone else changed this plan meanwhile. Reload and check it again.', 'PLAN_CHANGED');
  await load();
  return { before, after: clean(after) };
}

module.exports = { CODES, DEFAULTS, load, cached, clearCache, ensureDefaultApiPlans, tier, onSale, held, termsOf, listForStaff, update };
