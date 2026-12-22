/**
 * The model behind the Getnera AI assistant (services/assistant.js) and the
 * support chatbot's ticket summaries. It has its own OpenRouter key, so its
 * spend never mixes with the WhatsApp AI replies (services/openrouter.js).
 *
 *   OPENROUTER_ASSISTANT_KEY     no key: nothing here runs
 *   OPENROUTER_ASSISTANT_MODEL   a cheap model that can call tools
 */
const OpenAI = require('openai');
const { AssistantUsage } = require('../models');

const DEFAULT_MODEL = 'google/gemini-2.5-flash-lite';
const MAX_TOKENS = 200;

const key = () => String(process.env.OPENROUTER_ASSISTANT_KEY || '').trim();
const configured = () => Boolean(key());
const model = () => String(process.env.OPENROUTER_ASSISTANT_MODEL || '').trim() || DEFAULT_MODEL;

/** One model call: { message, usage }. Every call is capped, at MAX_TOKENS unless the caller names another cap. */
async function complete({ messages, tools, toolChoice, json = false, maxTokens = MAX_TOKENS }) {
  if (!configured()) throw new Error('OPENROUTER_ASSISTANT_KEY is not configured');
  const client = new OpenAI({
    baseURL: 'https://openrouter.ai/api/v1', apiKey: key(), timeout: 20000, maxRetries: 1,
    defaultHeaders: { 'X-OpenRouter-Title': 'Getnera Assistant' },
  });
  const completion = await client.chat.completions.create({
    model: model(), messages, max_tokens: maxTokens, temperature: 0.1, usage: { include: true },
    ...(tools ? { tools, tool_choice: toolChoice || 'auto' } : {}),
    ...(json ? { response_format: { type: 'json_object' } } : {}),
  });
  return { message: completion.choices?.[0]?.message || {}, usage: completion.usage || null };
}

/** Adds up the usage of several calls. A missing cost makes the total cost unknown (null), never zero. */
function meter() {
  const total = { calls: 0, input_tokens: null, output_tokens: null, cost_usd: null };
  let costKnown = true;
  return {
    add(usage) {
      total.calls += 1;
      const { prompt_tokens: input, completion_tokens: output, cost } = usage || {};
      if (Number.isFinite(input)) total.input_tokens = (total.input_tokens || 0) + input;
      if (Number.isFinite(output)) total.output_tokens = (total.output_tokens || 0) + output;
      if (Number.isFinite(cost)) total.cost_usd = (total.cost_usd || 0) + cost;
      else costKnown = false;
    },
    total: () => ({ ...total, cost_usd: costKnown ? total.cost_usd : null }),
  };
}

const startUsage = (fields) => AssistantUsage.create({ model: model(), ...fields }).then((row) => row.id);
// A question is answered even when its log row cannot be written.
const finishUsage = (id, fields) => AssistantUsage.updateOne({ id }, { $set: fields })
  .catch((error) => console.error('[assistant] usage not logged:', error.message));

module.exports = { MAX_TOKENS, configured, model, complete, meter, startUsage, finishUsage };
