// Shared by the Campaigns page and its dialogs (no React). Texts and colours
// are the customer panel's (client/src/views/campaigns/helpers.js).

export const TIMEZONE = 'Asia/Kolkata';

export const C = {
  surface: '#ffffff', card: '#ffffff', border: '#e2e8f0', accent: '#086561', accentDim: '#f0fdfa', blue: '#2563eb',
  green: '#16a34a', purple: '#7c3aed', text: '#1e293b', muted: '#64748b', dim: '#94a3b8',
};

// Main buttons, active tabs and links: the panel's theme (src/theme), teal without one.
export const BRAND = { fill: `var(--brand-600, ${C.accent})`, onFill: 'var(--primary-foreground)', text: `var(--brand-text, ${C.accent})` };

export const SOURCE_LABELS = {
  name: "Contact's name",
  phone: "Contact's phone number",
  campaign_name: "This campaign's name",
  brand_name: 'Your business name',
  list: 'Column from my file',
  custom: 'Type my own text',
};

// What each choice puts in the message, shown next to the dropdown.
export const SOURCE_HINTS = {
  name: 'e.g. Priya. Each person sees their own name.',
  phone: 'e.g. 919876543210',
  campaign_name: 'The name you gave this campaign',
  brand_name: 'The name of the WhatsApp number above',
};

// The dropdown, in groups; the uploaded file's columns are added by the page.
export const SOURCE_GROUPS = [
  ['Most used', ['name', 'custom']],
  ['About the contact', ['phone']],
  ['About this message', ['brand_name', 'campaign_name']],
];

export const isMarketing = (template) => String(template?.category || '').toUpperCase() === 'MARKETING';

/** An instant as a datetime-local value in India time (default: now). */
export function toLocalInput(value = Date.now()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function formatTime(value, { withZone = false } = {}) {
  if (!value) return '—';
  const text = new Date(value).toLocaleString('en-IN', { timeZone: TIMEZONE, day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
  return withZone ? `${text} (IST)` : text;
}

/** A datetime-local value ("2026-11-21T10:00") as "21 Nov 2026, 10:00 am", as typed. */
export function formatLocalInput(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return '—';
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5]));
  return date.toLocaleString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
}

export const formatNumber = (n) => Number(n || 0).toLocaleString('en-IN');

export const TIER_TEXT = {
  TIER_50: '50 people a day', TIER_250: '250 people a day', TIER_1K: '1,000 people a day', TIER_10K: '10,000 people a day',
  TIER_100K: '1,00,000 people a day', TIER_UNLIMITED: 'no daily limit',
};

