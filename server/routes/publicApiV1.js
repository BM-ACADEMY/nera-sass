/**
 * Getnera API v1, for customers' own systems. Authenticated with an API key
 * (middleware/apiKeyAuth.js), never a login; each key has its own rate limit.
 *
 *   GET /api/v1/account   the workspace and key the request runs as
 *   GET /api/v1/usage     messages sent this month against the plan
 *
 * Every route runs inside the key's workspace: the tenant-scope plugin adds
 * the workspace to every query, so a key only ever reaches its own data.
 */
const express = require('express');
const { apiKeyAuth } = require('../middleware/apiKeyAuth');
const { requireMessagingApi } = require('../services/messagingApiGate');
const send = require('../services/messagingApiSend');
const usage = require('../services/messagingApiUsage');
const rules = require('../services/messagingApiRules');
const gate = require('../services/messagingApiGate');
const subscriptions = require('../services/billing/subscriptions');
const apiPlans = require('../services/billing/apiPlans');

const router = express.Router();

router.use(apiKeyAuth);

router.get('/account', (req, res) => res.json({
  account: { id: req.tenant.id, name: req.tenant.name },
  api_key: { id: req.apiKey.id, name: req.apiKey.name, type: req.apiKey.type, rate_limit_per_minute: req.apiKey.rate_limit_per_minute },
}));

// Everything below (OTP, notifications) needs the workspace switched on by staff.
router.use(requireMessagingApi);

const handle = (fn) => async (req, res) => {
  try {
    return res.json(await fn({ tenant: req.tenant, apiKey: req.apiKey, body: req.body || {} }));
  } catch (error) {
    if (error.code && error.status) return res.status(error.status).json({ error: error.message, code: error.code, ...(error.extra || {}) });
    console.error('[api-v1]', error.message);
    return res.status(500).json({ error: 'Server error', code: 'SERVER_ERROR' });
  }
};

// Messages sent this India-time month, against the API plan and the OTPs
// included with the main plan.
router.get('/usage', handle(async ({ tenant }) => {
  const { month, row } = await usage.current();
  const live = await subscriptions.active(tenant.id).catch(() => null);
  return rules.usageSummary({ row, month, apiPlan: apiPlans.held(gate.settingsOf(tenant)), basePlanCode: live?.plan?.code || null });
}));

// One-time codes: 6 digits, 5 minutes, 3 tries, 30 seconds between sends.
router.post('/otp/send', handle(send.sendOtp));
router.post('/otp/verify', handle(send.verifyOtp));
// Notifications with an approved UTILITY template only.
router.post('/notifications', handle(send.sendNotification));

router.use((req, res) => res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' }));

module.exports = router;
