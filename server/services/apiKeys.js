/**
 * Getnera API keys: making, finding and rate-limiting keys.
 *
 *  - A key is `gnr_live_` (or `gnr_test_` for a test key) + 32 random bytes (base64url). It is returned once,
 *    when it is created, and never stored: the database keeps its SHA-256
 *    hash (a 256-bit random key needs no slow hash) and its first characters.
 *  - Lookup is by hash, in a system context (the workspace is not known yet);
 *    the caller then runs the request inside the key's workspace.
 *  - Revoking sets revoked_at; every request re-reads the key, so a revoked
 *    key stops working on its very next request.
 *  - Each key has its own limit of requests a minute (fixed one-minute window,
 *    per key id). The counter is per process: a multi-instance deployment
 *    needs a shared store.
 */
const crypto = require('crypto');
const { ApiKeys } = require('../models');
const { runAsSystem } = require('./tenantContext');

const KEY_PREFIX = 'gnr_live_';
const KEY_PREFIXES = Object.freeze({ live: 'gnr_live_', test: 'gnr_test_' });
const KEY_TYPES = Object.keys(KEY_PREFIXES);
const KEY_PATTERN = /^gnr_(live|test)_[A-Za-z0-9_-]{43}$/;
const SHOWN_CHARS = 8; // random characters kept for display
const DEFAULT_RATE_LIMIT = 60;
const MIN_RATE_LIMIT = 1;
const MAX_RATE_LIMIT = 600;
const MAX_ACTIVE_KEYS = 10;
const NAME_MAX = 60;
const WINDOW_MS = 60 * 1000;
// last_used_at is written at most this often per key, not on every request.
const TOUCH_INTERVAL_MS = 60 * 1000;

const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

function generateKey(type = 'live') {
  const prefix = KEY_PREFIXES[type] || KEY_PREFIX;
  const key = prefix + crypto.randomBytes(32).toString('base64url');
  return { key, keyHash: hashKey(key), keyPrefix: key.slice(0, prefix.length + SHOWN_CHARS) };
}

// 'live' | 'test' from a request; undefined/empty means live, anything else null.
function parseKeyType(value) {
  if (value === undefined || value === null || value === '') return 'live';
  return KEY_TYPES.includes(value) ? value : null;
}

// A stored row's type. Rows made before test keys existed are live.
const keyTypeOf = (row) => (row && row.type === 'test' ? 'test' : 'live');

const looksLikeKey = (value) => typeof value === 'string' && KEY_PATTERN.test(value);

// The key from `Authorization: Bearer gnr_live_…` or `X-API-Key: gnr_live_…`.
function keyFromRequest(req) {
  const header = String(req.headers.authorization || '');
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  const apiKey = req.headers['x-api-key'];
  return typeof apiKey === 'string' ? apiKey.trim() : null;
}

// The live (not revoked) key row for a presented key, or null.
async function findActiveKey(key) {
  if (!looksLikeKey(key)) return null;
  const row = await runAsSystem(() => ApiKeys.findOne({ key_hash: hashKey(key) }, { _id: 0 }).lean(), 'api-key-auth');
  if (!row || row.revoked_at) return null;
  // The prefix must match the stored type (a live key is never read as test, or the other way).
  if (!key.startsWith(KEY_PREFIXES[keyTypeOf(row)])) return null;
  return row;
}

// Validates a requested limit; null when it is not a whole number in range.
function parseRateLimit(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_RATE_LIMIT;
  const n = Number(value);
  return Number.isInteger(n) && n >= MIN_RATE_LIMIT && n <= MAX_RATE_LIMIT ? n : null;
}

// What the app may show about a key: never the hash.
function publicKey(row) {
  return {
    id: row.id,
    name: row.name,
    key_prefix: row.key_prefix,
    type: keyTypeOf(row),
    rate_limit_per_minute: row.rate_limit_per_minute,
    created_at: row.created_at,
    last_used_at: row.last_used_at || null,
    revoked_at: row.revoked_at || null,
    status: row.revoked_at ? 'revoked' : 'active',
  };
}

// ── Per-key rate limit ──────────────────────────────────────
const windows = new Map(); // key id -> { count, reset }
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of windows) if (entry.reset <= now) windows.delete(id);
}, WINDOW_MS);
sweeper.unref?.();

// Counts one request for this key. { allowed, limit, remaining, retryAfterSeconds }
function consume(row) {
  const limit = Number(row.rate_limit_per_minute) || DEFAULT_RATE_LIMIT;
  const now = Date.now();
  let entry = windows.get(row.id);
  if (!entry || entry.reset <= now) {
    entry = { count: 0, reset: now + WINDOW_MS };
    windows.set(row.id, entry);
  }
  entry.count += 1;
  const allowed = entry.count <= limit;
  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - entry.count),
    resetSeconds: Math.ceil((entry.reset - now) / 1000),
  };
}

const resetRateLimits = () => windows.clear();

// ── last_used_at, throttled ─────────────────────────────────
const lastTouched = new Map(); // key id -> ms
function touch(row) {
  const now = Date.now();
  if (now - (lastTouched.get(row.id) || 0) < TOUCH_INTERVAL_MS) return;
  lastTouched.set(row.id, now);
  runAsSystem(() => ApiKeys.updateOne({ id: row.id }, { $set: { last_used_at: new Date(now) } }), 'api-key-touch')
    .catch((error) => console.error('[api-keys] last_used_at not saved:', error.message));
}

module.exports = {
  KEY_PREFIX,
  KEY_PREFIXES,
  KEY_TYPES,
  parseKeyType,
  keyTypeOf,
  DEFAULT_RATE_LIMIT,
  MIN_RATE_LIMIT,
  MAX_RATE_LIMIT,
  MAX_ACTIVE_KEYS,
  NAME_MAX,
  hashKey,
  generateKey,
  looksLikeKey,
  keyFromRequest,
  findActiveKey,
  parseRateLimit,
  publicKey,
  consume,
  resetRateLimits,
  touch,
};
