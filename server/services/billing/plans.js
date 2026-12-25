/**
 * Plan catalogue. Prices and allowances are read from the `plans` collection
 * every time, so platform staff can change them without a deploy. The
 * defaults below are only used to seed an empty catalogue (migration 037 or
 * ensureDefaultPlans at startup); after that the database wins.
 */
const { BillingOrders, Plans, Subscriptions } = require('../../models');
const { runAsSystem } = require('../tenantContext');
const { insertIgnore } = require('../../db/mongo');
const { SECTIONS } = require('../permissions');

// The sections a plan can open. The dashboard is always open (planAccess.js).
const PLAN_SECTIONS = Object.freeze(SECTIONS.filter((key) => key !== 'dashboard'));
const DESK_SECTIONS = ['leads', 'sales_tasks', 'inbox', 'followups'];
const WHATSAPP_SECTIONS = [...DESK_SECTIONS, 'templates', 'campaigns', 'ai_brain'];
const inOrder = (keys) => PLAN_SECTIONS.filter((key) => keys.includes(key));

const DEFAULT_PLANS = Object.freeze([
  {
    code: 'desk', name: 'Desk', price_inr: 799, sort_order: 1,
    description: 'Inbox and lead desk for one person.',
    ai_replies_month: 200, ai_overage_price_paise: 100,
    seats_included: 1, numbers_included: 1, extra_seat_price_inr: 299, extra_number_price_inr: 499,
    features: ['Shared inbox', 'Leads and follow-ups', '200 AI replies a month'],
    sections: inOrder(DESK_SECTIONS),
  },
  {
    code: 'whatsapp', name: 'WhatsApp', price_inr: 1999, sort_order: 2,
    description: 'WhatsApp campaigns, templates and the AI Brain.',
    ai_replies_month: 1000, ai_overage_price_paise: 100,
    seats_included: 2, numbers_included: 1, extra_seat_price_inr: 299, extra_number_price_inr: 499,
    features: ['Everything in Desk', 'WhatsApp campaigns and templates', 'AI Brain', '1,000 AI replies a month', '2 seats'],
    sections: inOrder(WHATSAPP_SECTIONS),
  },
  {
    code: 'complete', name: 'Complete', price_inr: 3999, sort_order: 3,
    description: 'The whole platform for a growing team.',
    ai_replies_month: 3000, ai_overage_price_paise: 100,
    seats_included: 5, numbers_included: 2, extra_seat_price_inr: 299, extra_number_price_inr: 499,
    features: ['Everything in WhatsApp', '3,000 AI replies a month', '5 seats', '2 WhatsApp numbers', 'Reports and calendar'],
    sections: [...PLAN_SECTIONS],
  },
]);

class PlanError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// What a customer sees: the price list without internal metadata.
function publicPlan(plan) {
  if (!plan) return null;
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description || '',
    price_inr: Number(plan.price_inr),
    price_paise: toPaise(plan.price_inr),
    gst_paise: withGst(toPaise(plan.price_inr)).gst_paise,
    total_paise: withGst(toPaise(plan.price_inr)).total_paise,
    gst_rate_percent: gstRatePercent(),
    currency: plan.currency || 'INR',
    billing_cycle: plan.billing_cycle || 'monthly',
    ai_replies_month: Number(plan.ai_replies_month ?? 0),
    ai_overage_price_paise: Number(plan.ai_overage_price_paise ?? 0),
    seats_included: Number(plan.seats_included ?? 1),
    numbers_included: Number(plan.numbers_included ?? 1),
    extra_seat_price_inr: Number(plan.extra_seat_price_inr ?? 0),
    extra_number_price_inr: Number(plan.extra_number_price_inr ?? 0),
    features: Array.isArray(plan.features) ? plan.features : [],
    // What the plan opens; null = never chosen, which opens everything.
    sections: Array.isArray(plan.sections) ? inOrder(plan.sections) : null,
    is_active: plan.is_active !== false,
    sort_order: Number(plan.sort_order ?? 0),
  };
}

const toPaise = (inr) => Math.round(Number(inr) * 100);

// GST is added on top of the listed plan price (18% unless GST_RATE_PERCENT says otherwise).
const gstRatePercent = () => {
  const rate = Number(process.env.GST_RATE_PERCENT ?? 18);
  return Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : 18;
};
/** Splits a pre-tax amount into base, GST and the total the customer pays (all paise, whole numbers). */
function withGst(basePaise) {
  const base = Math.round(Number(basePaise));
  const rate = gstRatePercent();
  const gst = Math.round((base * rate) / 100);
  return { base_paise: base, gst_paise: gst, total_paise: base + gst, gst_rate_percent: rate };
}

// Seeds the three default plans when the catalogue is empty. Idempotent:
// an existing code is never overwritten, so edited prices survive restarts.
async function ensureDefaultPlans() {
  return runAsSystem(async () => {
    const existing = await Plans.countDocuments({});
    if (existing > 0) return { seeded: 0 };
    let seeded = 0;
    for (const plan of DEFAULT_PLANS) {
      const inserted = await insertIgnore(Plans, { ...plan, is_active: true, created_at: new Date(), updated_at: new Date() });
      if (inserted) seeded += 1;
    }
    return { seeded };
  }, 'billing:plans');
}

