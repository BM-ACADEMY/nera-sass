const { defineModel } = require('../db/mongo');

// Price list of the Messaging API (services/billing/apiPlans.js). Platform-level
// and separate from `plans`, which are the full-app plans. The codes are fixed:
// starter | growth | scale.
module.exports = defineModel('api_plans', {
  code: { type: String },
  name: { type: String },
  // Rupees for 30 days, before GST.
  price_inr: { type: Number },
  // Messages a month (OTPs and notifications together).
  messages_month: { type: Number },
  is_active: { type: Boolean, default: true },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
}, { unique: [['code']] });
