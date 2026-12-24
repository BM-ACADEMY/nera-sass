/**
 * Settings > API keys: Getnera API keys of the signed-in workspace (Owner).
 *
 *   POST   /api/api-keys        create a key ({ name, rate_limit_per_minute?, type?: live|test });
 *                               the answer carries the key itself, once
 *   GET    /api/api-keys        list the workspace's keys (never the key or hash)
 *   DELETE /api/api-keys/:id    revoke a key; it stops working at once
 *   GET    /api/api-keys/messages  delivery log of the Messaging API (newest first):
 *                               time, masked number, type, status, reason. Filters:
 *                               status (sent|failed|refused), type (otp|notification),
 *                               phone (digits the number ends with), api_key_id,
 *                               from / to (dates, India time, inclusive),
 *                               limit (1-200, default 50), before (id, for the next page)
 *                               or page (1-based; the answer then carries total)
 *   GET /api/api-keys/usage  messages sent this India-time month against the API
 *                               plan (same as GET /api/v1/usage), and whether staff
 *                               switched the Messaging API on for the workspace
 *   GET /api/api-keys/alerts  usage alert settings (80% / 100% of the API plan,
 *                               email / WhatsApp; all on by default)
 *   PUT /api/api-keys/alerts  change them ({ threshold_80, threshold_100, email, whatsapp },
 *                               each true/false, any subset)
 *
 * Every query runs in the caller's workspace (auth + tenant-scope plugin), so
 * a key of another workspace answers 404 like one that does not exist.
 */
const express = require('express');
const { ApiKeys, MessagingApiMessages, Tenants } = require('../models');
const rules = require('../services/messagingApiRules');
const { reasonText } = rules;
const usage = require('../services/messagingApiUsage');
const gate = require('../services/messagingApiGate');
const usageAlerts = require('../services/messagingApiAlerts');
const subscriptions = require('../services/billing/subscriptions');
const apiPlans = require('../services/billing/apiPlans');
const { runAsSystem } = require('../services/tenantContext');
const { auth } = require('../middleware/authMiddleware');
const { requirePermission, can } = require('../services/permissions');
const razorpay = require('../services/billing/razorpay');
const audit = require('../services/audit');
const apiKeys = require('../services/apiKeys');
const { rateLimit } = require('../utils/rateLimit');

const router = express.Router();
const writeLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, key: (req) => `api-keys:${req.user?.id ?? req.ip}`, message: 'Too many changes. Wait a few minutes and try again.' });

function fail(res, error) {
  console.error('[api-keys]', error.message);
  return res.status(500).json({ error: 'Could not update API keys. Try again in a moment.' });
}

router.use(auth, requirePermission('api_keys.manage'));

router.get('/', async (req, res) => {
  try {
    const rows = await ApiKeys.find({}, { _id: 0, key_hash: 0 }).sort({ created_at: -1 }).lean();
    return res.json({ keys: rows.map(apiKeys.publicKey) });
  } catch (error) {
    return fail(res, error);
  }
});

const LOG_STATUSES = ['sent', 'failed', 'refused'];
const LOG_TYPES = ['otp', 'notification'];

