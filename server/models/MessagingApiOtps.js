const { defineModel } = require('../db/mongo');

// One code sent through the Messaging API (POST /api/v1/otp/send). Tenant-scoped.
// Only a hash of the code is kept, bound to the workspace, the number and this
// request; the code itself is never stored or logged.
module.exports = defineModel('messaging_api_otps', {
  id: { type: Number },
  api_key_id: { type: Number },
  phone_key: { type: String },
  code_hash: { type: String },
  // sending | pending | verified | failed | expired | superseded
  status: { type: String, default: 'sending' },
  attempts: { type: Number, default: 0 },
  // Made with a test key: nothing was sent. Test and live rows never verify each other.
  test: { type: Boolean, default: false },
  expires_at: { type: Date },
  sent_at: { type: Date, default: Date.now },
  verified_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['phone_key', 'sent_at'], ['status']] });
