// Shared by the Campaigns page, its form and its dialogs (no React).

export const TIMEZONE = 'Asia/Kolkata';

export const SOURCE_LABELS = {
  name: 'Contact name',
  phone: 'Contact phone',
  list: 'From my uploaded list',
  custom: 'Same text for everyone',
};

export const STATUS_META = {
  scheduled: { label: 'Scheduled', variant: 'info' },
  starting: { label: 'Starting', variant: 'info' },
  running: { label: 'Sending', variant: 'warning' },
  completed: { label: 'Completed', variant: 'success' },
  failed: { label: 'Failed', variant: 'danger' },
  cancelled: { label: 'Stopped', variant: 'muted' },
};
export const statusOf = (c) => (c.status === 'scheduled' && !c.scheduled_at ? 'starting' : c.status);
export const isActive = (c) => ['starting', 'running'].includes(statusOf(c));

export const errorText = (err, fallback) => err.response?.data?.error || fallback;
export const formatNumber = (n) => Number(n || 0).toLocaleString('en-IN');
export const isMarketing = (t) => String(t?.category || '').toUpperCase() === 'MARKETING';
export const templateKey = (t) => `${t.name}|${t.language}`;

export const formatTime = (value) => (value
  ? `${new Date(value).toLocaleString('en-IN', { timeZone: TIMEZONE, day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })} IST`
  : '—');

/** An instant as a datetime-local value in India time (default: now). */
export function toLocalInput(value = Date.now()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function audienceText({ kind, label, filename } = {}) {
  if (kind === 'list') return filename ? `List: ${filename}` : 'Uploaded list';
  if (kind === 'label') return `Label: ${label}`;
  return 'All chat contacts';
}

/** The values a template needs: [{ section, key, label, sample, column }]. */
export function slotsOf(template) {
  if (!template) return [];
  const { header, body, buttons } = template.fields;
  const number = (name, i) => (/^\d+$/.test(name) ? name : i + 1);
  return [
    ...(header?.format === 'TEXT' ? [{ section: 'header', key: header.name, label: `Header {{${header.name}}}`, sample: header.sample, column: `Header {{${number(header.name, 0)}}}` }] : []),
    ...body.map((v, i) => ({ section: 'body', key: v.name, label: `{{${v.name}}}`, sample: v.sample, column: `Body {{${number(v.name, i)}}}` })),
    ...buttons.map((b) => ({ section: 'buttons', key: String(b.index), label: b.type === 'URL' ? `Link: ${b.text}` : b.text, sample: b.sample, column: null })),
  ];
}

export const valueOf = (values, slot) => (slot.section === 'header' ? values.header : values[slot.section]?.[slot.key]) || { source: 'custom', value: '' };

export function withValue(values, slot, next) {
  if (slot.section === 'header') return { ...values, header: next };
  return { ...values, [slot.section]: { ...values[slot.section], [slot.key]: next } };
}

/** First message value is the contact's name; staff fill in the rest. */
export function defaultValues(template) {
  const slots = slotsOf(template);
  const firstBody = slots.find((s) => s.section === 'body');
  return slots.reduce(
    (values, slot) => withValue(values, slot, { source: slot === firstBody ? 'name' : 'custom', value: '' }),
    { header: null, body: {}, buttons: {} },
  );
}

/** The template in TemplatePreview's shape, with the chosen values filled in. */
export function previewShape(template, values, mediaName) {
  const fill = (text, section) => String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (match, key) => {
    const { source, value } = valueOf(values, { section, key });
    if (source === 'custom') return value?.trim() || match;
    return `[${SOURCE_LABELS[source]}]`;
  });
  return {
    header_format: template.fields.header?.format || (template.header_text ? 'TEXT' : 'NONE'),
    header_text: fill(template.header_text, 'header'),
    media_name: mediaName,
    body: fill(template.body, 'body'),
    footer: template.footer,
    buttons: template.fields.buttons,
  };
}
