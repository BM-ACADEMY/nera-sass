const { defineModel, Mixed } = require('../db/mongo');

// A bulk campaign sent from the platform's own WhatsApp number (admin panel
// Campaigns). Platform data: never scoped to, or visible from, a workspace.
module.exports = defineModel('platform_campaigns', {
  id: { type: Number },
  name: { type: String },
  template_name: { type: String },
  template_language: { type: String },
  template_category: { type: String },
  // { kind: 'all' | 'label' | 'list', label, list_id, filename }
  audience: { type: Mixed, default: () => ({}) },
  // Where each template value comes from: { header, body: {name}, buttons: {index} },
  // each { source: 'custom' | 'name' | 'phone' | 'list', value }.
  values: { type: Mixed, default: () => ({}) },
  header_media_id: { type: String },
  // UTC instant; null means "send now".
  scheduled_at: { type: Date },
  timezone: { type: String },
  // scheduled | running | completed | failed | cancelled
  status: { type: String, default: 'scheduled' },
  // True while the recipient rows are being written.
  preparing: { type: Boolean, default: false },
  error: { type: String },
  launched_at: { type: Date },
  finished_at: { type: Date },
  created_by: { type: Number },
  created_by_name: { type: String },
  created_at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['status', 'scheduled_at']] });
