const { defineModel } = require('../db/mongo');

// One sign-up on the getnera.in waitlist (#515). Platform-level, not tenant-scoped:
// these are businesses that do not have a workspace yet. Only filled from the public
// form; consent (opt_in) is required and stored with the time and the wording shown.
module.exports = defineModel('waitlist_signups', {
  id: { type: Number },
  name: { type: String },
  business: { type: String },
  phone: { type: String },
  email: { type: String },
  source: { type: String },
  source_detail: { type: String },
  utm: { type: Object },
  opt_in: { type: Boolean },
  opt_in_text: { type: String },
  otp_at: { type: Date, default: null },
  opt_in_at: { type: Date },
  status: { type: String, default: 'waiting' },
  created_at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['created_at'], ['phone']] });
