const { defineModel } = require('../db/mongo');

// One send through the Messaging API (an OTP or a notification). Tenant-scoped.
// This is the delivery log: time, masked number, type, status, reason. It never
// holds a code or message text. Also used for the per-number daily limits.
module.exports = defineModel('messaging_api_messages', {
  id: { type: Number },
  api_key_id: { type: Number },
  type: { type: String },
  template: { type: String },
  phone_key: { type: String },
  phone_masked: { type: String },
  // sent | failed | refused
  status: { type: String },
  reason: { type: String, default: null },
  // Short safe note for a failure (Meta's error number and short title); never message text.
  detail: { type: String, default: null },
  wa_msg_id: { type: String, default: null },
  // Made with a test key: nothing was sent to WhatsApp.
  test: { type: Boolean, default: false },
  created_at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['phone_key', 'type', 'created_at'], ['created_at']] });
