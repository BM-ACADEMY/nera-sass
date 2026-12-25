/**
 * Which sections of the app a workspace has now, by its plan. The one place
 * that answers this: requireSection and requirePermission (permissions.js),
 * the background work (campaigns, AI replies, calendar), the sidebar counts and
 * the panels all ask here.
 *
 *   final access = workspace type AND plan AND the person's own sections
 *
 * PLAN_ACCESS_MODE
 *   off     (default) no plan check at all: the app behaves as before plans
 *           decided anything
 *   report  nothing is refused, paused or hidden; what would have been is
 *           counted in plan_access_reports (route or job name and a number,
 *           never message text, phone numbers or ids of people)
 *   on      sections outside the plan are refused with 403 PLAN_LOCKED
 *
 * What opens a section: the running plan (`sections` on the plan, or what was
 * bought with it: plans.withTerms), or an extra section staff opened until a
 * date (tenants.extra_sections). A plan without `sections` opens everything.
 * The dashboard and pages without a section (WhatsApp Number, Team, Support,
 * Billing, Settings) are always open. api_only workspaces are not affected.
 */
const { AuditEvents, BillingOrders, PlanAccessReports, Plans, Subscriptions, Tenants } = require('../models');
const { runAsSystem, currentTenantId, runAsTenant } = require('./tenantContext');
const { SECTIONS, SECTION_LABELS, cleanSections } = require('./permissions');
const workspaceType = require('./workspaceType');
const plansService = require('./billing/plans');
const subscriptions = require('./billing/subscriptions');
const periods = require('./billing/paidPeriods');
const { notifyWorkspace } = require('./realtime');

const MODES = ['off', 'report', 'on'];
const ALWAYS_OPEN = 'dashboard';
const PLAN_SECTIONS = plansService.PLAN_SECTIONS;
const EXTRA_MAX_DAYS = 366;

let warned = false;
function mode() {
  const value = String(process.env.PLAN_ACCESS_MODE || 'off').trim().toLowerCase();
  if (MODES.includes(value)) return value;
  if (!warned) console.error(`[plan access] PLAN_ACCESS_MODE must be off, report or on; "${value}" is read as off`);
  warned = true;
  return 'off';
}
const enforced = () => mode() === 'on';

/** Extra sections staff opened for this workspace that still run. */
const runningExtras = (tenant, now = new Date()) => (Array.isArray(tenant?.extra_sections) ? tenant.extra_sections : [])
  .filter((row) => PLAN_SECTIONS.includes(row?.section) && new Date(row.until) > now);

/**
 * What a workspace has at `now`, whatever the mode says. Pure.
 *   state: api_only | plan | trial | cancelled | ended | none
 *   until: when the plan ends (null without a running plan)
 *   open:  Set of section keys, the dashboard included
 */
function compute({ tenant, subscription, plan, now = new Date() }) {
  if (workspaceType.isApiOnly(tenant)) {
    return { state: 'api_only', until: null, plan: null, subscription: subscription || null, extras: [], open: new Set(workspaceType.API_ONLY_SECTIONS) };
  }
  const live = subscriptions.isLive(subscription, now);
  const extras = runningExtras(tenant, now);
  let state = subscription ? 'ended' : 'none';
  let opened = [];
  if (live) {
    state = subscription.trial ? 'trial' : subscription.status === 'cancelled' ? 'cancelled' : 'plan';
    // A plan row that is gone keeps what was bought; without either, everything.
    const bought = periods.at(subscription.periods, now)?.terms?.sections;
    opened = (plan ? plan.sections : bought) || PLAN_SECTIONS;
  }
  return {
    state,
    until: live ? new Date(subscription.current_period_end) : null,
    plan: live ? plan || null : null,
    subscription: subscription || null,
    extras,
    open: new Set([ALWAYS_OPEN, ...opened, ...extras.map((row) => row.section)]),
  };
}

const TENANT_FIELDS = { _id: 0, id: 1, name: 1, workspace_type: 1, extra_sections: 1 };
const loadTenant = (id) => runAsSystem(() => Tenants.findOne({ id: Number(id) }, TENANT_FIELDS).lean(), 'plan-access');

/** Reads the workspace's access from the database. Throws when it cannot. */
async function load({ tenant = null, tenantId = null, now = new Date() } = {}) {
  const id = Number(tenant?.id ?? tenantId ?? currentTenantId());
  const row = tenant || await loadTenant(id);
  if (!row) throw new Error(`Workspace ${id} not found`);
  if (workspaceType.isApiOnly(row)) return compute({ tenant: row, now });
  return runAsTenant(id, async () => {
    const live = await subscriptions.active(null, now);
    const subscription = live?.subscription || await subscriptions.current();
    return compute({ tenant: row, subscription, plan: live?.plan || null, now });
  });
}

