// Pure rules of the Developer pages (API keys, delivery log, usage & plan).
// The server decides everything again; these only shape the screens.

// Same limits as server/services/apiKeys.js.
export const NAME_MAX = 60;
export const MIN_RATE_LIMIT = 1;
export const MAX_RATE_LIMIT = 600;
export const DEFAULT_RATE_LIMIT = 60;
export const MAX_ACTIVE_KEYS = 10;
export const LOG_PAGE_SIZE = 50;

// The API plans smallest first, as on the server (billing/apiPlans.js). The
// prices themselves always come from the server.
const API_PLAN_ORDER = ['starter', 'growth', 'scale'];
/** A plan below the current one; it can only be bought when that one ends. */
export const isSmallerPlan = (code, currentCode) => API_PLAN_ORDER.indexOf(code) < API_PLAN_ORDER.indexOf(currentCode);
export const PLAN_LIMIT_NOTE = 'When the plan\'s messages are used up, sending stops until next month or an upgrade. Meta bills its own charges to you directly.';

/** The Developer menu: the workspace has the Messaging API on and the person may manage keys (GET /api/tenant). */
export const canSeeDeveloper = (tenantData) => Boolean(tenantData?.tenant?.messaging_api_enabled && tenantData?.permissions?.manage_api_keys);

export const when = (value) => (value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export const activeKeys = (keys) => (keys || []).filter((k) => !k.revoked_at);
export const atKeyLimit = (keys) => activeKeys(keys).length >= MAX_ACTIVE_KEYS;

/** Checks the create-key form; returns { ok, name, rate } or { ok: false, reason }. */
export function validKeyForm(name, rate) {
  const clean = String(name ?? '').trim();
  if (!clean) return { ok: false, reason: 'Give the key a name, for example the system that will use it.' };
  if (clean.length > NAME_MAX) return { ok: false, reason: `Key names can be at most ${NAME_MAX} characters.` };
  const text = String(rate ?? '').trim();
  const n = text === '' ? DEFAULT_RATE_LIMIT : Number(text);
  if (!Number.isInteger(n) || n < MIN_RATE_LIMIT || n > MAX_RATE_LIMIT) {
    return { ok: false, reason: `The rate limit must be a whole number from ${MIN_RATE_LIMIT} to ${MAX_RATE_LIMIT} requests a minute.` };
  }
  return { ok: true, name: clean, rate: n };
}

/** Revoke is allowed only once the exact key name is typed. */
export const revokeConfirmed = (key, typed) => Boolean(key) && String(typed ?? '').trim() === String(key.name).trim();

/** Query string for GET /api/api-keys/messages from the filter form. */
export function logQuery(filters = {}, page = 1) {
  const params = new URLSearchParams({ page: String(page), limit: String(LOG_PAGE_SIZE) });
  const phone = String(filters.phone ?? '').replace(/\D/g, '');
  if (phone) params.set('phone', phone);
  for (const field of ['type', 'status', 'api_key_id']) {
    if (filters[field] && filters[field] !== 'all') params.set(field, String(filters[field]));
  }
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  return `?${params.toString()}`;
}

export const pageCount = (total) => Math.max(1, Math.ceil((Number(total) || 0) / LOG_PAGE_SIZE));

export const TYPE_LABELS = { otp: 'OTP', notification: 'Notification' };
export const STATUS_LABELS = { sent: 'Sent', failed: 'Failed', refused: 'Refused' };
export const STATUS_BADGE = { sent: 'success', failed: 'danger', refused: 'warning' };

const csvCell = (value) => {
  const text = value === null || value === undefined ? '' : String(value);
  // Quote everything; a leading = + - @ is neutralised so a spreadsheet does not run it.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** CSV of delivery log rows (masked numbers only; the log never holds codes). */
export function logCsv(rows) {
  const head = ['Time', 'Number', 'Type', 'Template', 'Status', 'Reason', 'Detail', 'API key'];
  const lines = (rows || []).map((r) => [
    r.time ? new Date(r.time).toISOString() : '', r.phone, TYPE_LABELS[r.type] || r.type, r.template,
    STATUS_LABELS[r.status] || r.status, r.reason_text || r.reason || '', r.detail || '', r.api_key || '',
  ].map(csvCell).join(','));
  return [head.map(csvCell).join(','), ...lines].join('\r\n');
}

/** Usage bar of the API plan: amber from 80 percent, red from 100. Null without a plan. */
export function usageBar(summary) {
  const limit = summary?.plan?.messages_month;
  if (!limit) return null;
  const used = Number(summary?.used?.total) || 0;
  const percent = Math.round((used / limit) * 100);
  const tone = percent >= 100 ? 'error' : percent >= 80 ? 'warn' : 'ok';
  return { percent: Math.min(percent, 100), tone, label: `${used.toLocaleString('en-IN')} of ${limit.toLocaleString('en-IN')} messages used` };
}

/** "2026-12" as "December 2026". */
export function monthLabel(month) {
  if (!/^\d{4}-\d{2}$/.test(String(month || ''))) return '';
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// Usage alerts (GET/PUT /api/api-keys/alerts): same defaults as
// server/services/messagingApiAlerts.js.
export const ALERT_DEFAULTS = Object.freeze({ threshold_80: true, threshold_100: true, email: true, whatsapp: true });
export const ALERT_OPTIONS = [
  { key: 'threshold_80', group: 'when', label: 'At 80% of the monthly messages' },
  { key: 'threshold_100', group: 'when', label: 'At 100% of the monthly messages' },
  { key: 'email', group: 'how', label: 'Email to the workspace owner' },
  { key: 'whatsapp', group: 'how', label: 'WhatsApp to the alert number' },
];

/** The four switches as true/false, missing ones at their default. */
export const cleanAlerts = (value) => Object.fromEntries(Object.keys(ALERT_DEFAULTS).map((k) => [k, typeof value?.[k] === 'boolean' ? value[k] : ALERT_DEFAULTS[k]]));

export const alertsChanged = (saved, draft) => Object.keys(ALERT_DEFAULTS).some((k) => cleanAlerts(saved)[k] !== cleanAlerts(draft)[k]);

/** The dashboard card: plan left, free OTPs left, and the bar tone. Null when there is nothing to show. */
export function dashboardUsage(summary) {
  if (!summary) return null;
  const bar = usageBar(summary);
  return {
    sent: Number(summary.used?.total) || 0,
    planName: summary.plan?.name || null,
    planLeft: summary.plan ? Number(summary.messages_left) || 0 : null,
    bar,
    freeOtpsLeft: summary.included_otps ? Number(summary.included_otps_left) || 0 : null,
  };
}