async function listPlans({ includeInactive = false } = {}) {
  const filter = includeInactive ? {} : { is_active: { $ne: false } };
  const rows = await runAsSystem(() => Plans.find(filter, { _id: 0 }).sort({ sort_order: 1, price_inr: 1 }).lean(), 'billing:plans');
  return rows.map(publicPlan);
}

async function planByCode(code) {
  const value = String(code || '').trim().toLowerCase();
  if (!value) return null;
  const plan = await runAsSystem(() => Plans.findOne({ code: value }, { _id: 0 }).lean(), 'billing:plans');
  return publicPlan(plan);
}

async function planById(id) {
  const n = Number(id);
  if (!Number.isInteger(n)) return null;
  const plan = await runAsSystem(() => Plans.findOne({ id: n }, { _id: 0 }).lean(), 'billing:plans');
  return publicPlan(plan);
}

// ── Staff edits (routes/adminPlans.js) ───────────────────
const MAX_PRICE_INR = 10000000;
const twoDecimals = (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

function checkName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 60) throw new PlanError(400, 'The name must have 1 to 60 characters');
  return name;
}

/** Rupees before GST: at least 1 (or 0 = not sold, where allowed), at most 2 decimals. */
function checkPrice(value, label, { zero = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value > MAX_PRICE_INR || !twoDecimals(value) || (value < 1 && !(zero && value === 0))) {
    throw new PlanError(400, `${label} must be at least ₹1 with at most 2 decimals${zero ? ', or 0 when it is not sold' : ''}`);
  }
  return Math.round(value * 100) / 100;
}

/** The new updated_at, or 409 when the row is not the one the editor saw. */
function nextStamp(current, expected, now) {
  const ms = current ? new Date(current).getTime() : 0;
  if (!expected || new Date(expected).getTime() !== ms) throw new PlanError(409, 'Someone else changed this plan meanwhile. Reload and check it again.', 'PLAN_CHANGED');
  return new Date(Math.max(now.getTime(), ms + 1));
}

const wholeNumber = (value, label, min = 0) => {
  if (!Number.isInteger(value) || value < min || value > 100000000) throw new PlanError(400, `${label} must be a whole number of at least ${min}`);
  return value;
};

const EDITORS = {
  name: checkName,
  description(value) {
    if (typeof value !== 'string' || value.length > 500) throw new PlanError(400, 'The description can have at most 500 characters');
    return value.trim();
  },
  price_inr: (value) => checkPrice(value, 'The price'),
  extra_seat_price_inr: (value) => checkPrice(value, 'The extra seat price', { zero: true }),
  extra_number_price_inr: (value) => checkPrice(value, 'The extra number price', { zero: true }),
  ai_replies_month: (value) => (value === -1 ? -1 : wholeNumber(value, 'AI replies')),
  ai_overage_price_paise: (value) => wholeNumber(value, 'The price of an extra AI reply'),
  seats_included: (value) => wholeNumber(value, 'Seats', 1),
  numbers_included: (value) => wholeNumber(value, 'WhatsApp numbers', 1),
  features(value) {
    if (!Array.isArray(value) || value.length > 30 || value.some((f) => typeof f !== 'string' || f.length > 200)) throw new PlanError(400, 'Features must be a list of short texts');
    return value.map((f) => f.trim()).filter(Boolean);
  },
  sections(value) {
    if (!Array.isArray(value) || !value.length || value.some((key) => !PLAN_SECTIONS.includes(key)) || new Set(value).size !== value.length) {
      throw new PlanError(400, 'Tick at least one section, each one from the list');
    }
    return inOrder(value);
  },
  is_active(value) {
    if (typeof value !== 'boolean') throw new PlanError(400, 'is_active must be true or false');
    return value;
  },
};

// The allowances a customer buys with a plan. A plan whose sections were never
// chosen leaves them out: the customer then follows the plan (updatePlan fills
// them in before the first choice reaches running customers).
const termsOf = (plan) => ({
  ai_replies_month: plan.ai_replies_month,
  ai_overage_price_paise: plan.ai_overage_price_paise,
  seats_included: plan.seats_included,
  numbers_included: plan.numbers_included,
  ...(plan.sections ? { sections: [...plan.sections] } : {}),
});

/** The plan with the better of what was bought and what the plan gives now. */
function withTerms(plan, terms) {
  if (!plan || !terms) return plan;
  const more = (a, b) => (a === -1 || b === -1 ? -1 : Math.max(a, b));
  const bought = Array.isArray(terms.sections) ? terms.sections : [];
  return {
    ...plan,
    sections: plan.sections ? inOrder([...plan.sections, ...bought]) : null,
    ai_replies_month: more(plan.ai_replies_month, Number(terms.ai_replies_month ?? 0)),
    ai_overage_price_paise: Math.min(plan.ai_overage_price_paise, Number(terms.ai_overage_price_paise ?? Infinity)),
    seats_included: Math.max(plan.seats_included, Number(terms.seats_included || 0)),
    numbers_included: Math.max(plan.numbers_included, Number(terms.numbers_included || 0)),
  };
}