/** The access of one request: read once, however many checks ask for it. */
function forRequest(req) {
  if (!req.planAccessPromise) {
    req.planAccessPromise = load({ tenant: req.tenant });
    req.planAccessPromise.catch(() => {}); // every check that awaits it handles the error
  }
  return req.planAccessPromise;
}

// ── Which plan opens a section ───────────────────────────
const opens = (plan, section) => !plan.sections || plan.sections.includes(section);
const cheapestOf = (list, sections) => list
  .filter((plan) => plan.is_active && sections.some((section) => opens(plan, section)))
  .sort((a, b) => a.price_inr - b.price_inr || a.sort_order - b.sort_order)[0] || null;
const publicChoice = (plan) => plan && { code: plan.code, name: plan.name, price_inr: plan.price_inr, gst_paise: plan.gst_paise, total_paise: plan.total_paise };

/** The cheapest plan on sale that opens one of the sections, or null. */
async function planFor(...sections) {
  return publicChoice(cheapestOf(await plansService.listPlans(), sections.flat()));
}

const lockedMessage = (section, plan) => (plan
  ? `${SECTION_LABELS[section]} is not included in your plan. It is included in the ${plan.name} plan.`
  : `${SECTION_LABELS[section]} is not included in your plan.`);

/** The body of a 403 answer. */
async function lockedBody(sections) {
  const plan = await planFor(sections);
  const section = sections[0];
  return { error: lockedMessage(section, plan), code: 'PLAN_LOCKED', section, sections, plan };
}
const UNAVAILABLE = Object.freeze({ error: 'We could not check your plan right now. Please try again in a moment.', code: 'PLAN_CHECK_FAILED', retry: true });

// ── Report mode ──────────────────────────────────────────
const indiaDay = (now) => new Date(now.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);

/** Counts one action that "on" would have stopped. Never throws, never slows the caller. */
function note({ tenantId, kind, what, section, now = new Date() }) {
  const id = Number(tenantId ?? currentTenantId());
  const key = { day: indiaDay(now), kind: String(kind), what: String(what).slice(0, 160), section: String(section) };
  const write = () => runAsTenant(id, () => PlanAccessReports.updateOne(key, { $inc: { count: 1 }, $set: { last_at: now }, $setOnInsert: { first_at: now } }, { upsert: true }));
  // Two first writes at once: the second one finds the row on its next try.
  return write().catch((error) => (error.code === 11000 ? write() : Promise.reject(error)))
    .catch((error) => console.error('[plan access] Could not note a would-be lock:', error.message));
}

// ── Checks ───────────────────────────────────────────────
/**
 * May this workspace use `section` now? For work outside a request (jobs,
 * incoming messages) and for one step inside a route.
 *   { ok: true }
 *   { ok: false, code: 'PLAN_LOCKED', section, reason }
 *   { ok: false, code: 'PLAN_CHECK_FAILED', reason }   try again later
 * `kind` and `what` name the action for report mode.
 */
async function allows(section, { req = null, tenant = null, tenantId = null, kind = 'job', what = section, now = new Date() } = {}) {
  const current = mode();
  if (current === 'off') return { ok: true };
  let access;
  try {
    access = req ? await forRequest(req) : await load({ tenant, tenantId, now });
  } catch (error) {
    console.error('[plan access] Could not read the plan:', error.message);
    return current === 'on' ? { ok: false, code: UNAVAILABLE.code, reason: UNAVAILABLE.error } : { ok: true };
  }
  if (access.state === 'api_only' || access.open.has(section)) return { ok: true };
  if (current === 'report') {
    note({ tenantId: tenant?.id ?? tenantId ?? req?.tenant?.id, kind, what, section, now });
    return { ok: true };
  }
  return { ok: false, code: 'PLAN_LOCKED', section, reason: `${SECTION_LABELS[section]} is not included in this workspace's plan` };
}

/** Whether a plan (any plan) runs: for system messages that belong to a paying workspace. */
async function planRuns({ req = null, tenant = null, tenantId = null, kind = 'job', what = 'plan' } = {}) {
  const current = mode();
  if (current === 'off') return { ok: true };
  try {
    const access = req ? await forRequest(req) : await load({ tenant, tenantId });
    if (access.state === 'api_only' || access.until || access.extras.length) return { ok: true };
  } catch (error) {
    console.error('[plan access] Could not read the plan:', error.message);
    return current === 'on' ? { ok: false, code: UNAVAILABLE.code, reason: UNAVAILABLE.error } : { ok: true };
  }
  if (current === 'report') {
    note({ tenantId: tenant?.id ?? tenantId ?? req?.tenant?.id, kind, what, section: 'any' });
    return { ok: true };
  }
  return { ok: false, code: 'PLAN_LOCKED', section: null, reason: 'This workspace has no running plan' };
}

