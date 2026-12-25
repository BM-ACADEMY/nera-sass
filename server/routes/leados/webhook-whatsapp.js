/**
 * LeadOS routes: WhatsApp Cloud API webhook.
 * Moved out of server.js unchanged; shared helpers still live in server.js and
 * arrive through `ctx`.
 */
const { postToN8n } = require('../../services/n8n');
const aiLatency = require('../../services/aiLatency');
const { reviewTiming } = require('../../services/metaTemplateApi');
const { MetaWhatsappTemplates, CampaignMessageQueue } = require('../../models');
const messagingApiReceipts = require('../../services/messagingApiReceipts');
const { notifyStaff, notifyWorkspace } = require('../../services/realtime');
const alerts = require('../../services/alerts');
const planAccess = require('../../services/planAccess');
const campaignStats = require('../../services/campaignStats');
const { cleanReasonCode } = require('../../services/templateRejection');
module.exports = function registerWebhookWhatsappRoutes(app, ctx) {
const {
  CampaignLogs,
  Clients,
  Conversations,
  Leads,
  Messages,
  NO_ID,
  Templates,
  aiReplyQueue,
  axios: ctxAxios,
  fs: ctxFs,
  getLeadOSBrand,
  io,
  openRouter,
  phoneTailRegex,
  upsertOne,
} = ctx;
const MetaWhatsappPhoneNumbers = ctx.MetaWhatsappPhoneNumbers || require('../../models').MetaWhatsappPhoneNumbers;
const path = ctx.path || require('path');
const fs = ctxFs || require('fs');
const axios = ctxAxios || require('axios');
const SERVER_ROOT = ctx.SERVER_ROOT || path.resolve(__dirname, '../../');
const { runAsSystem, runAsTenant } = require('../../services/tenantContext');
const { requireMetaSignature } = require('../../services/metaWebhookSignature');
const platformInbox = require('../../services/platformInbox');
const mediaStore = require('../../services/mediaStore');
const aiAutomation = require('../../services/aiAutomation');
const erasure = require('../../services/erasure');
const replyWebhook = require('../../services/replyWebhook');
const { describeInbound } = require('../../services/waInboundText');
const brainEngine = require('../../services/brainEngine');
const { tenantLifecycle } = require('../../services/lifecycle');
const consent = require('../../services/consent');
const numberHealth = require('../../services/numberHealth');
const optOutKeywords = require('../../services/optOutKeywords');

const digitsOnly = (value) => String(value || '').replace(/\D/g, '');

// Which workspace numbers a WABA-level quality event is about. Quality
// webhooks name the number by its display phone, account events by the WABA.
async function numbersForQualityEvent({ wabaId, displayPhone }) {
  return runAsSystem(async () => {
    const projection = { _id: 0, id: 1, tenant_id: 1, phone_number_id: 1 };
    const digits = digitsOnly(displayPhone);
    if (digits.length >= 10) {
      const inventory = await MetaWhatsappPhoneNumbers.find({ display_phone_number: phoneTailRegex(digits) }, { _id: 0, phone_number_id: 1 }).lean();
      const ids = inventory.map((row) => String(row.phone_number_id));
      const byInventory = ids.length ? await Clients.find({ phone_number_id: { $in: ids } }, projection).lean() : [];
      if (byInventory.length) return byInventory;
      const byNumber = await Clients.find({ whatsapp_number: phoneTailRegex(digits), phone_number_id: { $nin: [null, ''] } }, projection).lean();
      if (byNumber.length) return byNumber;
    }
    if (wabaId) return Clients.find({ wa_business_id: String(wabaId), phone_number_id: { $nin: [null, ''] } }, projection).lean();
    return [];
  }, 'webhook-wa-quality-lookup');
}

// Confirms a STOP or START inside the open 24-hour window (the customer just
// wrote), with the brand's own token. Best effort: never blocks the webhook.
async function sendConsentConfirmation({ client, to, kind, language }) {
  const token = client?.wa_access_token;
  if (!token || !client?.phone_number_id) return;
  try {
    await axios.post(
      `https://graph.facebook.com/v21.0/${client.phone_number_id}/messages`,
      { messaging_product: 'whatsapp', to, type: 'text', text: { body: optOutKeywords.confirmationText(kind, language) } },
      { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, timeout: 10000 },
    );
  } catch (err) {
    console.error('[Webhook] Consent confirmation not sent:', err.response?.data?.error?.message || err.message);
  }
}

// GET — Meta webhook verification
app.get('/webhook/whatsapp', (req, res) => {
  const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
  if (mode === 'subscribe' && token === process.env.WA_VERIFY_TOKEN) {
    console.log('WhatsApp webhook verified');
    return res.send(challenge);
  }
  res.sendStatus(403);
});

// POST — incoming WhatsApp messages + template status updates. Only requests
// signed by Meta (X-Hub-Signature-256 over the raw body) get past this point;
// anything else is refused before it is logged, stored or acted on.
app.post('/webhook/whatsapp', requireMetaSignature, async (req, res) => {
  try {
    const body = req.body;

    // The platform's own number goes to the admin inbox only, before anything
    // is logged to disk or matched to a customer workspace.
    const platformId = platformInbox.platformPhoneId();
    if (platformId && body?.object === 'whatsapp_business_account') {
      const platformValues = [];
      for (const entry of body.entry || []) {
        entry.changes = (entry.changes || []).filter((change) => {
          const mine = change.field === 'messages' && String(change.value?.metadata?.phone_number_id || '') === platformId;
          if (mine) platformValues.push(change.value);
          return !mine;
        });
      }
      for (const value of platformValues) {
        await platformInbox.handleWebhookValue(value).catch((error) => console.error('[Platform inbox] Webhook failed:', error.message));
      }
      if (platformValues.length && (body.entry || []).every((entry) => !entry.changes.length)) return res.sendStatus(200);
    }

    // Raw webhook payloads are never written to disk: they hold customer
    // phone numbers and message text.
    if (!body.object || body.object !== 'whatsapp_business_account') {
      return res.sendStatus(200);
    }

    // n8n may relay every Meta callback through this legacy LeadOS endpoint.
    // Route Alliance events into the isolated Alliance webhook before any
    // LeadOS contacts, conversations, messages, or campaign logs are touched.
    const alliancePhoneNumberId = String(process.env.ALLIANCE_WA_PHONE_NUMBER_ID || '');
    const isAllianceEvent = alliancePhoneNumberId && (body.entry || []).some((entry) =>
      (entry.changes || []).some((change) =>
        String(change.value?.metadata?.phone_number_id || '') === alliancePhoneNumberId
      )
    );
    if (isAllianceEvent) {
      // The Alliance relay refuses unauthenticated calls, so without the key
      // there is nothing to relay to.
      if (!process.env.INTERNAL_API_KEY) {
        console.error('[Alliance Webhook] INTERNAL_API_KEY is not set; Alliance event dropped');
        return res.sendStatus(200);
      }
      const localPort = Number(process.env.PORT) || 3601;
      await axios.post(
        `http://127.0.0.1:${localPort}/api/alliance-inbox/webhook`,
        body,
        {
          headers: {
            'Content-Type': 'application/json',
            'x-internal-key': process.env.INTERNAL_API_KEY,
          },
          timeout: 10000,
        }
      );
      console.log('[Alliance Webhook] Routed n8n callback to isolated Alliance Inbox');
      return res.sendStatus(200);
    }

    // ── FILTER UNMANAGED PHONE NUMBERS ─────────────────────
    let hasValidPhoneNumber = true; // Default true for non-message events
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field === 'messages') {
          hasValidPhoneNumber = false;
          const phoneNumberId = change.value?.metadata?.phone_number_id;
          if (phoneNumberId) {
            // Only numbers connected to a brand profile are managed; no environment number.
            if (await runAsSystem(() => Clients.exists({ phone_number_id: String(phoneNumberId) }), 'webhook-wa-check')) {
              hasValidPhoneNumber = true;
            }
          }
        } else {
          hasValidPhoneNumber = true; // Let template updates pass
        }
      }
    }

    if (!hasValidPhoneNumber) {
      console.log('🚫 Ignored webhook for unmanaged phone_number_id');
      return res.sendStatus(200);
    }

    // Customer WhatsApp payloads are never copied to an external system from
    // here (the former hard-coded forward to a third-party n8n was removed).

    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {

        // ── TEMPLATE STATUS UPDATES ──────────────────────────
        if (change.field === 'message_template_status_update') {
          const { event, message_template_id, message_template_name, reason } = change.value || {};
          console.log(`📋 Template status update: ${message_template_name} → ${event}`);

          // The Meta inventory cache (admin Template Management) follows every
          // status change at once, whichever WABA the template belongs to.
          if (message_template_id && event) {
            const cacheUpdate = await runAsSystem(async () => {
              const previous = await MetaWhatsappTemplates.findOne({ template_id: String(message_template_id) }, { _id: 0, status: 1, submitted_at: 1, reviewed_at: 1 }).lean();
              const timing = reviewTiming(previous, event);
              return MetaWhatsappTemplates.updateOne(
                { template_id: String(message_template_id) },
                {
                  $set: { status: String(event).toUpperCase(), 'raw_data.status': String(event).toUpperCase(), 'raw_data.rejected_reason': reason || null, last_synced_at: new Date(), ...(timing?.$set || {}) },
                  ...(timing?.$unset ? { $unset: timing.$unset } : {}),
                },
              );
            }, 'webhook-wa-template-cache');
            if (cacheUpdate.matchedCount) notifyStaff('templates:changed', { template_id: String(message_template_id), status: event });
            // A template made on the Meta side only (no LeadOS row) still reaches its workspace.
            if (cacheUpdate.matchedCount) {
              await alerts.templateStatusChanged({ templateId: message_template_id, name: message_template_name, event, reason })
                .catch((noticeError) => console.error('[WA Webhook] Template notice failed:', noticeError.message));
            }
          }

          const template = await runAsSystem(() => Templates.findOne(
            { $or: [{ meta_template_id: String(message_template_id) }, { name: message_template_name }] },
            { id: 1, tenant_id: 1, name: 1 }
          ).lean(), 'webhook-wa-template-lookup');

          if (!template || !template.tenant_id) {
            console.warn(`[WA Webhook] Template "${message_template_name}" (${message_template_id}) not found or unassigned to a tenant`);
            continue;
          }

          let newStatus = null;
          if (event === 'APPROVED') newStatus = 'approved';
          else if (['REJECTED', 'PAUSED', 'DISABLED'].includes(event)) newStatus = 'rejected';
          else if (event === 'PENDING_DELETION') newStatus = 'draft';

          if (newStatus) {
            await runAsTenant(template.tenant_id, async () => {
              const templateStatusUpdate = { status: newStatus };
              if (newStatus === 'approved') templateStatusUpdate.approved_at = new Date();
              // Meta's reason code, kept so the customer can fix the template and resubmit (plan N4).
              if (newStatus === 'rejected') {
                templateStatusUpdate.rejection_reason = cleanReasonCode(reason) || (event === 'REJECTED' ? 'UNSPECIFIED' : event);
                templateStatusUpdate.rejected_at = new Date();
              } else {
                templateStatusUpdate.rejection_reason = null;
              }
              const updateResult = await Templates.updateOne(
                { id: template.id },
                { $set: templateStatusUpdate }
              );
              if (updateResult.matchedCount) {
                notifyWorkspace('nav:changed'); // the Templates dot
                console.log(`✅ Template "${message_template_name}" updated to ${newStatus} (tenant ${template.tenant_id})`);
              }
              try {
                const noticeId = message_template_id || `local-${template.id}`;
                if (newStatus === 'rejected') {
                  await alerts.templateRejected({ id: noticeId, name: message_template_name || template.name, status: event, reason });
                } else {
                  await alerts.templateResubmitted(noticeId);
                }
              } catch (noticeError) {
                console.error('[WA Webhook] Template notice failed:', noticeError.message);
              }
            });
          }
          continue;
        }

        // ── META QUALITY SIGNALS ─────────────────────────────
        // phone_number_quality_update: { display_phone_number, event: FLAGGED |
        // UNFLAGGED | ONBOARDING | UPGRADE | DOWNGRADE, current_limit: TIER_* }
        // account_update: { event: DISABLED_UPDATE | ACCOUNT_RESTRICTION | ...,
        // ban_info?, restriction_info? } for the whole WABA (entry.id).
        if (change.field === 'phone_number_quality_update' || change.field === 'account_update') {
          const value = change.value || {};
          const event = value.event ? String(value.event).toUpperCase() : null;
          const detail = value.ban_info?.waba_ban_state || value.restriction_info?.map?.((r) => r.restriction_type).join(', ') || null;
          const numbers = await numbersForQualityEvent({ wabaId: entry.id, displayPhone: value.display_phone_number || value.phone_number });
          if (!numbers.length) {
            console.warn(`[WA Webhook] Quality event ${change.field}/${event} for an unmanaged number`);
            continue;
          }
          for (const number of numbers) {
            if (!number.tenant_id) continue;
            await runAsTenant(number.tenant_id, async () => {
              const result = await numberHealth.recordQuality(number.phone_number_id, {
                event, messagingLimit: value.current_limit || null, source: change.field, clientId: number.id, detail,
              });
              console.log(`[WA Webhook] Quality ${change.field}/${event} on ${number.phone_number_id} (tenant ${number.tenant_id})${result.paused ? ': marketing paused' : result.resumed ? ': marketing resumed' : ''}`);
            }).catch((err) => console.error('[WA Webhook] Quality update failed:', err.message));
          }
          continue;
        }

        // ── INCOMING MESSAGES & DELIVERY STATUSES ────────────
        if (change.field !== 'messages') continue;
        const value = change.value || {};
        const phoneNumberId = value.metadata?.phone_number_id;

        if (!phoneNumberId) {
          console.warn('[WA Webhook] Missing phone_number_id in metadata');
          continue;
        }

        // Trusted tenant resolution via phone_number_id
        const client = await runAsSystem(() => Clients.findOne(
          { phone_number_id: String(phoneNumberId) },
          { id: 1, tenant_id: 1, name: 1, phone_number_id: 1, wa_access_token: 1 }
        ).lean(), 'webhook-wa-client-lookup');

        if (!client || !client.tenant_id) {
          console.warn(`[WA Webhook] Unmanaged or unmapped phone_number_id: ${phoneNumberId}`);
          continue;
        }

        // Run all message and status processing in the resolved tenant context
        await runAsTenant(client.tenant_id, async () => {
          // Handle delivery/read status receipts
          if (value.statuses) {
            for (const s of value.statuses) {
              const wamid = s.id;
              const newStatus = s.status; // 'sent', 'delivered', 'read', 'failed'
              const errorMsg = s.errors ? s.errors[0].title : null;
              if (!wamid) continue;

              // Receipts can arrive late or twice: a chat message only moves forward (sent < delivered < read),
              // so a late "delivered" never overwrites "read". "failed" is always recorded.
              const rank = campaignStats.RANK[newStatus];
              const notAhead = rank ? { status: { $nin: Object.keys(campaignStats.RANK).filter((st) => campaignStats.RANK[st] >= rank) } } : {};
              // Why it failed, for the short reason under the message.
              const failure = newStatus === 'failed'
                ? { error: errorMsg || s.errors?.[0]?.message || null, error_code: s.errors?.[0]?.code ?? null }
                : {};
              await Messages.updateMany({ wa_msg_id: wamid, ...notAhead }, { $set: { status: newStatus, ...failure } });
              // Messaging API sends: a message Meta accepted but could not deliver turns its delivery-log row to failed, with the reason.
              await messagingApiReceipts.recordDeliveryFailure({ wamid, status: newStatus, errors: s.errors })
                .catch((err) => console.error('[Webhook Status] API delivery log update failed:', err.message));
              if (newStatus === 'failed') {
                // Rate-limit and spam-rate errors are signals about the number.
                const errorCode = s.errors?.[0]?.code;
                if (errorCode != null) {
                  await numberHealth.recordSendError(String(phoneNumberId), { code: errorCode, message: errorMsg })
                    .catch((err) => console.error('[Webhook Status] Number health update failed:', err.message));
                }
              }
              if (newStatus === 'failed' && errorMsg) {
                const failure = { status: newStatus, error_message: errorMsg, error_code: s.errors[0].code ?? null };
                await CampaignLogs.updateMany({ wa_message_id: wamid }, { $set: failure });
                // The queue row too, so "Retry failed" and a test send know it did not arrive.
                await CampaignMessageQueue.updateOne(
                  { wa_message_id: wamid, status: 'sent', $or: [{ campaign_id: { $ne: null } }, { source: 'campaign_test' }] },
                  { $set: { ...failure, processed_at: new Date() } },
                );
              } else if (campaignStats.RANK[newStatus]) {
                // delivered / read only ever move a message forward, whatever order Meta's receipts arrive in
                await campaignStats.advanceByMessageId(wamid, newStatus);
              } else {
                await CampaignLogs.updateMany({ wa_message_id: wamid }, { $set: { status: newStatus } });
              }

              // Emit real-time status update to CRM (scoped to tenant room)
              io.emit('message_status', { wa_message_id: wamid, status: newStatus, ...failure });
              if (newStatus === 'failed') {
                console.log(`[Webhook Status] ${wamid} → ${newStatus} (Error: ${errorMsg})`);
              } else {
                console.log(`[Webhook Status] ${wamid} → ${newStatus}`);
              }
            }
          }

          // Handle ALL incoming messages from customers (text, image, audio, video, document)
          for (const msg of value.messages || []) {
            const phone = msg.from;       // e.g. '919876543210'
            // A contact deleted on request is not stored again and gets no AI
            // reply or webhook event; nothing about the message is logged.
            if (await erasure.isErased(phone)) {
              console.log(`[Webhook] Ignored a message from an erased contact (tenant ${client.tenant_id})`);
              continue;
            }
            // Getnera's own ticket updates are shown in the chat; the AI never answers or follows them up.
            const fromPlatform = await platformInbox.isPlatformNumber(phone);
            const isForwarded = msg.context?.forwarded || msg.context?.frequently_forwarded || false;
            const waMessageId = msg.id;
            const referralAdId = msg.referral?.source_id ? String(msg.referral.source_id) : null;
            let referralCampaign = null;

            if (referralAdId) {
              referralCampaign = (await Leads.find({ ad_id: referralAdId }, { _id: 0, campaign_id: 1, campaign_name: 1, ad_id: 1, ad_name: 1, client_id: 1, updated_at: 1 }).lean())
                .sort((a, b) => Number(a.campaign_name == null) - Number(b.campaign_name == null) || new Date(b.updated_at || 0) - new Date(a.updated_at || 0))
                .map(({ updated_at, ...row }) => row)[0] || null;
            }

            // Extract text and media info based on message type
            // Every type gets a readable line (reaction, location, contact, sticker, unsupported...).
            const described = describeInbound(msg);
            let text = described.text;
            let msgType = described.msgType;
            if (fromPlatform && msg.type === 'unsupported') {
              const sentText = await platformInbox.sentTemplateText({ to: value.metadata?.display_phone_number, at: Number(msg.timestamp) * 1000 || Date.now() });
              if (sentText) { text = sentText; msgType = 'text'; }
            }
            const mediaUrl = described.mediaId ? `https://graph.facebook.com/v18.0/${described.mediaId}` : null;
            if (!['text', 'image', 'audio', 'video', 'document', 'button', 'interactive'].includes(msg.type)) {
              console.log(`[Webhook] Message type: ${msg.type}`);
            }

            // Find or auto-create lead by phone number within this tenant
            const phoneDigits = phone.replace(/\D/g, '');
            let lead = await Leads.findOne({ phone: phoneTailRegex(phoneDigits) }, NO_ID).sort({ created_at: -1 }).lean();
            if (lead) {
              const leadClient = lead.client_id != null ? await Clients.findOne({ id: lead.client_id }, { wa_access_token: 1, phone_number_id: 1 }).lean() : null;
              lead = { ...lead, client_wa_token: leadClient?.wa_access_token ?? null, client_phone_number_id: leadClient?.phone_number_id ?? null };
            }

            // A reply to a campaign message counts once, for the latest campaign that messaged this contact.
            if (lead?.id != null) {
              await campaignStats.recordReply(lead.id).catch((statsError) => console.error('[Webhook] Campaign reply count failed:', statsError.message));
            }

            if (!lead) {
              const newLead = await Leads.create({
                name: value.contacts?.[0]?.profile?.name || (fromPlatform ? 'Getnera Support' : phone),
                ...(fromPlatform ? { ai_paused: true, ai_paused_at: new Date() } : {}),
                phone,
                source: referralAdId ? 'facebook' : 'WhatsApp',
                client_id: client.id,
                status: 'new', score: 10, flow_step: 'welcome', created_at: new Date(),
                campaign_id: referralCampaign?.campaign_id || null,
                campaign_name: referralCampaign?.campaign_name || null,
                ad_id: referralAdId,
                ad_name: referralCampaign?.ad_name || msg.referral?.headline || null,
              });
              lead = newLead.toObject();
              lead.client_wa_token = client?.wa_access_token;
              lead.client_phone_number_id = client?.phone_number_id;
              console.log(`[Webhook] Auto-created lead (tenant ${client.tenant_id})`);
            } else {
              if (lead.phone !== phone) {
                await Leads.updateOne({ id: lead.id }, { $set: { phone } });
                lead.phone = phone;
              }
              if (referralAdId) {
                const referralUpdate = { source: 'facebook', ad_id: referralAdId, updated_at: new Date(), client_id: client.id };
                if (referralCampaign?.campaign_id) referralUpdate.campaign_id = referralCampaign.campaign_id;
                if (referralCampaign?.campaign_name) referralUpdate.campaign_name = referralCampaign.campaign_name;
                if (referralCampaign?.ad_name || msg.referral?.headline) referralUpdate.ad_name = referralCampaign?.ad_name || msg.referral?.headline;
                const updatedLead = await Leads.findOneAndUpdate({ id: lead.id }, { $set: referralUpdate }, { new: true, projection: NO_ID }).lean();
                lead = { ...lead, ...(updatedLead || {}) };
              }
            }

            // Audio transcription
            // Written out by the AI only with AI Brain in the plan; the voice note itself is always saved.
            if (msg.type === 'audio' && msg.audio?.id && openRouter.isConfigured && (await planAccess.allows('ai_brain', { tenantId: client.tenant_id, kind: 'ai', what: 'voice note transcription' })).ok) {
              try {
                const waToken = lead.client_wa_token || client?.wa_access_token;
                if (waToken) {
                  console.log(`[Audio] Fetching media URL for ${msg.audio.id}`);
                  const mediaRes = await axios.get(`https://graph.facebook.com/v18.0/${msg.audio.id}`, {
                    headers: { Authorization: `Bearer ${waToken}` }
                  });

                  if (mediaRes.data && mediaRes.data.url) {
                    console.log(`[Audio] Downloading audio from WhatsApp...`);
                    const audioRes = await axios.get(mediaRes.data.url, {
                      headers: { Authorization: `Bearer ${waToken}` },
                      responseType: 'arraybuffer'
                    });

                    const mimeType = mediaRes.data.mime_type || msg.audio?.mime_type || 'audio/ogg';
                    console.log('[Audio] Transcribing with OpenRouter...');
                    const transcription = await openRouter.models.generateContent({
                      model: openRouter.AUDIO_MODEL,
                      contents: [
                        {
                          text: 'Transcribe this WhatsApp voice note precisely in its original language. Return only the spoken words, without commentary or formatting.',
                        },
                        {
                          inlineData: {
                            mimeType,
                            data: Buffer.from(audioRes.data).toString('base64'),
                          },
                        },
                      ],
                    });
                    const transcriptionText = transcription?.text;

                    if (transcriptionText) {
                      console.log(`[Audio] Transcription success (${String(transcriptionText || '').length} chars)`);
                      text = transcriptionText.trim();
                    }
                  }
                }
              } catch (err) {
                console.error('[Audio Transcription Error]', err.response?.data || err.message);
              }
            }

            // Normalize phone to 10 digits
            const normalizedPhone = phoneDigits.slice(-10);

            // Upsert conversation thread within tenant
            const conversation = await upsertOne(
              Conversations,
              { phone: normalizedPhone },
              { $set: { lead_id: lead.id, last_message: text, last_message_at: new Date() } },
              { lead_id: lead.id, status: 'open', last_message: text, last_message_at: new Date(), created_at: new Date() }
            );
            const conversationId = conversation.id;

            // Save incoming message to messages table (avoid duplicate wa_msg_id)
            const existingMsg = waMessageId ? await Messages.exists({ wa_msg_id: waMessageId }) : null;

            if (existingMsg) {
              console.log(`[Webhook] Duplicate message skipped (wa_msg_id: ${waMessageId})`);
            } else {
              const inbound = await Messages.create({
                conversation_id: conversationId, direction: 'inbound', content: text, msg_type: msgType, media_url: mediaUrl,
                wa_msg_id: waMessageId, status: 'delivered', is_ai: false, sent_at: new Date(), is_forwarded: isForwarded,
              });
              const savedRows = [{
                id: inbound.id, direction: inbound.direction, content: inbound.content, type: inbound.msg_type, media_url: inbound.media_url,
                wa_msg_id: inbound.wa_msg_id, status: inbound.status, timestamp: inbound.sent_at, is_forwarded: inbound.is_forwarded,
              }];

              await Conversations.updateOne({ id: conversationId }, [{ $set: { unread_count: { $add: [{ $ifNull: ['$unread_count', 0] }, 1] } } }]);

              io.emit('incoming_message', { lead_id: String(lead.id), message: savedRows[0] });

              // The business's own reply webhook (signed, retried, logged without content).
              await replyWebhook.notifyReply({ leadId: lead.id, messageId: inbound.id });

              // Copy inbound media to the media server in the background: Meta
              // deletes it after about 30 days. Until the copy lands, the chat
              // shows it through /api/whatsapp-media.
              const inboundMediaId = ['image', 'audio', 'video', 'document', 'sticker'].includes(msg.type) ? msg[msg.type]?.id : null;
              const inboundToken = lead.client_wa_token || client?.wa_access_token;
              if (inboundMediaId && inboundToken && mediaStore.enabled()) {
                mediaStore.saveFromWhatsApp({ mediaId: inboundMediaId, token: inboundToken, name: msg.document?.filename })
                  .then((saved) => Messages.updateOne({ id: inbound.id }, { $set: { media_url: saved.ref } }))
                  .catch((err) => console.error(`[Webhook] Media copy failed for msg ${inbound.id}:`, err.message));
              }
              console.log(`[Webhook] ✅ Saved inbound ${msgType} → lead ${lead.id}, msg_id ${savedRows[0].id} (tenant ${client.tenant_id})`);

              // STOP / unsubscribe (English and Tamil) ends all marketing to this
              // contact at once; START opts them back in. Both are confirmed in
              // the customer's language inside the window they just opened.
              let consentChange = null;
              if (['text', 'button', 'interactive'].includes(msg.type) && text) {
                // START only re-subscribes a contact who is opted out; it never creates first-time consent.
                // A "No" only counts as a refusal when it answers a follow-up or an offer, never the brand question.
                const replyingTo = await aiAutomation.replyingTo({ leadId: lead.id, conversationIds: [conversationId], beforeId: inbound.id });
                const intent = optOutKeywords.optOutIntent(text, replyingTo);
                const stopCheck = intent === 'stop' ? optOutKeywords.detectOptOut(text) : { matched: false };
                const optInCandidate = stopCheck.matched ? { matched: false } : optOutKeywords.detectOptIn(text);
                const currentlyOptedOut = optInCandidate.matched
                  ? consent.optedOut(lead, await consent.getConsent({ phone: phoneDigits, leadId: lead.id }))
                  : false;
                const keywordChange = stopCheck.matched || optInCandidate.matched ? optOutKeywords.consentKeywordChange(text, { optedOut: currentlyOptedOut }) : { kind: null };
                const stop = keywordChange.kind === 'opt_out' ? { matched: true, keyword: keywordChange.keyword, language: keywordChange.language } : { matched: false };
                const start = keywordChange.kind === 'opt_in' ? { matched: true, keyword: keywordChange.keyword, language: keywordChange.language } : { matched: false };
                if (keywordChange.ignoredOptIn) console.log(`[Webhook] Opt-in keyword "${keywordChange.keyword}" from lead ${lead.id} ignored: the contact is not opted out`);
                // A refusal ("not interested", or "No" to an offer): same do-not-contact path as STOP,
                // but silent (no confirmation, no AI reply) and tagged opt_out_reason 'refused'.
                const refused = !stop.matched && !start.matched && !aiAutomation.optedOut(lead) && intent === 'refused';
                if (stop.matched || refused) {
                  const result = await consent.recordOptOut({ leadId: lead.id, phone: phoneDigits, source: refused ? 'inbound_refusal' : 'inbound_keyword', text, reason: refused ? 'refused' : 'stop' });
                  await aiAutomation.cancelFollowups(lead.id);
                  consentChange = { kind: 'opt_out', language: stop.language, keyword: stop.keyword || text, cancelled: result.cancelled_queued, silent: refused };
                  lead = { ...lead, opted_out: true, whatsapp_opt_out: true };
                  if (aiReplyQueue.has(lead.id)) { clearTimeout(aiReplyQueue.get(lead.id)); aiReplyQueue.delete(lead.id); }
                  io.emit('ai_typing', { lead_id: String(lead.id), typing: false });
                  console.log(`[Webhook] ${refused ? 'Refusal' : 'Opt-out keyword'} "${stop.keyword || text}" from lead ${lead.id}: ${result.cancelled_queued} queued marketing message(s) cancelled`);
                } else if (start.matched) {
                  await consent.recordOptIn({ leadId: lead.id, phone: phoneDigits, source: 'inbound_keyword', text });
                  consentChange = { kind: 'opt_in', language: start.language, keyword: start.keyword };
                  lead = { ...lead, opted_out: false, whatsapp_opt_out: false };
                  console.log(`[Webhook] Opt-in keyword "${start.keyword}" from lead ${lead.id}`);
                }
                if (consentChange) {
                  io.emit('contact_consent_changed', { lead_id: String(lead.id), status: consentChange.kind === 'opt_out' ? 'opted_out' : 'opted_in', source: 'inbound_keyword' });
                  if (!consentChange.silent) await sendConsentConfirmation({ client, to: phoneDigits, kind: consentChange.kind, language: consentChange.language });
                }
              }

              // The customer wrote: the AI follow-up schedule restarts from now, unless
              // they opted out or refused (above) or the one-follow-up cap is used.
              if (!fromPlatform) await aiAutomation.recordInbound(lead.id);

              const shouldTriggerAI = !fromPlatform && ['text', 'button', 'interactive', 'audio'].includes(msg.type) && consentChange?.kind !== 'opt_out';
              const aiWanted = shouldTriggerAI && process.env.N8N_WEBHOOK_URL && process.env.NODE_ENV !== 'test';
              // Paused chats (handed to a person), opted-out customers, blocked
              // workspaces and the hourly cap never reach n8n.
              const aiTenant = aiWanted ? (await tenantLifecycle(client.tenant_id)).tenant : null;
              const aiBlocked = aiWanted ? await aiAutomation.aiBlockReason(aiTenant, lead) : null;
              if (aiBlocked) {
                console.log(`[Webhook] AI reply skipped for lead ${lead.id}: ${aiBlocked}`);
                if (aiBlocked === 'hourly AI limit reached') {
                  await aiAutomation.handover(io, { leadId: lead.id, reason: 'AI hourly limit reached: please reply yourself', mode: 'notify' });
                }
              }
              if (aiWanted && !aiBlocked) {
                // Workspaces with the AI Brain turned on use its own workflow.
                const aiWebhookUrl = process.env.N8N_BRAIN_WEBHOOK_URL && await brainEngine.brainActive()
                  ? process.env.N8N_BRAIN_WEBHOOK_URL
                  : process.env.N8N_WEBHOOK_URL;
                if (aiReplyQueue.has(lead.id)) {
                  clearTimeout(aiReplyQueue.get(lead.id));
                }

                io.emit('ai_typing', { lead_id: String(lead.id), typing: true, status: 'waiting' });
                aiLatency.received(lead.id);

                const timer = setTimeout(() => {
                  aiReplyQueue.delete(lead.id);
                  io.emit('ai_typing', { lead_id: String(lead.id), typing: true, status: 'composing' });
                  aiLatency.triggered(lead.id);

                  // No WhatsApp credential leaves the server: n8n returns its
                  // reply to /api/internal/send-reply, which sends it.
                  postToN8n(aiWebhookUrl, {
                    lead_id: lead.id,
                    tenant_id: client.tenant_id,
                    message_id: inbound.id,
                    phone,
                    message: text,
                    brand: client.name || null,
                  }).catch(e => console.error('[n8n forward error]', e.message));
                }, aiAutomation.replyDelayMs(aiTenant));

                if (typeof timer.unref === 'function') timer.unref();
                aiReplyQueue.set(lead.id, timer);
              }
            }
          }
        });
      }
    }
    return res.sendStatus(200);
  } catch (err) {
    console.error('WA webhook error:', err);
    return res.sendStatus(200);
  }
});
};
