const { defineModel } = require('../db/mongo');

// Per-number send limits of the Messaging API (services/messagingApiSend.js).
// Tenant-scoped: one row per workspace, type (otp | notification) and number.
// A send is claimed with one conditional update on this row (resend gap and
// daily count together), so parallel requests cannot pass either limit, and
// the limits never depend on the delivery log being written.
module.exports = defineModel('messaging_api_number_limits', {
  id: { type: Number },
  type: { type: String },
  phone_key: { type: String },
  // India-time day (YYYY-MM-DD) that `count` counts.
  day: { type: String, default: null },
  count: { type: Number, default: 0 },
  last_sent_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
}, { autoId: true, unique: [['tenant_id', 'type', 'phone_key']] });
