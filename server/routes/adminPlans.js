/**
 * Admin panel "Plans & prices" (/api/admin/billing): the full-app plans
 * (services/billing/plans.js) and the Messaging API plans (apiPlans.js).
 * View with platform.billing.view, change with platform.billing.manage plus the
 * person's own login password.
 *
 * PATCH body: { changes: { field: value }, updated_at, password }. updated_at is
 * the value the editor loaded; when the plan has changed since, nothing is
 * saved (409 PLAN_CHANGED). Running customers keep what they paid for.
 */
const { AuditEvents, Users } = require('../models');
const audit = require('../services/audit');
const { apiPlans, plans } = require('../services/billing');
const { confirmPassword } = require('../services/stepUp');
const passwordAttempts = require('../services/passwordAttempts');
const { runAsSystem } = require('../services/tenantContext');
const planAccess = require('../services/planAccess');

const LOCKED_OUT = `Too many wrong passwords. Try again in ${passwordAttempts.LOCK_MINUTES} minutes.`;
const BODY_FIELDS = ['changes', 'updated_at', 'password'];
const KINDS = {
  full: { event: audit.EVENTS.PLAN_UPDATED, targetType: 'plan', what: 'plan' },
  api: { event: audit.EVENTS.API_PLAN_UPDATED, targetType: 'api_plan', what: 'Messaging API plan' },
};
const HISTORY_LIMIT = 50;

module.exports = function registerAdminPlanRoutes(router, { permit, fail }) {
  const view = permit('platform.billing.view');
  const manage = permit('platform.billing.manage');
  const handle = (fn) => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await fn(req, res);
    } catch (error) {
      fail(res, error);
    }
  };

  router.get('/billing/plans', view, handle(async (req, res) => {
    res.json({ plans: await plans.listForStaff(), gst_rate_percent: plans.gstRatePercent() });
  }));

  router.get('/billing/api-plans', view, handle(async (req, res) => {
    res.json({ plans: await apiPlans.listForStaff(), gst_rate_percent: plans.gstRatePercent() });
  }));

  // What changed, newest first, read from the audit trail.
  router.get('/billing/plan-history', view, handle(async (req, res) => {
    const kind = Object.hasOwn(KINDS, String(req.query.kind)) ? KINDS[req.query.kind] : null;
    if (!kind) return res.status(400).json({ error: "kind must be 'full' or 'api'" });
    const rows = await runAsSystem(() => AuditEvents.find({ event: kind.event }, { _id: 0, id: 1, actor_name: 1, meta: 1, created_at: 1 }).sort({ created_at: -1, id: -1 }).limit(HISTORY_LIMIT).lean(), 'admin');
    return res.json({
      history: rows.map((row) => {
        const { code, name, before = {}, after = {} } = row.meta || {};
        const fields = Object.keys(after).filter((f) => JSON.stringify(before[f]) !== JSON.stringify(after[f]));
        return { id: row.id, at: row.created_at, by: row.actor_name || null, code, name: name || code, changes: fields.map((field) => ({ field, from: before[field] ?? null, to: after[field] })) };
      }).filter((row) => row.changes.length),
    });
  }));

  // Null when the password is right, else the answer already sent.
  const refusePassword = async (req, res) => {
    const user = await runAsSystem(() => Users.findOne({ id: req.user.id }, { _id: 0 }).lean(), 'admin');
    const refused = await confirmPassword(user, { password: req.body.password }, req);
    if (refused) return res.status(refused.status).json(refused.body.code === 'ACCOUNT_LOCKED' ? { ...refused.body, error: LOCKED_OUT } : refused.body);
    if (!(await passwordAttempts.recordPasswordSuccess(user))) return res.status(423).json({ error: LOCKED_OUT, code: 'ACCOUNT_LOCKED' });
    return null;
  };

  const save = (kind, update) => handle(async (req, res) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const unknown = Object.keys(body).find((key) => !BODY_FIELDS.includes(key));
    if (unknown) return res.status(400).json({ error: `Unknown field: ${unknown}` });
    if (!body.changes || typeof body.changes !== 'object' || Array.isArray(body.changes)) return res.status(400).json({ error: 'Send { changes, updated_at, password }' });
    if (await refusePassword(req, res)) return undefined;
    const { before, after } = await update(req, body.changes, { expected: body.updated_at });
    const { event, targetType, what } = KINDS[kind];
    const fields = Object.keys(body.changes);
    const pick = (plan) => Object.fromEntries(fields.map((field) => [field, plan[field]]));
    await audit.record(event, {
      req, targetType, targetId: after.id ?? after.code, summary: `${after.name} ${what} changed`,
      meta: { code: after.code, name: after.name, before: pick(before), after: pick(after) },
    });
    // Open tabs of customers on this plan load their sections again.
    if (kind === 'full' && fields.includes('sections')) (await plans.tenantsOn(after.id)).forEach((tenantId) => planAccess.announce(tenantId, 'plan_changed'));
    return res.json({ plan: after });
  });

  router.patch('/billing/plans/:planId', manage, save('full', (req, changes, options) => {
    if (!/^\d{1,9}$/.test(req.params.planId)) throw new plans.PlanError(404, 'Plan not found');
    return plans.updatePlan(req.params.planId, changes, options);
  }));

  router.patch('/billing/api-plans/:code', manage, save('api', (req, changes, options) => apiPlans.update(req.params.code, changes, options)));
};