// The route as it is written in the code (/api/leads/:id), never the address
// with its ids and search words.
const routeName = (req) => `${req.method} ${(req.baseUrl || '')}${typeof req.route?.path === 'string' ? req.route.path : ''}`;

/**
 * The plan part of requireSection / requirePermission. `sections`: the ones
 * this person has, out of those the route accepts; one open section is enough.
 * Calls next() or answers.
 */
async function gate(req, res, next, sections) {
  const current = mode();
  if (current === 'off') return next();
  let access;
  try {
    access = await forRequest(req);
    if (access.state === 'api_only' || sections.some((section) => access.open.has(section))) return next();
    if (current === 'report') {
      note({ tenantId: req.tenant?.id, kind: req.identity?.kind === 'service' ? 'service' : 'route', what: routeName(req), section: sections[0] });
      return next();
    }
    return res.status(403).json(await lockedBody(sections));
  } catch (error) {
    if (current !== 'on') return next();
    console.error('[plan access] Could not read the plan:', error.message);
    return res.status(503).set('Retry-After', '5').json(UNAVAILABLE);
  }
}

/** The sections this request may show data of: used where one answer mixes several. */
async function openSections(req) {
  if (!enforced()) return new Set(SECTIONS);
  return (await forRequest(req)).open;
}

/** What GET /api/tenant tells the panel. It has no plan list of its own. */
async function forPanel(req) {
  const everything = { enforced: false, open: [...SECTIONS], extras: [], locked: [], state: null, until: null, next_change_at: null, plan: null };
  if (!enforced() || workspaceType.isApiOnly(req.tenant)) return everything;
  const access = await forRequest(req);
  const list = await plansService.listPlans();
  const changes = [access.until, ...access.extras.map((row) => new Date(row.until))].filter(Boolean).map(Number);
  return {
    enforced: true,
    state: access.state,
    plan: access.plan && { code: access.plan.code, name: access.plan.name },
    until: access.until,
    extras: access.extras.map((row) => row.section),
    next_change_at: changes.length ? new Date(Math.min(...changes)) : null,
    open: SECTIONS.filter((section) => access.open.has(section)),
    locked: SECTIONS.filter((section) => !access.open.has(section)).map((section) => ({ section, label: SECTION_LABELS[section], plan: publicChoice(cheapestOf(list, [section])) })),
  };
}

/** Every section with why it is open or locked, for the staff's workspace page. */
async function explain(tenant, now = new Date()) {
  const access = await load({ tenant, now });
  const planName = access.plan?.name || access.subscription?.plan_name || null;
  const why = (section) => {
    if (access.state === 'api_only') return access.open.has(section) ? 'API-only workspace' : 'Not part of an API-only workspace';
    if (section === ALWAYS_OPEN) return 'Always open';
    const extra = access.extras.find((row) => row.section === section);
    const byPlan = access.until && (!access.plan || opens(access.plan, section)) && access.open.has(section);
    if (byPlan) return access.plan && !access.plan.sections ? `${planName}: no sections chosen, so everything is open` : `Included in ${planName}`;
    if (extra) return 'Opened by staff';
    if (access.state === 'none') return 'No plan';
    if (access.state === 'ended') return `${planName} has ended`;
    return `Not included in ${planName}`;
  };
  return {
    mode: mode(),
    state: access.state,
    plan: access.plan ? { code: access.plan.code, name: access.plan.name } : null,
    last_plan: access.subscription?.plan_name || null,
    until: access.until || access.subscription?.current_period_end || null,
    sections: SECTIONS.map((section) => ({
      section, label: SECTION_LABELS[section], open: access.open.has(section), why: why(section),
      extra_until: access.extras.find((row) => row.section === section)?.until || null,
    })),
    extras: access.extras,
  };
}

const HISTORY = {
  SUBSCRIPTION_GRANTED: (meta) => `Staff gave the ${meta.plan_code} plan`,
  SUBSCRIPTION_TRIAL_STARTED: (meta) => `Free trial started (${meta.days} days)`,
  SUBSCRIPTION_EXTENDED: (meta) => `Staff added ${meta.days} days`,
  PLAN_SECTION_OPENED: (meta) => `Staff opened ${SECTION_LABELS[meta.section] || meta.section} until ${new Date(meta.until).toISOString().slice(0, 10)}`,
};

