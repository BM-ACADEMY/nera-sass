/**
 * Tells the customer about their support ticket, after the change is saved:
 *
 *   event         email   WhatsApp template
 *   created       yes     SUPPORT_WA_TPL_RAISED
 *   in_progress   yes     -        (only the first time)
 *   reply         yes     -        (never for internal notes)
 *   resolved      yes     SUPPORT_WA_TPL_RESOLVED  (once per resolve)
 *
 * Every attempt is kept on the ticket (notifications[]) and claimed there with
 * one conditional update before sending, so an event goes out at most once per
 * channel. Never throws: a failure is logged and recorded, nothing else.
 *
 * A website ticket (routes/publicSupport.js) is different: every event goes by
 * email to the address on the form, and nothing by WhatsApp.
 *
 * WhatsApp goes out from the platform number (admin panel "WhatsApp Chat",
 * platformInbox.js) and shows up in that chat.
 *
 *   SUPPORT_WA_TENANT_ID      optional: send from this workspace's number instead
 *   SUPPORT_WA_TPL_RAISED     default support_ticket_raised
 *   SUPPORT_WA_TPL_RESOLVED   default support_ticket_resolved
 *   SUPPORT_WA_TPL_LANG       default en
 *
 * Both templates: body {{1}} first name, {{2}} ticket number; URL button 0
 * ending in {{1}}, the ticket number (<client panel>/support/tickets/{{1}}).
 */
const { Tickets, Users, Tenants, Clients } = require('../models');
const { runAsSystem, runAsTenant } = require('./tenantContext');
const { normalisePhone } = require('./messagingApiRules');
const { postTemplate } = require('./messagingApiSend');
const { param } = require('./alertWhatsapp');
const { brandSenderForClientId } = require('./tenantSender');
const { notifyStaff } = require('./realtime');
const platformInbox = require('./platformInbox');
const sendPolicy = require('./sendPolicy');
const notify = require('./notify');
const { readFile } = require('./supportFiles');

const env = (name, fallback = '') => String(process.env[name] || '').trim() || fallback;
const TEMPLATES = {
  created: () => env('SUPPORT_WA_TPL_RAISED', 'support_ticket_raised'),
  resolved: () => env('SUPPORT_WA_TPL_RESOLVED', 'support_ticket_resolved'),
};

const sent = (messageId) => ({ status: 'sent', messageId: messageId || null });
const skipped = (error) => ({ status: 'skipped', error });

/** Digits with country code, as Meta wants them, or null. A bare Indian mobile number gets 91. */
function toE164(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^0[6-9]\d{9}$/.test(digits)) digits = digits.slice(1);
  if (/^[6-9]\d{9}$/.test(digits)) digits = `91${digits}`;
  return normalisePhone(digits);
}

/**
 * Where WhatsApp updates go: the person's own number, else the owner's, else
 * the workspace's connected WhatsApp number (read in its WhatsApp Chat).
 */
async function phoneFor(people, tenantId) {
  const person = people.find((p) => toE164(p.phone));
  if (person) return { to: toE164(person.phone), name: person.name };
  const brands = await Clients.find({ tenant_id: tenantId, phone_number_id: { $nin: [null, ''] }, whatsapp_status: 'verified' }, { _id: 0, phone_number_id: 1, whatsapp_number: 1 }).sort({ id: 1 }).lean();
  // Never the number that sends.
  const brand = brands.find((b) => toE164(b.whatsapp_number) && String(b.phone_number_id) !== platformInbox.platformPhoneId());
  return brand ? { to: toE164(brand.whatsapp_number), name: people[0]?.name } : null;
}

// Whoever raised the ticket first, then the workspace owner. Only active logins.
async function peopleFor(ticket, tenant) {
  const ids = [ticket.created_by, tenant?.owner_user_id].filter((id) => id != null);
  const users = await Users.find(
    { id: { $in: ids }, tenant_id: ticket.tenant_id, is_active: { $ne: false } },
    { _id: 0, id: 1, name: 1, email: 1, phone: 1 },
  ).lean();
  return [...new Set(ids)].map((id) => users.find((u) => u.id === id)).filter(Boolean);
}

async function sendEmail(ticket, event, people, extra) {
  const user = people.find((p) => p.email);
  if (!user) throw new Error('no email address for this ticket');
  const result = await notify.supportTicketEmail({ to: user.email, name: user.name, kind: event, ticketNo: ticket.ticket_no, ...extra });
  return result.delivered ? sent(result.messageId) : skipped('Email is switched off on the server');
}

async function sendWebsiteEmail(ticket, event, { body, files = [] }) {
  const result = await notify.websiteTicketEmail({
    to: ticket.contact.email,
    name: ticket.contact.name,
    kind: event,
    ticketNo: ticket.ticket_no,
    topic: ticket.subject.split(': ')[0],
    body: event === 'created' ? ticket.description : body,
    attachments: await Promise.all(files.map(async (file) => ({ filename: file.name, contentType: file.mime, content: await readFile(file) }))),
  });
  return result.delivered ? sent(result.messageId) : skipped('Email is switched off on the server');
}

