const { defineModel } = require('../db/mongo');

// One row per person, announcement version and signed-in session. The unique
// index keeps two tabs of one login from counting twice.
module.exports = defineModel('announcement_views', {
  user_id: { type: Number },
  announcement_id: { type: Number },
  version: { type: Number },
  session_key: { type: String },
  seen_at: { type: Date },
  closed_at: { type: Date, default: null },
  clicked_at: { type: Date, default: null },
}, { unique: [['announcement_id', 'version', 'user_id', 'session_key']] });
