const { defineModel } = require('../db/mongo');

// Wrong OTP codes per phone number (keyed hash). After `wrong_attempts`
// wrong codes the number is blocked until `blocked_until`
// (services/otpLimits.js). Platform-level.
module.exports = defineModel('otp_phone_blocks', {
  phone_key: { type: String },
  wrong: { type: Number, default: 0 },
  blocked_until: { type: Date, default: null },
  updated_at: { type: Date, default: Date.now },
}, { unique: [['phone_key']] });
