const { defineModel } = require('../db/mongo');

// One row per question to the Getnera AI assistant, and per ticket summary the
// support chatbot writes (services/assistantModel.js). Kept apart from
// ai_reply_logs: this is our own OpenRouter key, not the customer's AI replies.
// tenant_id is null for questions from the admin panel.
module.exports = defineModel('assistant_usage', {
  id: { type: Number },
  feature: { type: String }, // assistant | support_intake
  panel: { type: String }, // client | admin
  user_id: { type: Number },
  status: { type: String, default: 'processing' }, // processing | done | failed | refused (over the daily limit)
  model: { type: String },
  calls: { type: Number, default: 0 }, // model calls for this question
  tools: { type: [String], default: [] },
  input_tokens: { type: Number, default: null },
  output_tokens: { type: Number, default: null },
  cost_usd: { type: Number, default: null }, // as OpenRouter reports it; null when it did not
  latency_ms: { type: Number, default: null },
  created_at: { type: Date, default: Date.now },
}, { autoId: true, indexes: [['user_id', 'created_at'], ['created_at']] });
