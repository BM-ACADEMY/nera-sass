const { defineModel } = require('../db/mongo');

// One WhatsApp code sent from the Getnera platform number (sign-in, setup,
// public demo). Platform-level. Used only to count the OTP limits
// (services/otpLimits.js): per number, per IP and for the whole system.
// The number and the IP are stored as keyed hashes, never in clear.
module.exports = defineModel('otp_send_events', {
  id: { type: Number },
  phone_key: { type: String },
  ip_key: { type: String, default: null },
  kind: { type: String, default: null },
  at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['phone_key', 'at'], ['ip_key', 'at'], ['at']] });
