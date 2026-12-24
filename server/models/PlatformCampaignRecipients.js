const { defineModel, Mixed } = require('../db/mongo');

// One person of a platform campaign: the send queue and the delivery report.
module.exports = defineModel('platform_campaign_recipients', {
  campaign_id: { type: Number },
  wa_id: { type: String },
  name: { type: String },
  opted_in: { type: Boolean, default: false }, // "yes" in the uploaded list
  params: { type: Mixed, default: () => ({}) }, // the list's own columns
  // pending | processing | sent | failed | skipped | cancelled
  status: { type: String, default: 'pending' },
  attempts: { type: Number, default: 0 },
  next_attempt_at: { type: Date },
  processing_at: { type: Date },
  // Meta may have received it, so it is never sent again.
  uncertain: { type: Boolean, default: false },
  error: { type: String },
  // Meta's error code and the time of a failure.
  error_code: { type: Number },
  failed_at: { type: Date },
  wa_message_id: { type: String },
  sent_at: { type: Date },
  delivered_at: { type: Date },
  read_at: { type: Date },
  replied_at: { type: Date },
  created_at: { type: Date, default: Date.now },
}, { unique: [['campaign_id', 'wa_id']], indexes: [['campaign_id', 'status'], ['wa_message_id'], ['wa_id', 'sent_at']] });
