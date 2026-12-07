/* eslint-env node */
/**
 * What the chat shows for a customer's WhatsApp message (text, media type, media id).
 * Meta sends several types the inbox used to print as "[unsupported]", "[reaction]" or "[contacts]".
 * Each one now gets a readable line. Pure function: no database, no network.
 */
const UNSUPPORTED_NOTE = 'WhatsApp does not pass this message type to business apps (for example a poll, a view-once photo or an event). Ask the customer to send it again as text, a photo or a voice note.';

function cleanLine(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function describeContacts(contacts) {
  const list = Array.isArray(contacts) ? contacts : [];
  const lines = list.map((c) => {
    const name = cleanLine(c?.name?.formatted_name || [c?.name?.first_name, c?.name?.last_name].filter(Boolean).join(' '));
    const phone = cleanLine(c?.phones?.[0]?.phone || c?.phones?.[0]?.wa_id);
    return [name, phone].filter(Boolean).join(' ');
  }).filter(Boolean);
  return lines.length ? `Contact shared: ${lines.join('; ')}` : 'Contact shared';
}

function describeLocation(loc) {
  const label = cleanLine([loc?.name, loc?.address].filter(Boolean).join(', '));
  const coords = loc?.latitude != null && loc?.longitude != null ? `https://maps.google.com/?q=${loc.latitude},${loc.longitude}` : '';
  return ['Location shared', label, coords].filter(Boolean).join(': ').replace(': https', ' https');
}

/** @returns {{ text: string, msgType: string, mediaId: string|null }} */
function describeInbound(msg) {
  const type = msg?.type || 'text';
  switch (type) {
    case 'text': return { text: msg.text?.body || '', msgType: 'text', mediaId: null };
    case 'image': return { text: msg.image?.caption || '[Image]', msgType: 'image', mediaId: msg.image?.id || null };
    case 'audio': return { text: '[Voice Message]', msgType: 'audio', mediaId: msg.audio?.id || null };
    case 'video': return { text: msg.video?.caption || '[Video]', msgType: 'video', mediaId: msg.video?.id || null };
    case 'document': return { text: msg.document?.filename || '[Document]', msgType: 'document', mediaId: msg.document?.id || null };
    // A sticker is a small image: the chat already shows images, so store it as one.
    case 'sticker': return { text: '[Sticker]', msgType: 'image', mediaId: msg.sticker?.id || null };
    case 'button': return { text: msg.button?.text || '[Button Reply]', msgType: 'button', mediaId: null };
    case 'interactive': return { text: msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || '[Interactive Reply]', msgType: 'interactive', mediaId: null };
    case 'reaction': return { text: msg.reaction?.emoji ? `Reacted ${msg.reaction.emoji} to a message` : 'Removed a reaction', msgType: 'reaction', mediaId: null };
    case 'location': return { text: describeLocation(msg.location), msgType: 'location', mediaId: null };
    case 'contacts': return { text: describeContacts(msg.contacts), msgType: 'contacts', mediaId: null };
    case 'order': return { text: 'The customer sent an order from your catalogue.', msgType: 'order', mediaId: null };
    case 'unsupported': return { text: UNSUPPORTED_NOTE, msgType: 'unsupported', mediaId: null };
    default: return { text: 'The customer sent a message this app cannot show yet.', msgType: String(type), mediaId: null };
  }
}

module.exports = { describeInbound, UNSUPPORTED_NOTE };
