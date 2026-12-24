const { defineModel, Mixed } = require('../db/mongo');

// A support ticket raised by a customer workspace (Support page) and answered
// in the admin panel. Tenant-scoped (db/tenantScope.js): a workspace only ever
// sees its own. ticket_no is GN-1001, GN-1002... derived from the atomic id.
module.exports = defineModel('tickets', {
  id: { type: Number },
  ticket_no: { type: String },
  created_by: { type: Number }, // users.id
  subject: { type: String },
  type: { type: String }, // billing | technical | whatsapp | account | sales | other
  description: { type: String },
  status: { type: String, default: 'open' }, // open | in_progress | resolved | closed
  priority: { type: String, default: 'normal' }, // low | normal | high
  channel: { type: String, default: 'mail' }, // mail | chatbot | website
  // Website form only (routes/publicSupport.js): { name, email, phone, business, isCustomer }.
  // Every reply goes to this email. Typed by a visitor, so never proof of who they are.
  contact: { type: Mixed, default: undefined },
  assigned_to: { type: Number, default: null }, // platform staff users.id
  starred: { type: Boolean, default: false },
  last_activity_at: { type: Date, default: Date.now }, // messages and status changes, never internal notes
  first_reply_at: { type: Date, default: null }, // first staff reply the customer could see
  resolved_at: { type: Date, default: null },
  closed_at: { type: Date, default: null },
  // Mails and WhatsApp messages about this ticket (services/supportNotify.js):
  // { channel, event, key, status: sending|sent|skipped|failed, messageId, error, at, sentAt }.
  notifications: { type: [Mixed], default: [] },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
}, { autoId: true, unique: [['ticket_no']], indexes: [['tenant_id'], ['status'], ['channel'], ['last_activity_at'], ['created_at']] });
