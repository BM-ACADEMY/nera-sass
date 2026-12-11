/**
 * WhatsApp delivery receipts for Messaging API sends.
 *
 * Meta can accept a message (the send call succeeds, the log says "sent") and
 * report later that it could not be delivered, for example because the number
 * is not on WhatsApp. That receipt arrives on the webhook. Without this the
 * delivery log would keep saying "sent" for a message that never arrived.
 *
 * Call inside the tenant context the webhook already runs in: the log is
 * tenant-scoped, so a receipt can only change its own workspace's rows.
 */
const { MessagingApiMessages } = require('../models');

/** Short, safe note: Meta's error number and its short title, never message text. */
function failureDetail(errors) {
  const first = Array.isArray(errors) ? errors[0] : null;
  if (!first) return null;
  const code = first.code != null ? String(first.code).slice(0, 12) : null;
  const title = typeof first.title === 'string' ? first.title.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  if (code && title) return `WhatsApp error ${code}: ${title}`;
  if (code) return `WhatsApp error ${code}`;
  return title || null;
}

/** A "failed" receipt turns the matching "sent" log row into a failed one with the reason. Returns how many rows changed. */
async function recordDeliveryFailure({ wamid, status, errors }) {
  if (status !== 'failed' || !wamid) return 0;
  const result = await MessagingApiMessages.updateMany(
    { wa_msg_id: String(wamid), status: 'sent' },
    { $set: { status: 'failed', reason: 'DELIVERY_FAILED', detail: failureDetail(errors) } },
  );
  return result.modifiedCount ?? result.nModified ?? 0;
}

module.exports = { recordDeliveryFailure, failureDetail };
