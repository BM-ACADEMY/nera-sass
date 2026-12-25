// Pure helpers for the Campaigns page (no React).

export const DEFAULT_TZ = 'Asia/Kolkata';

export const getTemplateVariables = (value) => [...new Set(
  [...String(value || '').matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((match) => Number(match[1]))
)].sort((a, b) => a - b);

export const getCampaignTemplateError = (template) => {
  if (!template) return '';
  const bodyVariables = getTemplateVariables(template.body);
  const headerVariables = getTemplateVariables(template.header);
  if (bodyVariables.some((value, index) => value !== index + 1)) return 'This template\'s variables are not numbered {{1}}, {{2}}… in order, so it cannot be used for campaigns.';
  if (headerVariables.some((value, index) => value !== index + 1)) return 'This template\'s header variables are not numbered {{1}}, {{2}}… in order, so it cannot be used for campaigns.';
  return '';
};

export const createDefaultParameterMappings = (template) => ({
  body: Object.fromEntries(getTemplateVariables(template?.body).map((number, index) => [
    String(number), {
      source: template?.parameter_definitions?.body?.[String(number)]?.default_source || (index === 0 ? 'recipient_name' : 'custom'),
      value: '', section: 'body', number,
    },
  ])),
  header: Object.fromEntries(getTemplateVariables(template?.header).map((number) => [
    String(number), { source: 'custom', value: '', section: 'header', number },
  ])),
});

export const SOURCE_LABELS = {
  recipient_name: "Customer's name",
  recipient_phone: "Customer's phone number",
  recipient_email: "Customer's email",
  lead_status: 'Lead stage (New, Warm…)',
  lead_source: 'Where the lead came from',
  lead_interest: 'What they are interested in',
  lead_score: 'Lead score',
  campaign_name: "This campaign's name",
  brand_name: 'Your business name',
  excel_parameter: 'Column from my file',
  custom: 'Type my own text',
};

// What each choice puts in the message, shown next to the dropdown.
export const SOURCE_HINTS = {
  recipient_name: 'e.g. Priya. Each person sees their own name.',
  recipient_phone: 'e.g. 919876543210',
  recipient_email: 'e.g. priya@gmail.com',
  lead_status: 'e.g. New',
  lead_source: 'e.g. Facebook',
  lead_interest: 'e.g. Gym membership',
  lead_score: 'e.g. 80',
  campaign_name: 'The name you gave this campaign',
  brand_name: 'The brand chosen above',
};

// The dropdown, in groups; the uploaded file's columns are added by the page.
export const SOURCE_GROUPS = [
  ['Most used', ['recipient_name', 'custom']],
  ['About the customer', ['recipient_phone', 'recipient_email']],
  ['Lead details', ['lead_status', 'lead_source', 'lead_interest', 'lead_score']],
  ['About this message', ['brand_name', 'campaign_name']],
];

/** Template text with each {{n}} shown as its value or a readable placeholder. */
export const renderPreview = (text, section, mappings = {}, context = {}) => String(text || '').replace(/\{\{\s*(\d+)\s*\}\}/g, (match, number) => {
  const mapping = mappings?.[section]?.[String(number)];
  if (!mapping) return `[${match}]`;
  if (mapping.source === 'custom') return mapping.value?.trim() || `[${match}]`;
  if (mapping.source === 'campaign_name' && context.campaignName) return context.campaignName;
  if (mapping.source === 'brand_name' && context.brandName) return context.brandName;
  if (mapping.source === 'excel_parameter') return mapping.column ? `[${mapping.column}]` : `[${section === 'header' ? 'Header' : 'Body'} {{${number}}} from list]`;
  return `[${SOURCE_LABELS[mapping.source] || match}]`;
});

export const isMarketing = (template) => String(template?.category || '').toUpperCase() === 'MARKETING';

/** The wall-clock "now" in a time zone, as a datetime-local value. */
export function nowInZone(tz = DEFAULT_TZ, plusMinutes = 0) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(Date.now() + plusMinutes * 60000)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** A UTC instant as a datetime-local value in the zone (for editing a schedule). */
export function toZoneInput(value, tz = DEFAULT_TZ) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function formatInZone(value, tz = DEFAULT_TZ, { withZone = false } = {}) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const text = date.toLocaleString('en-IN', { timeZone: tz, day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
  return withZone ? `${text} (${tz === 'Asia/Kolkata' ? 'IST' : tz})` : text;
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

/** A delivery log's reason in plain words. */
export function plainReason(text) {
  const reason = String(text || '');
  if (!reason) return '';
  if (/not opted in|consent/i.test(reason)) return 'Has not agreed to receive marketing messages';
  if (/opted out|asked us to stop|stop/i.test(reason)) return 'Asked not to receive messages';
  if (/duplicate/i.test(reason)) return 'Already in this campaign';
  if (/daily limit/i.test(reason)) return 'Daily sending limit reached; sends on the next day';
  if (/per minute|rate/i.test(reason)) return 'Sending slowly to protect your number';
  if (/paused/i.test(reason)) return 'Marketing is paused on your number';
  if (/131026|undeliverable|not a valid whatsapp|not on whatsapp/i.test(reason)) return 'This number cannot receive WhatsApp messages';
  if (/131047|24 hours|re-engagement/i.test(reason)) return 'The contact has not messaged you recently';
  if (/131049|ecosystem|healthy/i.test(reason)) return 'Meta held this message back to protect engagement';
  if (/132\d{3}|template/i.test(reason)) return 'There is a problem with the template';
  if (/deleted|erasure/i.test(reason)) return 'Contact was deleted on request';
  if (/phone|number/i.test(reason)) return 'Phone number is not valid';
  return TECHNICAL.test(reason) || reason.length > 120 ? 'Could not be delivered' : reason;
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
export function failureAdvice({ error_code: code, error_message: text } = {}) {
  const message = String(text || '');
  const advice = ([reason, action]) => ({ reason, action });
  const metaCode = Number(code ?? message.match(/Meta error (\d+)/)?.[1]);
  if (META_FAILURES[metaCode]) return advice(META_FAILURES[metaCode]);
  if (metaCode >= 132000 && metaCode < 133000) return advice(TEMPLATE_PROBLEM);
  if (/not connected|not verified/i.test(message)) return advice(['WhatsApp is not connected for this brand', 'Connect WhatsApp in Settings, then retry.']);
  if (/not opted in/i.test(message)) return advice([plainReason(message), 'Choose a contact who agreed to offers.']);
  if (/asked us to stop/i.test(message)) return advice([plainReason(message), 'Do not send them offers.']);
  if (/daily limit/i.test(message)) return advice(['Your daily sending limit is reached', 'Try again tomorrow.']);
  if (/per minute/i.test(message)) return advice(['Your number is sending other messages right now', 'Try again in a minute.']);
  if (/paused/i.test(message)) return advice([plainReason(message), 'It starts again when Meta rates your number healthy.']);
  return advice(['WhatsApp could not deliver this message', 'Wait a few minutes and retry. If it fails again, contact support.']);
}

export const STATUS_META = {
  scheduled: { label: 'Scheduled', tone: 'blue' },
  starting: { label: 'Starting', tone: 'blue' },
  running: { label: 'Sending', tone: 'amber' },
  paused: { label: 'Paused', tone: 'amber' },
  completed: { label: 'Completed', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
};

export const statusOf = (campaign) => (campaign.status === 'scheduled' && !campaign.scheduled_at ? 'starting' : campaign.status);