router.get('/messages', async (req, res) => {
  try {
    const filter = {};
    if (req.query.status !== undefined) {
      if (!LOG_STATUSES.includes(req.query.status)) return res.status(400).json({ error: 'status must be sent, failed or refused.' });
      filter.status = req.query.status;
    }
    if (req.query.type !== undefined) {
      if (!LOG_TYPES.includes(req.query.type)) return res.status(400).json({ error: 'type must be otp or notification.' });
      filter.type = req.query.type;
    }
    if (req.query.phone !== undefined && req.query.phone !== '') {
      const digits = String(req.query.phone).replace(/[\s()+-]/g, '');
      if (!/^\d{1,15}$/.test(digits)) return res.status(400).json({ error: 'phone must be digits of the number.' });
      // Ends with the digits given: the last four (as shown) or the whole number.
      filter.phone_key = { $regex: `${digits}$` };
    }
    if (req.query.api_key_id !== undefined && req.query.api_key_id !== '') {
      const keyId = Number(req.query.api_key_id);
      if (!Number.isInteger(keyId) || keyId < 1) return res.status(400).json({ error: 'api_key_id must be a key id.' });
      filter.api_key_id = keyId;
    }
    const range = {};
    for (const [param, op, endOfDay] of [['from', '$gte', false], ['to', '$lt', true]]) {
      const value = req.query[param];
      if (value === undefined || value === '') continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || Number.isNaN(Date.parse(`${value}T00:00:00+05:30`))) {
        return res.status(400).json({ error: `${param} must be a date (YYYY-MM-DD).` });
      }
      // India-time days: "to" includes the whole day.
      const start = new Date(`${value}T00:00:00+05:30`);
      range[op] = endOfDay ? new Date(start.getTime() + 24 * 60 * 60 * 1000) : start;
    }
    if (Object.keys(range).length) filter.created_at = range;
    const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) return res.status(400).json({ error: 'limit must be a whole number from 1 to 200.' });
    if (req.query.before !== undefined) {
      const before = Number(req.query.before);
      if (!Number.isInteger(before) || before < 1) return res.status(400).json({ error: 'before must be a message id.' });
      filter.id = { $lt: before };
    }
    let page = null;
    if (req.query.page !== undefined) {
      page = Number(req.query.page);
      if (!Number.isInteger(page) || page < 1 || page > 100000) return res.status(400).json({ error: 'page must be a whole number from 1.' });
      if (req.query.before !== undefined) return res.status(400).json({ error: 'Use page or before, not both.' });
    }
    // Only the columns the list shows: never the full number, a code or message text.
    const rows = await MessagingApiMessages.find(filter, { _id: 0, id: 1, api_key_id: 1, type: 1, template: 1, phone_masked: 1, status: 1, reason: 1, detail: 1, test: 1, created_at: 1 })
      .sort({ id: -1 }).skip(page ? (page - 1) * limit : 0).limit(limit + 1).lean();
    const total = page ? await MessagingApiMessages.countDocuments(filter) : undefined;
    const shown = rows.slice(0, limit);
    const keys = await ApiKeys.find({ id: { $in: [...new Set(shown.map((r) => r.api_key_id))] } }, { _id: 0, id: 1, name: 1 }).lean();
    const keyName = new Map(keys.map((k) => [k.id, k.name]));
    return res.json({
      messages: shown.map((r) => ({
        id: r.id, time: r.created_at, type: r.type, template: r.template, phone: r.phone_masked, status: r.status,
        reason: r.reason, reason_text: reasonText(r.reason), detail: r.detail, test: r.test === true, api_key: keyName.get(r.api_key_id) ?? null,
      })),
      next_before: rows.length > limit ? shown[shown.length - 1].id : null,
      ...(page ? { page, limit, total } : {}),
    });
  } catch (error) {
    return fail(res, error);
  }
});

// The Developer > Usage & Plan page: the same numbers as GET /api/v1/usage.
router.get('/usage', async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const tenant = await runAsSystem(() => Tenants.findOne({ id: tenantId }, { _id: 0, id: 1, messaging_api: 1 }).lean(), 'api-keys');
    const settings = gate.settingsOf(tenant);
    const { month, row } = await usage.current();
    const live = await subscriptions.active(tenantId).catch(() => null);
    const paymentsOpen = razorpay.paymentsEnabled(tenantId) && razorpay.isConfigured();
    return res.json({
      enabled: settings.enabled,
      ...rules.usageSummary({ row, month, apiPlan: apiPlans.held(settings), basePlanCode: live?.plan?.code || null }),
      // The price list: the plan cards show what the server sells now.
      api_plans: await apiPlans.onSale(),
      // Set only for a plan paid online; a plan staff set has no end date.
      plan_until: settings.api_plan ? settings.api_plan_until : null,
      // The plan that ended, only while no plan is active. It gives nothing.
      ...(settings.last_api_plan ? {
        last_plan: { code: settings.last_api_plan, name: rules.API_PLANS[settings.last_api_plan].name },
        last_plan_until: settings.last_api_plan_until,
      } : {}),
      // The plan cards offer Razorpay only when payment is open and this user may pay.
      payments: { enabled: paymentsOpen, can_pay: paymentsOpen && can(req.identity, 'billing.manage') },
    });
  } catch (error) {
    return fail(res, error);
  }
});

