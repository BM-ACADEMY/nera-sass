/**
 * Settings > API keys: Getnera API keys of the signed-in workspace (Owner).
 *
 *   POST   /api/api-keys        create a key ({ name, rate_limit_per_minute? });
 *                               the answer carries the key itself, once
 *   GET    /api/api-keys        list the workspace's keys (never the key or hash)
 *   DELETE /api/api-keys/:id    revoke a key; it stops working at once
 *
 * Every query runs in the caller's workspace (auth + tenant-scope plugin), so
 * a key of another workspace answers 404 like one that does not exist.
 */
const express = require('express');
const { ApiKeys } = require('../models');
const { auth } = require('../middleware/authMiddleware');
const { requirePermission } = require('../services/permissions');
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

router.post('/', writeLimit, async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    if (!name) return res.status(400).json({ error: 'Give the key a name, for example the system that will use it.' });
    if (name.length > apiKeys.NAME_MAX) return res.status(400).json({ error: `Key names can be at most ${apiKeys.NAME_MAX} characters.` });
    const limit = apiKeys.parseRateLimit(req.body?.rate_limit_per_minute);
    if (limit === null) {
      return res.status(400).json({ error: `The rate limit must be a whole number from ${apiKeys.MIN_RATE_LIMIT} to ${apiKeys.MAX_RATE_LIMIT} requests a minute.` });
    }
    const active = await ApiKeys.countDocuments({ revoked_at: null });
    if (active >= apiKeys.MAX_ACTIVE_KEYS) {
      return res.status(409).json({ error: `A workspace can have at most ${apiKeys.MAX_ACTIVE_KEYS} active keys. Revoke one first.`, code: 'API_KEY_LIMIT' });
    }

    const { key, keyHash, keyPrefix } = apiKeys.generateKey();
    const row = (await ApiKeys.create({
      name,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      rate_limit_per_minute: limit,
      created_by_user_id: req.user.id,
    })).toObject();

    await audit.record(audit.EVENTS.API_KEY_CREATED, {
      tenantId: req.user.tenant_id, req, targetType: 'api_key', targetId: row.id,
      summary: `Created API key "${name}" (${limit} requests a minute)`,
      meta: { key_prefix: keyPrefix, rate_limit_per_minute: limit },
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
