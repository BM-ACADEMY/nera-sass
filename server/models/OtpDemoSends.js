const { defineModel } = require('../db/mongo');

// One WhatsApp OTP sent by the public demo page on getnera.in (#518).
// Platform-level, not tenant-scoped. One row per number per India-time day:
// the unique index is what enforces "one OTP per number per day".
// The number is stored as a keyed hash, the code only as a keyed hash.
module.exports = defineModel('otp_demo_sends', {
  id: { type: Number },
  phone_hash: { type: String },
  phone_masked: { type: String },
  day: { type: String },
  code_hash: { type: String },
  expires_at: { type: Date },
  attempts: { type: Number, default: 0 },
  verified_at: { type: Date },
  wa_message_id: { type: String },
  utm: { type: Object },
  opt_in: { type: Boolean },
  opt_in_text: { type: String },
  opt_in_at: { type: Date },
  created_at: { type: Date, default: Date.now },
}, { autoId: true, unique: [['phone_hash', 'day']], indexes: [['day'], ['created_at']] });
