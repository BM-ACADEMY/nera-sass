/**
 * Getnera API v1, for customers' own systems. Authenticated with an API key
 * (middleware/apiKeyAuth.js), never a login; each key has its own rate limit.
 *
 *   GET /api/v1/account   the workspace and key the request runs as
 *
 * Every route runs inside the key's workspace: the tenant-scope plugin adds
 * the workspace to every query, so a key only ever reaches its own data.
 */
const express = require('express');
const { apiKeyAuth } = require('../middleware/apiKeyAuth');
const { requireMessagingApi } = require('../services/messagingApiGate');

const router = express.Router();

router.use(apiKeyAuth);

router.get('/account', (req, res) => res.json({
  account: { id: req.tenant.id, name: req.tenant.name },
  api_key: { id: req.apiKey.id, name: req.apiKey.name, rate_limit_per_minute: req.apiKey.rate_limit_per_minute },
}));

// Everything below (OTP, notifications) needs the workspace switched on by staff.
router.use(requireMessagingApi);

router.use((req, res) => res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' }));

module.exports = router;
