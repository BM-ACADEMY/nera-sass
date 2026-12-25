// Pure rules of the Plans & prices page: what can be edited, the checks before
// saving and the text of a change. The server checks everything again.

const num = (n) => Number(n).toLocaleString('en-IN');
export const rupees = (inr) => `₹${Number(inr).toLocaleString('en-IN', { minimumFractionDigits: Number(inr) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

const price = (key, label, extra = {}) => ({ key, label, type: 'price', show: rupees, ...extra });
const sold = (v) => (Number(v) === 0 ? 'Not sold' : rupees(v));
const count = (key, label, min = 1) => ({ key, label, type: 'count', min, show: num });
const ACTIVE = { key: 'is_active', label: 'On sale', type: 'switch', show: (v) => (v ? 'Yes' : 'No') };

// The sections a plan can open, with the server's keys and labels
// (server/services/permissions.js). The dashboard is always open.
export const SECTIONS = [
  ['leads', 'Leads'], ['sales_tasks', 'Sales Task'], ['inbox', 'WhatsApp Chat'], ['templates', 'Templates'], ['campaigns', 'Campaigns'],
  ['ai_brain', 'AI Brain'], ['followups', 'Follow-ups'], ['plugins', 'Plugins & Calendar'], ['reports', 'Reports'],
];
const sectionNames = (keys) => SECTIONS.filter(([key]) => keys.includes(key)).map(([, label]) => label).join(', ') || 'None';

export const FIELDS = {
  full: [
    { key: 'name', label: 'Name', type: 'text', max: 60 },
    price('price_inr', 'Price a month', { gst: true }),
    { key: 'ai_replies_month', label: 'AI replies a month', type: 'count', min: 0, unlimited: true, show: (v) => (Number(v) === -1 ? 'No limit' : num(v)) },
    { key: 'ai_overage_price_paise', label: 'Extra AI reply', type: 'price', zero: true, paise: true, show: (v) => (Number(v) === 0 ? 'Free' : rupees(v / 100)), hint: 'From the wallet. 0 means free.' },
    count('seats_included', 'Seats'),
    count('numbers_included', 'WhatsApp numbers'),
    price('extra_seat_price_inr', 'Extra seat', { zero: true, gst: false, show: sold, hint: '0 means not sold.' }),
    price('extra_number_price_inr', 'Extra number', { zero: true, gst: false, show: sold, hint: '0 means not sold.' }),
    { key: 'sections', label: 'Sections', type: 'sections', wide: true, show: (v) => (Array.isArray(v) ? sectionNames(v) : 'Everything'), hint: 'What customers on this plan can open. The dashboard is always open.' },
    { key: 'description', label: 'Description', type: 'text', max: 500, wide: true, optional: true },
    { key: 'features', label: 'Features', type: 'lines', wide: true, show: (v) => (v || []).join(', ') || 'None', hint: 'One on each line.' },
    ACTIVE,
  ],
  api: [
    { key: 'name', label: 'Name', type: 'text', max: 60 },
    price('price_inr', 'Price for 30 days', { gst: true }),
    count('messages_month', 'Messages a month'),
    ACTIVE,
  ],
};

export const showValue = (kind, key, value) => {
  const field = FIELDS[kind].find((f) => f.key === key);
  if (field?.type !== 'sections' && (value === null || value === undefined || value === '')) return 'Empty';
  return field?.show ? field.show(value) : String(value);
};
export const labelOf = (kind, key) => FIELDS[kind].find((f) => f.key === key)?.label || key;

/** The form's text values for a plan. */
export const toForm = (kind, plan) => Object.fromEntries(FIELDS[kind].map(({ key, type, paise }) => {
  const value = plan[key];
  if (type === 'switch') return [key, value !== false];
  if (type === 'sections') return [key, Array.isArray(value) ? value : null]; // null: never chosen, opens everything
  if (type === 'lines') return [key, (value || []).join('\n')];
  if (paise) return [key, String(Number(value) / 100)];
  return [key, String(value ?? '')];
}));

function read(field, raw) {
  if (field.type === 'switch') return { value: raw };
  if (field.type === 'sections') return { value: raw && SECTIONS.map(([key]) => key).filter((key) => raw.includes(key)) };
  if (field.type === 'lines') {
    const value = raw.split('\n').map((line) => line.trim()).filter(Boolean);
    if (value.length > 30 || value.some((line) => line.length > 200)) return { error: 'At most 30 lines of 200 characters.' };
    return { value };
  }
  const text = String(raw).trim();
  if (field.type === 'text') return text || field.optional ? { value: text } : { error: 'This cannot be empty.' };
  if (field.type === 'count') {
    if (field.unlimited && text === '-1') return { value: -1 };
    return /^\d{1,9}$/.test(text) && Number(text) >= field.min ? { value: Number(text) } : { error: `A whole number of at least ${field.min}.` };
  }
  // The price of one extra AI reply may be under a rupee; every other price starts at ₹1.
  const value = Number(text);
  const enough = value >= (field.paise ? 0 : 1) || (field.zero && value === 0);
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(text) || !enough || value > 10000000) {
    return { error: field.paise ? 'An amount with at most 2 decimals.' : `At least ₹1 with at most 2 decimals${field.zero ? ', or 0' : ''}.` };
  }
  return { value: field.paise ? Math.round(value * 100) : value };
}

/** { changes, errors } of the form against the plan as loaded. */
export function diff(kind, plan, form) {
  const changes = {};
  const errors = {};
  for (const field of FIELDS[kind]) {
    const { value, error } = read(field, form[field.key]);
    if (error) errors[field.key] = error;
    else {
      const saved = field.type === 'sections' ? read(field, plan[field.key] ?? null).value : plan[field.key] ?? (field.type === 'lines' ? [] : '');
      if (JSON.stringify(value) !== JSON.stringify(saved)) changes[field.key] = value;
    }
  }
  return { changes, errors };
}

/** GST and total of a price as typed, or null while it is not a price. */
export function withGst(raw, rate) {
  const { value, error } = read({ type: 'price' }, raw);
  if (error) return null;
  const base = Math.round(value * 100);
  const gst = Math.round((base * rate) / 100);
  return { gst: gst / 100, total: (base + gst) / 100 };
}

const LIMITS = [
  ['ai_replies_month', /([\d,]+)\s+AI repl/i, 'AI replies'],
  ['seats_included', /([\d,]+)\s+(?:seat|user|team member)/i, 'seats'],
  ['numbers_included', /([\d,]+)\s+(?:WhatsApp )?numbers?\b/i, 'WhatsApp numbers'],
];

/** Lines of the features text whose number is not the plan's real limit. */
export function featureWarnings(plan) {
  const warnings = [];
  for (const line of plan.features || []) {
    for (const [key, pattern, name] of LIMITS) {
      const found = line.match(pattern);
      const real = Number(plan[key]);
      if (found && Number(found[1].replace(/,/g, '')) !== real) warnings.push(`"${line}" does not match the limit: ${real === -1 ? 'no limit on' : num(real)} ${name}.`);
      else if (key === 'ai_replies_month' && /unlimited AI repl/i.test(line) && real !== -1) warnings.push(`"${line}" does not match the limit: ${num(real)} ${name}.`);
    }
  }
  return warnings;
}

/** Says when a plan opens everything because nobody chose its sections, and when AI replies and AI Brain do not go together. */
export function sectionWarnings(plan) {
  if (!Array.isArray(plan.sections)) return ['No sections are chosen, so this plan opens everything.'];
  const replies = Number(plan.ai_replies_month) !== 0;
  if (replies && !plan.sections.includes('ai_brain')) return ['It has AI replies, but AI Brain is not included, so they cannot be used.'];
  if (!replies && plan.sections.includes('ai_brain')) return ['AI Brain is included, but the plan has 0 AI replies, so the AI never answers.'];
  return [];
}

/** Says when a bigger plan lacks a section of a smaller one. Plans come smallest first. */
export function sectionOrderWarnings(plans, changed = null) {
  const rows = plans.map((p) => (p.code === changed?.code ? { ...p, ...changed } : p));
  return rows.slice(1).flatMap((bigger, i) => {
    const missing = Array.isArray(bigger.sections) ? SECTIONS.map(([key]) => key).filter((key) => !bigger.sections.includes(key) && (!Array.isArray(rows[i].sections) || rows[i].sections.includes(key))) : [];
    return missing.length ? [`${bigger.name} does not open what the smaller ${rows[i].name} plan opens: ${sectionNames(missing)}.`] : [];
  });
}

/** Says when a smaller plan would cost more than a bigger one. Plans come smallest first. */
export function orderWarnings(plans, changed) {
  const rows = plans.map((p) => (p.code === changed.code ? { ...p, ...changed } : p));
  return rows.slice(1).flatMap((bigger, i) => (Number(bigger.price_inr) < Number(rows[i].price_inr)
    ? [`${bigger.name} would cost less than the smaller ${rows[i].name} plan.`] : []));
}