const alertsOf = async (tenantId) => runAsSystem(() => Tenants.findOne({ id: tenantId }, { _id: 0, id: 1, messaging_api_alerts: 1 }).lean(), 'api-keys');
const alertsAnswer = (settings) => ({ alerts: settings, whatsapp_available: usageAlerts.whatsappEnabled() });

router.get('/alerts', async (req, res) => {
  try {
    return res.json(alertsAnswer(usageAlerts.settingsOf(await alertsOf(req.user.tenant_id))));
  } catch (error) {
    return fail(res, error);
  }
});

router.put('/alerts', writeLimit, async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const { value, error } = usageAlerts.validate(req.body, usageAlerts.settingsOf(await alertsOf(tenantId)));
    if (error) return res.status(400).json({ error });
    await runAsSystem(() => Tenants.updateOne({ id: tenantId }, { $set: { messaging_api_alerts: value } }), 'api-keys');
    return res.json(alertsAnswer(value));
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/', writeLimit, async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    if (!name) return res.status(400).json({ error: 'Give the key a name, for example the system that will use it.' });
    if (name.length > apiKeys.NAME_MAX) return res.status(400).json({ error: `Key names can be at most ${apiKeys.NAME_MAX} characters.` });
    const limit = apiKeys.parseRateLimit(req.body?.rate_limit_per_minute);
    if (limit === null) {
      return res.status(400).json({ error: `The rate limit must be a whole number from ${apiKeys.MIN_RATE_LIMIT} to ${apiKeys.MAX_RATE_LIMIT} requests a minute.` });
    }
    const type = apiKeys.parseKeyType(req.body?.type);
    if (type === null) return res.status(400).json({ error: 'type must be live or test.' });
    const active = await ApiKeys.countDocuments({ revoked_at: null });
    if (active >= apiKeys.MAX_ACTIVE_KEYS) {
      return res.status(409).json({ error: `A workspace can have at most ${apiKeys.MAX_ACTIVE_KEYS} active keys. Revoke one first.`, code: 'API_KEY_LIMIT' });
    }

    const { key, keyHash, keyPrefix } = apiKeys.generateKey(type);
    const row = (await ApiKeys.create({
      name,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      type,
      rate_limit_per_minute: limit,
      created_by_user_id: req.user.id,
    })).toObject();

    await audit.record(audit.EVENTS.API_KEY_CREATED, {
      tenantId: req.user.tenant_id, req, targetType: 'api_key', targetId: row.id,
      summary: `Created ${type === 'test' ? 'test ' : ''}API key "${name}" (${limit} requests a minute)`,
      meta: { key_prefix: keyPrefix, rate_limit_per_minute: limit, type },
    });

    // The only time the key itself leaves the server.
    res.set('Cache-Control', 'no-store');
    return res.status(201).json({
      key,
      api_key: apiKeys.publicKey(row),
      message: 'Copy this key now. It will not be shown again.',
    });
  } catch (error) {
    return fail(res, error);
  }
});

router.delete('/:id', writeLimit, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'API key not found' });
    const row = await ApiKeys.findOne({ id }, { _id: 0, key_hash: 0 }).lean();
    if (!row) return res.status(404).json({ error: 'API key not found' });
    if (row.revoked_at) return res.json({ api_key: apiKeys.publicKey(row) });

    const revokedAt = new Date();
    await ApiKeys.updateOne({ id, revoked_at: null }, { $set: { revoked_at: revokedAt, revoked_by_user_id: req.user.id } });
    await audit.record(audit.EVENTS.API_KEY_REVOKED, {
      tenantId: req.user.tenant_id, req, targetType: 'api_key', targetId: id,
      summary: `Revoked API key "${row.name}"`,
      meta: { key_prefix: row.key_prefix },
    });
    return res.json({ api_key: apiKeys.publicKey({ ...row, revoked_at: revokedAt }) });
  } catch (error) {
    return fail(res, error);
  }
});

module.exports = router;