const runningOn = (planId, now) => ({ plan_id: planId, status: { $in: ['active', 'cancelled'] }, current_period_end: { $gt: now } });

// Running subscriptions from before periods were kept get the values of today
// written on them, so the change below cannot reach them.
async function keepRunning(plan, now) {
  const noPeriods = { 'periods.0': { $exists: false } };
  const rows = await runAsSystem(() => Subscriptions.find({ ...runningOn(plan.id, now), ...noPeriods }, { _id: 0, id: 1, price_inr: 1, current_period_start: 1, current_period_end: 1 }).lean(), 'billing:plans');
  for (const row of rows) {
    const period = { from: row.current_period_start, until: row.current_period_end, price_paise: toPaise(row.price_inr ?? plan.price_inr), terms: termsOf(plan) };
    await runAsSystem(() => Subscriptions.updateOne({ id: row.id, plan_id: plan.id, current_period_end: row.current_period_end, ...noPeriods }, { $set: { periods: [period] } }), 'billing:plans');
  }
}

/**
 * Writes `sections` on the terms of running periods and unpaid orders of a plan
 * where they are missing. Existing terms are never changed. Returns the counts.
 */
async function fillSections(planId, sections, { now = new Date(), apply = true } = {}) {
  const missing = { until: { $gt: now }, 'terms.sections': { $exists: false } };
  const running = { ...runningOn(planId, now), periods: { $elemMatch: missing } };
  const unpaid = { purpose: 'subscription', plan_id: planId, status: { $in: ['created', 'failed', 'paid'] }, 'meta.terms': { $type: 'object' }, 'meta.terms.sections': { $exists: false } };
  return runAsSystem(async () => {
    const found = { periods: await Subscriptions.countDocuments(running), orders: await BillingOrders.countDocuments(unpaid) };
    if (apply && found.periods) {
      await Subscriptions.updateMany(running, { $set: { 'periods.$[p].terms.sections': [...sections] } }, { arrayFilters: [{ 'p.until': { $gt: now }, 'p.terms.sections': { $exists: false } }] });
    }
    if (apply && found.orders) await BillingOrders.updateMany(unpaid, { $set: { 'meta.terms.sections': [...sections] } });
    return found;
  }, 'billing:plans');
}

/** Workspaces with a running period on this plan. */
const tenantsOn = (planId, now = new Date()) => runAsSystem(() => Subscriptions.distinct('tenant_id', runningOn(planId, now)), 'billing:plans');

/** The price list for staff: also the inactive plans, and how many workspaces are on each. */
async function listForStaff(now = new Date()) {
  const rows = await runAsSystem(() => Plans.find({}, { _id: 0 }).sort({ sort_order: 1, price_inr: 1 }).lean(), 'billing:plans');
  const customers = await runAsSystem(() => Promise.all(rows.map((row) => Subscriptions.countDocuments(runningOn(row.id, now)))), 'billing:plans');
  return rows.map((row, i) => ({ ...publicPlan(row), updated_at: row.updated_at || null, customers: customers[i] }));
}

/**
 * Staff edit. `expected` is the updated_at the editor saw: when the row has
 * moved on, nothing is saved (409). Returns { before, after }.
 */
async function updatePlan(id, changes, { expected = null, now = new Date() } = {}) {
  const set = {};
  for (const [field, value] of Object.entries(changes || {})) {
    if (!Object.hasOwn(EDITORS, field)) throw new PlanError(400, `Unknown field: ${field}`);
    set[field] = EDITORS[field](value);
  }
  if (!Object.keys(set).length) throw new PlanError(400, 'Nothing to update');
  const row = await runAsSystem(() => Plans.findOne({ id: Number(id) }, { _id: 0 }).lean(), 'billing:plans');
  if (!row) throw new PlanError(404, 'Plan not found');
  const stamp = nextStamp(row.updated_at, expected, now);
  const before = publicPlan(row);
  await keepRunning(before, now);
  // Until now these customers had what the plan opened: they keep it until their period ends.
  if (set.sections) await fillSections(row.id, before.sections || PLAN_SECTIONS, { now });
  const after = await runAsSystem(() => Plans.findOneAndUpdate({ id: row.id, updated_at: row.updated_at }, { $set: { ...set, updated_at: stamp } }, { new: true, projection: { _id: 0 } }).lean(), 'billing:plans');
  if (!after) throw new PlanError(409, 'Someone else changed this plan meanwhile. Reload and check it again.', 'PLAN_CHANGED');
  return { before, after: publicPlan(after) };
}

module.exports = {
  DEFAULT_PLANS, PLAN_SECTIONS, PlanError, publicPlan, toPaise, withGst, gstRatePercent, ensureDefaultPlans, listPlans, planByCode, planById,
  checkName, checkPrice, nextStamp, termsOf, withTerms, keepRunning, fillSections, tenantsOn, listForStaff, updatePlan,
};
