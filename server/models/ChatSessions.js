const { defineModel, Mixed } = require('../db/mongo');

// One conversation with the support chatbot (services/supportChat.js), private
// to the person who started it. After the handoff the talk goes on in the
// ticket; `messages` then stays as it was.
// messages: [{ id, from: user|bot, body, kind (bot: answer|off_topic|handoff; intake: the questions before a ticket), rating: up|down|null, sources, at }]
module.exports = defineModel('chat_sessions', {
  id: { type: Number },
  user_id: { type: Number },
  messages: { type: [Mixed], default: [] },
  status: { type: String, default: 'bot' }, // bot | handed_off | closed
  ticket_id: { type: Number, default: null },
  intake: { type: Mixed, default: null }, // the questions before a ticket (services/supportIntake.js)
  handoff_reason: { type: String, default: null }, // bot_unsure | thumbs_down | talk_to_team
  handed_off_at: { type: Date, default: null },
  closed_at: { type: Date, default: null },
  answering_until: { type: Date, default: null }, // one answer at a time
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['tenant_id'], ['user_id'], ['ticket_id'], ['created_at']] });
