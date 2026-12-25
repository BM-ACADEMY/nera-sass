const { defineModel, Mixed } = require('../db/mongo');

module.exports = defineModel('campaigns', {
  id: { type: Number },
  name: { type: String },
  client_id: { type: Number },
  template_id: { type: Number },
  target_status: { type: String },
  // Audience by label (lead_labels.id), optionally narrowed by target_status.
  target_label_id: { type: Number, default: null },
  // Older audience by tag (lead_tags.tag_id); migrations/043_lead_labels.js
  // moves it to target_label_id. New campaigns never set it.
  target_tag_id: { type: Number, default: null },
  // UTC instant; null means "send now". The owner picks it in `timezone`.
  scheduled_at: { type: Date },
  timezone: { type: String },
  launched_at: { type: Date },
  // scheduled | running | paused | completed | failed | cancelled
  status: { type: String, default: "scheduled" },
  // Paused because the plan does not include Campaigns (services/campaignPause.js).
  paused_at: { type: Date },
  paused_reason: { type: String },
  resumed_at: { type: Date },
  cancelled_at: { type: Date },
  cancelled_by: { type: Number },
  // The owner agreed that what exceeds the number's daily limit goes out on
  // the next day(s).
  send_rest_later: { type: Boolean, default: false },
  created_by: { type: Number },
  created_at: { type: Date, default: Date.now },
  template_parameters: { type: Mixed, default: () => ({}) },
  // Image/video/document header templates: the template's header format and the
  // Meta media id uploaded for this campaign (sent in every message's header).
  header_format: { type: String, default: null },
  header_media_id: { type: String, default: null },
  // When a retry replaced the header file; else it is as old as the campaign.
  header_media_uploaded_at: { type: Date },
}, { autoId: true, indexes: [['client_id'], ['template_id']] });
