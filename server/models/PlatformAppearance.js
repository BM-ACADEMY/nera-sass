const { defineModel } = require('../db/mongo');

// Colours and noise texture of the two panels (admin panel Customization).
// One platform-level row (key 'platform'). customer and admin each hold
// { sidebarColor, noiseEnabled, noiseIntensity, noiseSize, applyToPage,
//   buttonColor, updated_by, updated_at }; a missing one means the default.
module.exports = defineModel('platform_appearance', {
  key: { type: String },
  customer: { type: Object, default: null },
  admin: { type: Object, default: null },
}, { unique: [['key']] });
