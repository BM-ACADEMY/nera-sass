const { defineModel } = require('../db/mongo');

// PLAN_ACCESS_MODE=report: what the plan check would have stopped, counted per
// workspace, India day, action and section (services/planAccess.js). `what` is
// the route as written in the code or the job's name: no ids, texts or numbers.
module.exports = defineModel('plan_access_reports', {
  day: { type: String },
  kind: { type: String }, // route | service | campaign | ai | calendar | followup | template
  what: { type: String },
  section: { type: String },
  count: { type: Number, default: 0 },
  first_at: { type: Date },
  last_at: { type: Date },
}, { unique: [['tenant_id', 'day', 'kind', 'what', 'section']] });
