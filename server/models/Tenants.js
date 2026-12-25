const { defineModel, Mixed } = require('../db/mongo');

// One row per customer business (Full Scope decision 2: one brand = one tenant).
// Platform-level collection: never tenant-scoped; only platform staff and the
// auth middleware read it directly.
module.exports = defineModel('tenants', {
  id: { type: Number },
  name: { type: String },
  // Staff-controlled access switch: 'active' | 'suspended' | 'deleted'.
  status: { type: String, default: 'active' },
  // Subscription lifecycle (services/lifecycle.js): active | grace | restricted |
  // suspended | archived | deletion_due. Recomputed daily and on every request.
  lifecycle_state: { type: String, default: 'active' },
  lifecycle_changed_at: { type: Date },
  owner_user_id: { type: Number, default: null },
  // Tenant-level settings (Full Scope standing rule 6).
  language: { type: String, default: 'en' },
  currency: { type: String, default: 'INR' },
  tax_treatment: { type: String, default: 'gst' },
  timezone: { type: String, default: 'Asia/Kolkata' },
  // AI Brain replies allowed per calendar month; empty means no limit yet.
  ai_reply_quota_month: { type: Number, default: null },
  // When the workspace's one free trial started (#526); never cleared, so a second trial is refused.
  trial_used_at: { type: Date, default: null },
  // WhatsApp copies of customer notices (plan N4). Set only at signup:
  // { opted_in, number, opted_in_at, source, text, opted_out_at }.
  alerts_whatsapp: { type: Mixed, default: null },
  // "Support updates on WhatsApp" (services/supportNotify.js); missing means on.
  support_whatsapp: { type: Boolean, default: true },
  // Messaging API switch (services/messagingApiGate.js): off unless staff turn it on.
  messaging_api: { type: Mixed, default: null },
  // 'full' or 'api_only' (services/workspaceType.js); missing means full.
  workspace_type: { type: String, enum: ['full', 'api_only'], default: 'full' },
  // Messaging API usage alerts (services/messagingApiAlerts.js): settings, and
  // the India-time month (YYYY-MM) each threshold was last alerted in.
  messaging_api_alerts: { type: Mixed, default: null },
  messaging_api_alert_80_month: { type: String, default: null },
  messaging_api_alert_100_month: { type: String, default: null },
  // Staff send pause: the workspace still signs in and reads its data, but no
  // WhatsApp message of any kind is sent until staff resume it.
  sending_paused: { type: Boolean, default: false },
  sending_paused_reason: { type: String },
  sending_paused_at: { type: Date },
  sending_paused_by: { type: Number },
  suspended_at: { type: Date },
  suspended_reason: { type: String },
  suspended_by: { type: Number },
  archived_at: { type: Date },
  archive_file: { type: String },
  deletion_request_reference: { type: String },
  deletion_requested_at: { type: Date },
  deleted_at: { type: Date },
  // Legal details printed on GST invoices: { legal_name, gstin, address, state_code }.
  billing_profile: { type: Mixed, default: null },
  // Sections staff opened for this workspace beyond its plan, each until a date:
  // [{ section, until, reason, granted_by, granted_at }] (services/planAccess.js).
  extra_sections: { type: Mixed, default: undefined },
  created_by: { type: Number },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['status'], ['lifecycle_state']] });
