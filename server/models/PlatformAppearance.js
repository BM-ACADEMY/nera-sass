const { defineModel } = require('../db/mongo');

// Colours and noise texture of the two panels (admin panel Customization).
// One platform-level row (key 'platform'). customer and admin each hold
// { sidebarColor, noiseEnabled, noiseIntensity, noiseSize, applyToPage,
//   buttonColor, updated_by, updated_at }; a missing one means the default.
module.exports = defineModel('platform_appearance', {
  key: { type: String },
  customer: { type: Object, default: null },
  admin: { type: Object, default: null },
  // Sidebar logo of each panel: { file, shape, ratio, updated_by, updated_at }, null for the
  // bundled one. Older ones have no shape and ratio: they are square.
  customer_logo: { type: Object, default: null },
  admin_logo: { type: Object, default: null },
  // 'small' | 'medium' | 'large'; a missing one means medium.
  customer_logo_size: { type: String },
  admin_logo_size: { type: String },
  // Scheduled seasonal effects of each panel: [{ effect, start, end, intensity, enabled }], days in India time.
  customer_effects: { type: Array, default: [] },
  admin_effects: { type: Array, default: [] },
}, { unique: [['key']] });