/** The last changes of a workspace's plan: payments, grants, trial, extra sections, expiry. Newest first. */
async function history(tenantId, limit = 10) {
  const id = Number(tenantId);
  const [events, orders, ended] = await runAsSystem(() => Promise.all([
    AuditEvents.find({ tenant_id: id, event: { $in: Object.keys(HISTORY) } }, { _id: 0, event: 1, meta: 1, actor_name: 1, created_at: 1 }).sort({ created_at: -1 }).limit(limit).lean(),
    BillingOrders.find({ tenant_id: id, purpose: 'subscription', fulfilled_at: { $ne: null } }, { _id: 0, plan_code: 1, fulfilled_at: 1, amount_paise: 1 }).sort({ fulfilled_at: -1 }).limit(limit).lean(),
    Subscriptions.find({ tenant_id: id, current_period_end: { $lte: new Date() } }, { _id: 0, plan_name: 1, current_period_end: 1, cancelled_at: 1 }).lean(),
  ]), 'plan-access');
  return [
    ...events.map((row) => ({ at: row.created_at, text: HISTORY[row.event](row.meta || {}), by: row.actor_name || null, note: row.meta?.note || null })),
    ...orders.map((row) => ({ at: row.fulfilled_at, text: `Paid ₹${(row.amount_paise / 100).toLocaleString('en-IN')} for the ${row.plan_code} plan`, by: null, note: null })),
    ...ended.map((row) => ({ at: row.current_period_end, text: `The ${row.plan_name} plan ended${row.cancelled_at ? ' (cancelled by the customer)' : ''}`, by: null, note: null })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);
}

class ExtraError extends Error {
  constructor(message) { super(message); this.status = 400; }
}

/** Opens one more section for one workspace until a date. Never closes one: a later date wins. */
async function openExtra({ tenantId, section, until, reason, staffId = null, now = new Date() }) {
  const [key] = cleanSections([section]);
  if (!key || !PLAN_SECTIONS.includes(key)) throw new ExtraError('Choose one of the sections');
  const end = new Date(until);
  if (Number.isNaN(end.getTime()) || end <= now) throw new ExtraError('Choose a date in the future');
  if (end - now > EXTRA_MAX_DAYS * subscriptions.DAY_MS) throw new ExtraError('Choose a date within one year');
  const note_ = String(reason || '').trim();
  if (note_.length < 3 || note_.length > 300) throw new ExtraError('A reason of 3 to 300 characters is required');
  const tenant = await loadTenant(tenantId);
  if (!tenant) throw Object.assign(new ExtraError('Workspace not found'), { status: 404 });
  const same = runningExtras(tenant, now).find((row) => row.section === key);
  if (same && new Date(same.until) >= end) throw new ExtraError(`${SECTION_LABELS[key]} is already open for this workspace until a later date`);
  const row = { section: key, until: end, reason: note_, granted_by: staffId, granted_at: now };
  // One update: two people opening different sections at once both keep theirs.
  await runAsSystem(async () => {
    await Tenants.updateOne({ id: Number(tenantId), extra_sections: { $not: { $type: 'array' } } }, { $set: { extra_sections: [] } });
    await Tenants.updateOne({ id: Number(tenantId) }, { $push: { extra_sections: { $each: [row], $slice: -50 } }, $set: { updated_at: now } });
  }, 'plan-access');
  return row;
}

/** Tells every open tab of a workspace that its plan or sections may have changed. */
const announce = (tenantId, reason) => runAsTenant(Number(tenantId), () => notifyWorkspace('workspace:changed', { reason }));

/** Written to the log at start: a mode that is on with plans that do not fit it. */
async function startupWarnings() {
  if (!enforced()) return [];
  const rows = await runAsSystem(() => Plans.find({}, { _id: 0, code: 1, sections: 1, ai_replies_month: 1 }).lean(), 'plan-access');
  return rows.flatMap((plan) => {
    if (!Array.isArray(plan.sections)) return [`Plan "${plan.code}" has no sections, so it opens everything. Run migration 047 or tick them in Plans & prices.`];
    if (plan.ai_replies_month !== 0 && !plan.sections.includes('ai_brain')) return [`Plan "${plan.code}" includes AI replies but not AI Brain, so new customers cannot use them. For Desk run scripts/desk-ai-replies.js.`];
    return [];
  });
}

module.exports = {
  announce, startupWarnings, MODES, ALWAYS_OPEN, PLAN_SECTIONS, UNAVAILABLE, mode, enforced, compute, load, forRequest, planFor, lockedBody, allows, planRuns, gate,
  openSections, forPanel, explain, history, openExtra, runningExtras, note,
};
