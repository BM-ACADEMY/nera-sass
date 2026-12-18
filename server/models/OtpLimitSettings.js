const { defineModel } = require('../db/mongo');

// OTP limits that staff can change without a release (services/otpLimits.js).
// Platform-level, one row per setting: key = setting name, value = a whole number.
module.exports = defineModel('otp_limit_settings', {
  key: { type: String },
  value: { type: Number },
  updated_by: { type: Number, default: null },
  updated_at: { type: Date, default: Date.now },
}, { unique: [['key']] });
