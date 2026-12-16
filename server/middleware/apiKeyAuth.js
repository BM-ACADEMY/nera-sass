/**
 * Getnera API authentication: an API key instead of a login.
 *
 *   Authorization: Bearer gnr_live_…   (or X-API-Key: gnr_live_…; test keys: gnr_test_…)
 *
 * Every request:
 *   1. finds the key by its hash and refuses a missing, unknown or revoked
 *      key (401; all three answer the same, so nothing is learned by trying);
 *   2. re-reads the key's workspace and applies the same lifecycle rules as a
 *      login (suspended: 403; restricted: reads only);
 *   3. counts the request against the key's own per-minute limit (429 with
 *      Retry-After once it is used up);
 *   4. runs the rest of the request inside the key's workspace, so the
 *      tenant-scope plugin limits every query to it. The workspace always
 *      comes from the key in the database, never from the request.
 */
const apiKeys = require('../services/apiKeys');

const INVALID = { error: 'Missing or invalid API key', code: 'API_KEY_INVALID' };

async function apiKeyAuth(req, res, next) {
  const { runAsTenant } = require('../services/tenantContext');
  const { tenantLifecycle } = require('../services/lifecycle');
  let row;
  let lifecycle;
  try {
    row = await apiKeys.findActiveKey(apiKeys.keyFromRequest(req));
    if (!row) return res.status(401).json(INVALID);
    lifecycle = await tenantLifecycle(row.tenant_id);
  } catch (error) {
    console.error('[api-key-auth]', error.message);
    return res.status(500).json({ error: 'Authentication failed' });
  }

  if (!lifecycle.tenant || lifecycle.state === 'deleted') return res.status(401).json(INVALID);
  if (lifecycle.access === 'none') {
    return res.status(403).json({ error: 'This workspace is suspended.', code: 'TENANT_SUSPENDED' });
  }
  if (lifecycle.access === 'read_export' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return res.status(403).json({ error: 'This workspace is restricted to reading data until the subscription is renewed.', code: 'TENANT_RESTRICTED' });
  }

  const quota = apiKeys.consume(row);
  res.set('X-RateLimit-Limit', String(quota.limit));
  res.set('X-RateLimit-Remaining', String(quota.remaining));
  res.set('X-RateLimit-Reset', String(quota.resetSeconds));
  if (!quota.allowed) {
    res.set('Retry-After', String(quota.resetSeconds));
    return res.status(429).json({ error: 'Rate limit reached for this API key. Try again shortly.', code: 'RATE_LIMITED' });
  }

  apiKeys.touch(row);
  req.apiKey = { id: row.id, name: row.name, type: apiKeys.keyTypeOf(row), tenant_id: row.tenant_id, rate_limit_per_minute: quota.limit };
  req.tenant = lifecycle.tenant;
  req.lifecycle = lifecycle;
  return runAsTenant(row.tenant_id, next, { apiKeyId: row.id });
}

module.exports = { apiKeyAuth };
