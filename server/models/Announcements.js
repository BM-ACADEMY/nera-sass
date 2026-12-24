const { defineModel, Mixed } = require('../db/mongo');

// Announcement banners for the Customer panel (services/announcements.js).
// Platform-level. Days are India time, 'YYYY-MM-DD', both included.
module.exports = defineModel('platform_announcements', {
  id: { type: Number },
  title: { type: String }, // internal: customers never see it
  alt: { type: String, default: '' },
  link: { type: String, default: null },
  starts_on: { type: String, default: null },
  ends_on: { type: String, default: null },
  audience: { type: String, default: 'all' }, // all | full | api_only
  frequency: { type: String, default: 'login' }, // login | once
  max_times: { type: Number, default: 3 },
  // { small, large, width, height }: file names in uploads/platform.
  image: { type: Mixed, default: null },
  published: { type: Boolean, default: false },
  stopped_at: { type: Date, default: null },
  // "Show again to everyone" starts a new version: who saw the old one no longer counts.
  version: { type: Number, default: 1 },
  created_by: { type: Number, default: null },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['published', 'ends_on']] });
