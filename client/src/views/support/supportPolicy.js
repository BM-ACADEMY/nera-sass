// Names, colours and checks of the Support pages. The server checks again.
export const TYPE_LABELS = { billing: 'Billing', technical: 'Technical', whatsapp: 'WhatsApp', account: 'Account', other: 'Other' };
export const STATUS_LABELS = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };
export const STATUS_BADGE = { open: 'success', in_progress: 'info', resolved: 'purple', closed: 'muted' };

export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const FILE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'];

/** Why these files cannot be attached, or '' when they can. */
export function filesProblem(files) {
  if (files.length > MAX_FILES) return `You can attach at most ${MAX_FILES} files.`;
  const wrong = files.find((f) => !FILE_TYPES.includes(f.type));
  if (wrong) return `${wrong.name}: only images (JPG, PNG, GIF, WebP) and PDF files can be attached.`;
  const big = files.find((f) => f.size > MAX_FILE_BYTES);
  return big ? `${big.name} is larger than 5 MB.` : '';
}

export const fileSize = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** FormData for the support API: text fields and the attached files. */
export function ticketForm(fields, files = []) {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  files.forEach((file) => form.append('attachments', file));
  return form;
}

/** The chat and, after the handoff, its ticket's messages as one list of { key, mine, author, body, rateable, rating }. */
export function chatRows(session) {
  if (!session) return [];
  const handedOff = Boolean(session.ticket);
  const talk = session.messages.map((m) => ({
    key: `chat-${m.id}`, id: m.id, mine: m.from === 'user', author: m.from === 'user' ? 'You' : 'Assistant', body: m.body, rating: m.rating,
    rateable: m.from === 'bot' && m.kind === 'answer' && !handedOff && !session.intake,
  }));
  const replies = session.replies.map((m) => ({ key: `ticket-${m.id}`, mine: m.from === 'customer', author: m.from === 'customer' ? 'You' : m.author_name, body: m.body, files: m.attachments.length }));
  return [...talk, ...(handedOff ? [{ key: 'ticket', ticket: session.ticket }] : []), ...replies];
}

/** The two ways to get help, for the Support page. */
export const supportChannels = (chatOn) => [
  { id: 'mail', title: 'Ticket and email', text: 'Raise a ticket here. Replies also reach your email.', ready: true },
  { id: 'chatbot', title: 'Chatbot', text: 'Get instant answers in your panel.', ready: Boolean(chatOn) },
];
