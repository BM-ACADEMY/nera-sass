const { defineModel, Mixed } = require('../db/mongo');

// A checked contact list uploaded for a platform campaign.
module.exports = defineModel('platform_campaign_lists', {
  id: { type: Number },
  filename: { type: String },
  contacts: { type: Mixed, default: () => [] }, // [{ phone, name, opted_in, template_parameters }]
  created_by: { type: Number },
  created_at: { type: Date, default: Date.now },
}, { autoId: true });
