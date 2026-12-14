const { defineModel } = require('../db/mongo');

// Getnera API keys (Settings > API keys). Tenant-scoped (db/tenantScope.js):
// a workspace only ever sees and revokes its own keys.
// Never stores the key: key_hash is the SHA-256 of the full key, which is
// shown once when it is created. key_prefix is its first characters, kept so
// the owner can tell keys apart ("gnr_live_ab12cd34…").
module.exports = defineModel('api_keys', {
  id: { type: Number },
  name: { type: String },
  key_prefix: { type: String },
  key_hash: { type: String },
  // live | test. A test key (gnr_test_) runs every check but never calls Meta,
  // never counts usage or per-number limits. Rows without it are live.
  type: { type: String, default: 'live' },
  // Requests a minute this key may make; each key has its own limit.
  rate_limit_per_minute: { type: Number, default: 60 },
  created_by_user_id: { type: Number, default: null },
  created_at: { type: Date, default: Date.now },
  last_used_at: { type: Date, default: null },
  revoked_at: { type: Date, default: null },
  revoked_by_user_id: { type: Number, default: null },
}, {
  autoId: true,
  unique: [['key_hash']],
  indexes: [['revoked_at']],
});
