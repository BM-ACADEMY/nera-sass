/**
 * LeadOS routes: Internal endpoints called by n8n.
 * Moved out of server.js unchanged; shared helpers still live in server.js and
 * arrive through `ctx`.
 */
module.exports = function registerInternalRoutes(app, ctx) {
const {
  Clients,
  Conversations,
  Leads,
  Messages,
  axios,
  internalAuth,
  io,
  upsertOne,
} = ctx;
const { tenantCanSend, tenantLifecycle } = require('../../services/lifecycle');
const { internalPlatformAuth } = require('../../middleware/authMiddleware');
const ai = require('../../services/aiAutomation');
const sendPolicy = require('../../services/sendPolicy');
const numberHealth = require('../../services/numberHealth');
const aiLatency = require('../../services/aiLatency');
const { renderTemplate } = require('../../services/templateText');
const brainEngine = require('../../services/brainEngine');
const brandRouter = require('../../services/brandRouter');
const aiAllowance = require('../../services/billing/aiAllowance');
const erasure = require('../../services/erasure');
const { BrainDocs } = ctx;
const planAccess = require('../../services/planAccess');

/**
 * What n8n gets when the plan does not include the AI: a normal answer that
 * says nothing was sent. An error would make the workflows retry, raise a
 * false handover, or (WF3) send a template instead. Null when it may go on; a
 * plan that cannot be read throws a 503, which n8n may retry.
 */
async function planStop(req, what, sections = ['ai_brain']) {
  for (const section of sections) {
    const plan = await planAccess.allows(section, { req, kind: 'service', what });
    if (plan.code === 'PLAN_LOCKED') return { success: false, sent: false, code: 'PLAN_LOCKED', section, reason: plan.reason };
    if (!plan.ok) throw new SendError(503, plan.reason, plan.code);
  }
  return null;
}
// AI follow-ups are written by the AI Brain and belong to Follow-ups: both must be open.
const FOLLOWUP_SECTIONS = ['followups', 'ai_brain'];
const followupTemplates = (tenant) => [tenant?.followup_template, process.env.AI_FOLLOWUP_TEMPLATE, 'follow_up'].filter(Boolean);
// ── INTERNAL (called by n8n) ──────────────────────────────

// POST /api/internal/save-conversation
app.post('/api/internal/save-conversation', internalAuth, async (req, res) => {
  try {
    const { lead_id, direction, message, sender, wa_message_id } = req.body;
    // The old SQL wrote message columns into conversations (which has none of
    // them); store the message on the lead's conversation instead.
    const lead = await Leads.findOne({ id: lead_id }, { _id: 0, id: 1, phone: 1 }).lean();
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const conversation = await upsertOne(
      Conversations,
      lead.phone ? { phone: lead.phone } : { lead_id: lead.id },
      { $set: { lead_id: lead.id, last_message: message, last_message_at: new Date() } },
      { lead_id: lead.id, phone: lead.phone || null, status: 'open', last_message: message, last_message_at: new Date(), created_at: new Date() }
    );
    await Messages.create({
      conversation_id: conversation.id, direction, content: message, msg_type: 'text', wa_msg_id: wa_message_id || null,
      is_ai: sender === 'ai' || sender === 'bot', status: 'sent', sent_at: new Date(),
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/internal/update-lead
app.post('/api/internal/update-lead', internalAuth, async (req, res) => {
  try {
    const { lead_id, status, score, interest } = req.body;
    const leadChanges = { updated_at: new Date() };
    if (status != null) leadChanges.status = status;
    if (score != null) leadChanges.score = score;
    if (interest != null) leadChanges.interest = interest;
    await Leads.updateOne({ id: lead_id }, { $set: leadChanges });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

class SendError extends Error {
  constructor(status, error, code) { super(error); this.status = status; this.code = code; }
}

// Sends one WhatsApp message to a lead of the calling tenant with the brand's
// own token (never handed to n8n), then stores it on the lead's thread.
// `build(to)` returns the Graph payload; `content` is what the inbox shows (or
// an async function of { lead, brand } returning { text, buttons }, for templates
// rendered in the brand's own WABA).
// Every send passes the send policy first: free text only inside the 24-hour
// window, marketing templates only to opted-in contacts on a healthy number,
// and the number's per-minute and daily limits.
async function sendToLead(req, leadIdRaw, content, build, { kind = 'service', messageType = 'text', templateName = null, templateLanguage = null } = {}) {
  const leadId = Number(leadIdRaw);
  if (!Number.isInteger(leadId) || leadId <= 0) throw new SendError(400, 'lead_id is required');
  if (!(await tenantCanSend(req.tenant.id))) throw new SendError(403, 'This workspace cannot send messages', 'SEND_BLOCKED');

  const lead = await Leads.findOne({ id: leadId }, { _id: 0 }).lean();
  if (!lead || !lead.phone) throw new SendError(404, 'Lead not found');
  if (await erasure.isErased(lead.phone)) throw new SendError(409, erasure.ERASED_MESSAGE, 'CONTACT_ERASED');
  const brand = lead.client_id != null
    ? await Clients.findOne({ id: lead.client_id }, { _id: 0, id: 1, phone_number_id: 1, wa_access_token: 1 }).lean()
    : null;
  if (!brand?.phone_number_id || !brand?.wa_access_token) throw new SendError(409, 'WhatsApp is not connected for this lead', 'WHATSAPP_NOT_CONNECTED');
  const shown = typeof content === 'function' ? await content({ lead, brand }) : { text: content, buttons: [] };

  const resolvedKind = messageType === 'template' && templateName
    ? await sendPolicy.templateKind(templateName, { phoneNumberId: brand.phone_number_id, clientId: brand.id, language: templateLanguage })
    : kind;
  const check = await sendPolicy.checkSend({ lead, kind: resolvedKind, messageType, phoneNumberId: brand.phone_number_id });
  if (!check.ok) throw new SendError(check.status, check.message, check.code);
  const slot = await numberHealth.reserveSlot(brand.phone_number_id, { countsTowardDailyCap: messageType === 'template' });
  if (!slot.ok) {
    const err = new SendError(429, slot.message, slot.reason === 'daily_cap' ? 'DAILY_CAP_REACHED' : 'RATE_LIMITED');
    err.retryAt = slot.retryAt;
    throw err;
  }

  const to = String(lead.phone).replace(/\D/g, '');
  let waMessageId = null;
  try {
    const sent = await axios.post(`https://graph.facebook.com/v21.0/${brand.phone_number_id}/messages`,
      { messaging_product: 'whatsapp', to, ...build(to) },
      { headers: { Authorization: `Bearer ${brand.wa_access_token}`, 'Content-Type': 'application/json' }, timeout: 15000 });
    waMessageId = sent.data?.messages?.[0]?.id || null;
  } catch (err) {
    throw new SendError(502, err.response?.data?.error?.message || 'WhatsApp refused the message', 'WHATSAPP_SEND_FAILED');
  }

  const conversation = await upsertOne(
    Conversations,
    { phone: to.slice(-10) },
    { $set: { lead_id: lead.id, last_message: shown.text, last_message_at: new Date() } },
    { lead_id: lead.id, status: 'open', last_message: shown.text, last_message_at: new Date(), created_at: new Date() }
  );
  const isTemplate = messageType === 'template';
  const saved = await Messages.create({
    conversation_id: conversation.id, direction: 'outbound', content: shown.text, msg_type: isTemplate ? 'template' : 'text',
    ...(isTemplate ? { template_name: templateName, template_language: templateLanguage, template_snapshot: shown.snapshot } : {}),
    wa_msg_id: waMessageId, is_ai: true, status: 'sent', sent_at: new Date(),
  });
  io.emit('ai_typing', { lead_id: String(lead.id), typing: false });
  io.emit('outgoing_message', { lead_id: String(lead.id), message: {
    id: saved.id, direction: 'outbound', content: shown.text, type: saved.msg_type, wa_msg_id: waMessageId, status: 'sent', is_ai: true, timestamp: saved.sent_at,
    ...(isTemplate ? { template_name: templateName, template_buttons: shown.buttons || [], template_snapshot: shown.snapshot } : {}),
  } });
  return { success: true, wa_message_id: waMessageId, message_id: saved.id };
}

const sendRoute = (name, handler) => async (req, res) => {
  try {
    res.json(await handler(req));
  } catch (err) {
    if (err instanceof SendError) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}), ...(err.retryAt ? { retry_at: err.retryAt } : {}) });
    console.error(`[internal/${name}]`, err.message);
    res.status(500).json({ error: 'Server error' });
  }
};

// POST /api/internal/send-reply   { lead_id, message }
// n8n's AI reply (inside the 24-hour customer window).
app.post('/api/internal/send-reply', internalAuth, sendRoute('send-reply', async (req) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message || message.length > 4096) throw new SendError(400, 'message must be 1 to 4096 characters');
  const leadId = Number(req.body?.lead_id);
  if (!Number.isInteger(leadId) || leadId <= 0) throw new SendError(400, 'lead_id is required');
  const target = await Leads.findOne({ id: leadId }, { _id: 0, opted_out: 1, whatsapp_opt_out: 1 }).lean();
  if (!target) throw new SendError(404, 'Lead not found');
  const stopped = await planStop(req, 'AI reply');
  if (stopped) return stopped;
  // Refused / STOP: the AI sends nothing more (also a reply that was already being drafted).
  if (ai.optedOut(target)) throw new SendError(409, 'This contact asked us not to message them', 'CONTACT_OPTED_OUT');
  // Same plan allowance and wallet as the AI Brain: no money, no AI reply.
  const gate = await aiAllowance.check(req.tenant);
  if (!gate.allowed) {
    await aiAllowance.notifyBlocked(gate);
    throw new SendError(402, gate.reason, gate.code || 'AI_ALLOWANCE_USED');
  }
  const result = await aiAllowance.sendWithTrialLimit(gate, () => sendToLead(req, req.body?.lead_id, message, () => ({ type: 'text', text: { body: message } }))).catch((err) => {
    if (['TRIAL_CAP_REACHED', 'TRIAL_ENDED', 'PLAN_CHANGED'].includes(err.code)) throw new SendError(402, err.message, err.code);
    throw err;
  });
  aiLatency.replied(req.body?.lead_id);
  await aiAllowance.settle(gate, { referenceType: 'message', referenceId: result.message_id });
  return result;
}));

// POST /api/internal/ai/reply   { lead_id, message_id }
// The AI Brain workflow sends only these ids; the tenant comes from the service
// call, and a lead or message of another tenant is 404. The server builds the
// prompt, applies every check, sends the reply and writes ai_reply_logs.
app.post('/api/internal/ai/reply', internalAuth, async (req, res) => {
  try {
    const leadId = Number(req.body?.lead_id);
    const messageId = Number(req.body?.message_id);
    if (!Number.isInteger(leadId) || leadId <= 0 || !Number.isInteger(messageId) || messageId <= 0) {
      return res.status(400).json({ error: 'lead_id and message_id are required' });
    }
    const stopped = await planStop(req, 'AI reply');
    if (stopped) return res.json(stopped);
    const send = async (message) => {
      const result = await sendToLead(req, leadId, message, () => ({ type: 'text', text: { body: message } }));
      aiLatency.replied(leadId);
      return result.message_id;
    };
    const result = await brainEngine.respond({ io, tenant: req.tenant, leadId, messageId, send });
    if (result.status) return res.status(result.status).json({ error: result.error });
    io.emit('ai_typing', { lead_id: String(leadId), typing: false });
    res.json(result);
  } catch (err) {
    if (err instanceof SendError) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error('[internal/ai/reply]', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/internal/send-template   { lead_id, template, language?, body_params?, header_params? }
// Approved templates (welcome, payment confirmation); work outside the window.
// The inbox shows the real text: header and body with these values, footer
// and buttons, from the template in the lead's brand WABA.
app.post('/api/internal/send-template', internalAuth, sendRoute('send-template', async (req) => {
  const template = String(req.body?.template || '').trim();
  const language = String(req.body?.language || 'en').trim();
  const params = Array.isArray(req.body?.body_params) ? req.body.body_params : [];
  const headerParams = Array.isArray(req.body?.header_params) ? req.body.header_params : [];
  if (!/^[a-z0-9_]{1,512}$/.test(template)) throw new SendError(400, 'template must be an approved template name (a-z, 0-9, _)');
  if (!/^[a-zA-Z_]{2,10}$/.test(language)) throw new SendError(400, 'language must be a code such as en or en_US');
  if (params.length > 20 || params.some((v) => String(v ?? '').length > 1024)) throw new SendError(400, 'body_params: up to 20 values of 1024 characters');
  if (headerParams.length > 1 || headerParams.some((v) => String(v ?? '').length > 60)) throw new SendError(400, 'header_params: one value of up to 60 characters');
  if (followupTemplates(req.tenant).includes(template)) {
    const stopped = await planStop(req, 'follow-up template', FOLLOWUP_SECTIONS);
    if (stopped) return stopped;
  }
  const body = params.map((v) => String(v ?? ''));
  const header = headerParams.map((v) => String(v ?? ''));
  const components = [
    ...(header.length ? [{ type: 'header', parameters: header.map((text) => ({ type: 'text', text })) }] : []),
    ...(body.length ? [{ type: 'body', parameters: body.map((text) => ({ type: 'text', text })) }] : []),
  ];
  const content = async ({ lead }) => (await renderTemplate(template, language, { header, body }, { clientId: lead.client_id }))
    || { text: `[Template] ${template}`, buttons: [] };
  return sendToLead(req, req.body?.lead_id, content, () => ({
    type: 'template', template: { name: template, language: { code: language }, ...(components.length ? { components } : {}) },
  }), { messageType: 'template', templateName: template, templateLanguage: language });
}));

// GET /api/internal/context?lead_id=&before_message_id=&limit=
// Everything WF1/WF3 need to write one reply: business settings, knowledge,
// the lead and its recent messages (older than before_message_id, which is
// the message being answered and is sent separately).
app.get('/api/internal/context', internalAuth, async (req, res) => {
  try {
    const leadId = Number(req.query.lead_id);
    if (!Number.isInteger(leadId) || leadId <= 0) return res.status(400).json({ error: 'lead_id is required' });
    const lead = await Leads.findOne({ id: leadId }, { _id: 0 }).lean();
    if (!lead) return res.status(404).json({ error: 'Lead not found' }); // tenant scope: another tenant's lead is 404
    // Without AI Brain in the plan: "AI paused" and none of the workspace's
    // texts, so the workflow ends here and nothing reaches the AI.
    if (await planStop(req, 'AI context')) {
      return res.json({
        business_name: req.tenant?.name || null, language: null, tone: null, rules: null, scoring_rules: null, supervised: false,
        ai_paused: true, code: 'PLAN_LOCKED', brain: [], lead: { id: lead.id, name: null, status: null, score: null, interest: null }, messages: [],
      });
    }
    aiLatency.contextFetched(lead.id);
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 30);
    const before = Number(req.query.before_message_id);
    const conversationIds = await Conversations.distinct('id', { lead_id: lead.id });
    const filter = { conversation_id: { $in: conversationIds } };
    if (Number.isInteger(before) && before > 0) filter.id = { $lt: before };
    const [chatBrand, brain, messages] = await Promise.all([
      brandRouter.chatBrandName(lead),
      (lead.brand_client_id ?? lead.client_id) != null ? BrainDocs.find({ client_id: lead.brand_client_id ?? lead.client_id, is_active: { $ne: false } }, { _id: 0, doc_type: 1, content: 1 }).lean() : [],
      Messages.find(filter, { _id: 0, id: 1, direction: 1, content: 1, is_ai: 1, sent_at: 1 }).sort({ id: -1 }).limit(limit).lean(),
    ]);
    const tenant = req.tenant || {};
    res.json({
      business_name: chatBrand || tenant.name || null,
      language: tenant.ai_language || null,
      tone: tenant.ai_tone || null,
      rules: tenant.ai_rules || null,
      scoring_rules: tenant.scoring_rules || null,
      supervised: Boolean(tenant.ai_supervised),
      ai_paused: Boolean(lead.ai_paused) || ai.optedOut(lead),
      brain: brain.filter((b) => b.content).map((b) => ({ doc_type: b.doc_type, content: b.content })),
      lead: { id: lead.id, name: lead.name || null, status: lead.status || null, score: lead.score ?? null, interest: lead.interest || null },
      messages: messages.reverse().map((m) => ({ id: m.id, direction: m.direction, content: m.content || '', is_ai: Boolean(m.is_ai), at: m.sent_at })),
    });
  } catch (err) {
    if (err instanceof SendError) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error('[internal/context]', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/internal/handover   { lead_id, reason, draft?, mode? }
// mode: pause (default: AI stops for this chat), notify (a person is told,
// AI continues), hot (hot-lead alert, once per lead).
app.post('/api/internal/handover', internalAuth, async (req, res) => {
  try {
    const leadId = Number(req.body?.lead_id);
    const mode = req.body?.mode || 'pause';
    if (!Number.isInteger(leadId) || leadId <= 0) return res.status(400).json({ error: 'lead_id is required' });
    if (!['pause', 'notify', 'hot'].includes(mode)) return res.status(400).json({ error: 'mode must be pause, notify or hot' });
    const result = await ai.handover(io, { leadId, reason: req.body?.reason, draft: req.body?.draft, mode });
    if (!result) return res.status(404).json({ error: 'Lead not found' });
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[internal/handover]', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/internal/followups/due   (service key, all tenants)
// Leads whose AI follow-up is due. Each returned lead is leased for an hour
// so an overlapping run cannot send it twice; /followups/mark sets the real
// next date. Paused, opted-out, closed and blocked leads never appear, and
// nothing is returned outside 9:00-21:00 in the workspace's time zone.
app.get('/api/internal/followups/due', internalPlatformAuth, async (req, res) => {
  try {
    const now = new Date();
    // Lifetime cap (AI_FOLLOWUP_MAX_TOTAL, default 1): a lead that has used its
    // follow-ups never comes back; any queued date is retired.
    const cap = ai.followupCap();
    await Leads.updateMany({ ai_followup_due: { $ne: null }, $or: [{ ai_followup_step: { $gte: cap } }, { ai_followups_sent: { $gte: cap } }] }, { $set: { ai_followup_due: null } });
    const leads = await Leads.find({
      ai_followup_due: { $ne: null, $lte: now },
      ai_followup_step: { $lt: Math.min(ai.MAX_FOLLOWUP_STEPS, cap) },
      $or: [{ ai_followups_sent: null }, { ai_followups_sent: { $lt: cap } }],
      ai_paused: { $ne: true },
      needs_human: { $ne: true },
      opted_out: { $ne: true },
      whatsapp_opt_out: { $ne: true },
      status: { $nin: ai.CLOSED_STATUSES },
      phone: { $nin: [null, ''] },
    }, { _id: 0, id: 1, tenant_id: 1, name: 1, ai_followup_step: 1, ai_followups_sent: 1, ai_followup_due: 1, ai_followup_promised_for: 1, last_inbound_at: 1, whatsapp_opt_in: 1 }).sort({ ai_followup_due: 1 }).limit(100).lean();

    const tenants = new Map();
    const items = [];
    for (const lead of leads) {
      if (!tenants.has(lead.tenant_id)) {
        const { tenant } = await tenantLifecycle(lead.tenant_id);
        const usable = tenant && (await tenantCanSend(lead.tenant_id)) && tenant.ai_enabled !== false && tenant.ai_followups_enabled !== false;
        let open = Boolean(usable);
        for (const section of open ? FOLLOWUP_SECTIONS : []) {
          const plan = await planAccess.allows(section, { tenant, kind: 'service', what: 'AI follow-ups due' });
          // Not in the plan: the waiting dates are dropped, so old follow-ups
          // neither block this list nor go out weeks later after an upgrade.
          if (plan.code === 'PLAN_LOCKED') await Leads.updateMany({ tenant_id: lead.tenant_id, ai_followup_due: { $ne: null, $lte: now } }, { $set: { ai_followup_due: null } });
          if (!plan.ok) { open = false; break; }
        }
        tenants.set(lead.tenant_id, open ? tenant : null);
      }
      const tenant = tenants.get(lead.tenant_id);
      if (!tenant || !ai.inSendingHours(tenant, now)) continue;
      // Per-workspace plan (tenant.ai_followup_plan); unset keeps the 2/3/5-day schedule.
      const plan = ai.planOf(tenant);
      const maxSteps = ai.maxStepsFor(tenant);
      let step = Number(lead.ai_followup_step || 0) + 1;
      if (ai.followupsUsed(lead) >= maxSteps) {
        await Leads.updateOne({ id: lead.id, tenant_id: lead.tenant_id }, { $set: { ai_followup_due: null } });
        continue;
      }
      const inboundMs = lead.last_inbound_at ? new Date(lead.last_inbound_at).getTime() : 0;
      const windowOpen = inboundMs > 0 && now.getTime() - inboundMs < ai.DAY_MS;
      if (plan === 'quick') {
        const stop = () => Leads.updateOne({ id: lead.id, tenant_id: lead.tenant_id, ai_followup_due: lead.ai_followup_due }, { $set: { ai_followup_due: null } });
        if (step > maxSteps) { await stop(); continue; }
        // Nudges 1 and 2 are free text and only exist inside the 24-hour window.
        // Once it has closed, only the single approved template may still go out.
        if (step <= ai.QUICK.max_nudges && !windowOpen && !lead.ai_followup_promised_for) {
          if (!ai.templateAfterWindow(tenant)) { await stop(); continue; }
          step = maxSteps;
        }
        // The template step waits for the window to close.
        if (step > ai.QUICK.max_nudges && windowOpen) continue; // (a day the customer promised keeps today's template path)
      }
      // Outside the 24-hour window the follow-up is a marketing template:
      // only contacts who opted in get one (send-template refuses the rest).
      const inboundAt = lead.last_inbound_at ? new Date(lead.last_inbound_at).getTime() : 0;
      if (!(inboundAt > 0 && now.getTime() - inboundAt < ai.DAY_MS) && lead.whatsapp_opt_in !== true) continue;
      const leased = await Leads.updateOne(
        { id: lead.id, tenant_id: lead.tenant_id, ai_followup_due: lead.ai_followup_due },
        { $set: { ai_followup_due: new Date(now.getTime() + ai.HOUR_MS) } },
      );
      if (leased.modifiedCount !== 1) continue;
      const lastInbound = lead.last_inbound_at ? new Date(lead.last_inbound_at).getTime() : 0;
      items.push({
        tenant_id: lead.tenant_id,
        lead_id: lead.id,
        name: lead.name || null,
        step,
        plan,
        max_steps: maxSteps,
        // The customer named this day themselves ("I will contact you on Monday").
        promised: Boolean(lead.ai_followup_promised_for),
        in_window: lastInbound > 0 && now.getTime() - lastInbound < ai.DAY_MS,
        template: tenant.followup_template || process.env.AI_FOLLOWUP_TEMPLATE || 'follow_up',
        language: tenant.language || 'en',
      });
    }
    res.json({ items });
  } catch (err) {
    console.error('[internal/followups/due]', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/internal/followups/mark   { lead_id, step }
app.post('/api/internal/followups/mark', internalAuth, async (req, res) => {
  try {
    // Nothing was sent, so nothing is counted; the date is dropped.
    const stopped = await planStop(req, 'AI follow-up', FOLLOWUP_SECTIONS);
    if (stopped) {
      await Leads.updateOne({ id: Number(req.body?.lead_id) }, { $set: { ai_followup_due: null } });
      return res.json(stopped);
    }
    const ok = await ai.markFollowupSent(req.body?.lead_id, req.body?.step);
    if (!ok) return res.status(400).json({ error: `lead_id and a step from 1 to ${Math.min(ai.MAX_FOLLOWUP_STEPS, ai.followupCap())} are required` });
    res.json({ success: true });
  } catch (err) {
    if (err instanceof SendError) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error('[internal/followups/mark]', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});
};
