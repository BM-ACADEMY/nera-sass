const { defineModel } = require('../db/mongo');

// Monthly usage of the Messaging API (services/messagingApiUsage.js).
// Tenant-scoped: one row per workspace and India-time month (YYYY-MM).
// A send is counted when it is claimed and given back when Meta refused it,
// each with one atomic update, so the count is deterministic and never
// negative. No numeric id: rows are created by an upsert (see
// MessagingApiNumberLimits for why).
module.exports = defineModel('messaging_api_usage', {
  month: { type: String },
  otp: { type: Number, default: 0 },
  notification: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
}, { unique: [['tenant_id', 'month']] });
