const { defineModel, Mixed } = require('../db/mongo');

// One message of a support ticket. `internal` marks an admin-only note: it is
// never sent to the customer app, emailed or exported.
// attachments: [{ id, name, mime, size, ref }] (services/supportFiles.js)
module.exports = defineModel('ticket_messages', {
  id: { type: Number },
  ticket_id: { type: Number },
  from: { type: String }, // customer | admin
  author_id: { type: Number },
  body: { type: String },
  attachments: { type: [Mixed], default: [] },
  internal: { type: Boolean, default: false },
  created_at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['tenant_id'], ['ticket_id']] });