async function sendWhatsapp(ticket, event, people, tenant) {
  const senderTenantId = Number(env('SUPPORT_WA_TENANT_ID'));
  if (!senderTenantId && !(platformInbox.platformPhoneId() && platformInbox.platformToken())) {
    return skipped('WhatsApp is not set up (no platform number)');
  }
  if (tenant?.support_whatsapp === false) return skipped('The customer switched off support updates on WhatsApp');
  const person = await phoneFor(people, ticket.tenant_id);
  if (!person) return skipped('No phone number');
  const { to } = person;
  const firstName = param(String(person.name || '').trim().split(/\s+/)[0] || 'there', 60);
  const language = env('SUPPORT_WA_TPL_LANG', 'en');

  if (!senderTenantId) {
    const { message } = await platformInbox.startConversation({
      phone: to, name: person.name, templateName: TEMPLATES[event](), language,
      values: { body: { 1: firstName, 2: ticket.ticket_no }, buttons: { 0: ticket.ticket_no } },
    });
    return sent(message.wa_message_id);
  }

  return runAsTenant(senderTenantId, async () => {
    const brand = await Clients.findOne({ phone_number_id: { $nin: [null, ''] }, whatsapp_status: 'verified' }, { _id: 0, id: 1 }).sort({ id: 1 }).lean();
    const sender = await brandSenderForClientId(brand?.id);
    if (!sender) throw new Error('the support workspace has no verified WhatsApp number');
    const policy = await sendPolicy.checkSend({ lead: { phone: to }, kind: 'utility', messageType: 'template', phoneNumberId: sender.phoneNumberId });
    if (!policy.ok) return skipped(policy.message);
    const text = (value) => ({ type: 'text', text: value });
    return sent(await postTemplate(sender, to, { name: TEMPLATES[event](), language }, [
      { type: 'body', parameters: [text(firstName), text(ticket.ticket_no)] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [text(ticket.ticket_no)] },
    ]));
  });
}

// `key` names one occurrence of the event, e.g. one resolve.
async function once(ticket, { channel, event, key }, send) {
  const label = channel === 'email' ? 'email' : 'WhatsApp';
  try {
    const claimed = await Tickets.updateOne(
      { id: ticket.id, notifications: { $not: { $elemMatch: { channel, key } } } },
      { $push: { notifications: { channel, event, key, status: 'sending', messageId: null, error: null, at: new Date(), sentAt: null } } },
    );
    if (!claimed.modifiedCount) return;
    let result;
    try {
      result = await send();
    } catch (error) {
      const code = error.extra?.meta_code;
      result = { status: 'failed', error: `${error.message}${code ? ` (WhatsApp error ${code})` : ''}`.slice(0, 300) };
      console.error(`[support] ${event} ${label} for ${ticket.ticket_no} failed:`, result.error);
    }
    await Tickets.updateOne({ id: ticket.id, notifications: { $elemMatch: { channel, key } } }, {
      $set: {
        'notifications.$.status': result.status,
        'notifications.$.messageId': result.messageId || null,
        'notifications.$.error': result.error || null,
        'notifications.$.sentAt': result.status === 'sent' ? new Date() : null,
      },
    });
  } catch (error) {
    console.error(`[support] ${event} ${label} for ${ticket.ticket_no} not recorded:`, error.message);
  }
}

/**
 * Sends what the event calls for. Not awaited by the request.
 * `key` defaults to the event itself: once per ticket.
 */
function ticketEvent(ticket, event, { key = event, ...extra } = {}) {
  return runAsSystem(async () => {
    if (ticket.channel === 'website') {
      await once(ticket, { channel: 'email', event, key }, () => sendWebsiteEmail(ticket, event, extra));
      notifyStaff('support:changed', { ticket_id: ticket.id });
      return;
    }
    const { files = [], ...rest } = extra;
    const tenant = await Tenants.findOne({ id: ticket.tenant_id }, { _id: 0, owner_user_id: 1, support_whatsapp: 1 }).lean();
    const people = await peopleFor(ticket, tenant);
    await Promise.all([
      once(ticket, { channel: 'email', event, key }, () => sendEmail(ticket, event, people, { ...rest, fileCount: files.length })),
      TEMPLATES[event] && once(ticket, { channel: 'whatsapp', event, key }, () => sendWhatsapp(ticket, event, people, tenant)),
    ]);
    notifyStaff('support:changed', { ticket_id: ticket.id }); // the timeline in the admin panel
  }, 'support-notify').catch((error) => console.error(`[support] ${event} notifications for ${ticket.ticket_no} failed:`, error.message));
}

module.exports = { ticketEvent, toE164, peopleFor, phoneFor };