// Words that only make sense to developers; such messages are never shown.
const TECHNICAL = /(axios|status code|ECONN|ETIMEDOUT|TypeError|ReferenceError|SyntaxError|Failed to fetch|NetworkError|invalid data from server|Unexpected token|undefined|null|stack|\bat [\w.]+ \(|graph\.facebook|OAuthException|\(#\d+\)|mongo|E11000|Cannot read|JSON)/i;

/** A message safe to show: the server's plain message, or the fallback. */
export function friendlyError(err, fallback = 'Something went wrong. Please try again.') {
  const message = String(err?.message || '').trim();
  if (!err?.status || err.status >= 500 || !message || message.length > 300 || TECHNICAL.test(message)) {
    if (!err?.status && /fetch|network/i.test(message)) return 'Could not reach the server. Check your internet connection and try again.';
    return fallback;
  }
  return message;
}

// Meta's error codes in plain words: [reason, what to do].
const TEMPLATE_PROBLEM = ['There is a problem with the template', 'Check the template values and header, then retry.'];
const TOO_FAST = ['WhatsApp asked us to slow down', 'Wait a few minutes, then retry.'];
const META_FAILURES = {
  131049: ['This person already got enough offers from businesses (WhatsApp limit)', 'Try again after 24 hours.'],
  131026: ['This number is not on WhatsApp or cannot receive the message', 'Check the number, or contact them another way.'],
  131047: ['It has been more than 24 hours since this person messaged you', 'Send an approved template instead.'],
  131050: ['This person stopped marketing messages from you', 'Do not send them offers. They can turn them on again in WhatsApp.'],
  130472: ['WhatsApp held this message back as part of its own experiment', 'Nothing is wrong on your side. Contact them another way.'],
  131056: ['Too many messages to this number in a short time', 'Wait a few minutes, then retry.'],
  132000: TEMPLATE_PROBLEM,
  132001: ['The template was not found in this language', 'Sync templates from Meta and check it is still approved.'],
  132012: TEMPLATE_PROBLEM,
  130429: TOO_FAST,
  80007: TOO_FAST,
  4: TOO_FAST,
  131048: ['WhatsApp limited your number because people marked messages as spam', 'Wait a day and send only to people who agreed.'],
  131042: ['There is a payment problem on your WhatsApp account', 'Check the payment method in Meta Business settings, then retry.'],
};

/** Why a message failed and what to do: { reason, action }. Takes a report row or a test result. */
export function failureAdvice({ error_code: code, error_message: text, uncertain } = {}) {
  const message = String(text || '');
  const advice = ([reason, action]) => ({ reason, action });
  if (uncertain) return advice(['WhatsApp did not confirm this message, so it may have been sent', 'Check the chat. It is not sent again, to avoid a duplicate.']);
  if (META_FAILURES[code]) return advice(META_FAILURES[code]);
  if (code >= 132000 && code < 133000) return advice(TEMPLATE_PROBLEM);
  if (/has not agreed/i.test(message)) return advice([message, 'Choose a contact who agreed to offers.']);
  if (/asked not to receive/i.test(message)) return advice([message, 'Do not send them offers.']);
  if (/daily limit/i.test(message)) return advice(['Your daily sending limit is reached', 'Try again tomorrow.']);
  if (/rates this number low/i.test(message)) return advice(['Marketing is paused on your number', 'It starts again when Meta rates your number healthy.']);
  return advice(['WhatsApp could not deliver this message', 'Wait a few minutes and retry. If it fails again, check the number in WhatsApp Numbers.']);
}

export const STATUS_META = {
  scheduled: { label: 'Scheduled', tone: 'blue' },
  starting: { label: 'Starting', tone: 'blue' },
  running: { label: 'Sending', tone: 'amber' },
  completed: { label: 'Completed', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
};

export const statusOf = (campaign) => (campaign.status === 'scheduled' && !campaign.scheduled_at ? 'starting' : campaign.status);
export const isActive = (c) => ['starting', 'running'].includes(statusOf(c));

export function audienceText({ kind, label, filename } = {}) {
  if (kind === 'pick') return 'Selected contacts';
  if (kind === 'list') return filename ? `Uploaded list: ${filename}` : 'Uploaded list';
  if (kind === 'label') return `Label: ${label}`;
  return 'All contacts';
}

// ── templates and their values ──────────────────────────────

export const templateKey = (t) => `${t.name}|${t.language}`;
export const headerFormatOf = (t) => t?.fields.header?.format || (t?.header_text ? 'TEXT' : '');

/** The values a template needs: [{ section, key, title, sample, column }]. */
export function slotsOf(template) {
  if (!template) return [];
  const { header, body, buttons } = template.fields;
  const number = (name, i) => (/^\d+$/.test(name) ? name : i + 1);
  return [
    ...(header?.format === 'TEXT' ? [{ section: 'header', key: header.name, title: `{{${header.name}}}`, sample: header.sample, column: `Header {{${number(header.name, 0)}}}` }] : []),
    ...body.map((v, i) => ({ section: 'body', key: v.name, title: `{{${v.name}}}`, sample: v.sample, column: `Body {{${number(v.name, i)}}}` })),
    ...buttons.map((b) => ({ section: 'buttons', key: String(b.index), title: b.type === 'URL' ? `Link: ${b.text}` : b.text, sample: b.sample, column: null })),
  ];
}

export const valueOf = (values, slot) => (slot.section === 'header' ? values.header : values[slot.section]?.[slot.key]) || { source: 'custom', value: '' };

export function withValue(values, slot, next) {
  if (slot.section === 'header') return { ...values, header: next };
  return { ...values, [slot.section]: { ...values[slot.section], [slot.key]: next } };
}

export const NO_VALUES = { header: null, body: {}, buttons: {} };

/** First message value is the contact's name; staff fill in the rest. */
export function defaultValues(template) {
  const slots = slotsOf(template);
  const firstBody = slots.find((s) => s.section === 'body');
  return slots.reduce((values, slot) => withValue(values, slot, { source: slot === firstBody ? 'name' : 'custom', value: '' }), NO_VALUES);
}

/** Template text with each variable shown as its value or a readable placeholder. */
export const renderPreview = (text, section, values, context = {}) => String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (match, key) => {
  const { source, value, column } = valueOf(values, { section, key });
  if (source === 'custom') return value?.trim() || `[${match}]`;
  if (source === 'campaign_name' && context.campaignName) return context.campaignName;
  if (source === 'brand_name' && context.brandName) return context.brandName;
  if (source === 'list' && column) return `[${column}]`;
  return `[${SOURCE_LABELS[source] || match}]`;
});
