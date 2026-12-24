// Numbers and rows of the Dashboard and Reports charts.
export const LEADS_COLOR = '#0d9488';
export const CONVERTED_COLOR = '#6366f1';

export const num = (value) => Number(value || 0).toLocaleString('en-IN');
export const rupees = (value) => `₹${Math.round(Number(value) || 0).toLocaleString('en-IN')}`;

/** Short rupees for chart axes: 1500 as ₹1.5K, 250000 as ₹2.5L. */
export function shortRupees(value) {
  const n = Number(value) || 0;
  const short = (divisor, unit) => `₹${+(n / divisor).toFixed(1)}${unit}`;
  if (n >= 1e7) return short(1e7, 'Cr');
  if (n >= 1e5) return short(1e5, 'L');
  return n >= 1000 ? short(1000, 'K') : `₹${n}`;
}

export const share = (part, total) => (Number(total) > 0 ? Math.round((Number(part) / Number(total)) * 100) : 0);

/** Change against the period before, or null when there is nothing to compare with. */
export function change(now, before) {
  const [a, b] = [Number(now) || 0, Number(before) || 0];
  if (!b) return null;
  const percent = Math.round(((a - b) / b) * 100);
  return { percent: Math.abs(percent), up: percent >= 0, flat: percent === 0 };
}

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The last `days` days, today included, as { from, to }. */
export function lastDays(days, today = new Date()) {
  return { from: isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1)), to: isoDay(today) };
}

export const trendRows = (stats) => (stats?.weekly || []).map((row) => ({ day: row.day, leads: Number(row.leads) || 0, converted: Number(row.converted) || 0 }));

export function funnelRows(funnel) {
  const total = Number(funnel?.total) || 0;
  return [['Total leads', 'total'], ['Contacted', 'contacted'], ['Qualified (score 40 or more)', 'qualified'], ['Hot', 'hot'], ['Converted', 'converted']]
    .map(([label, key]) => ({ label, value: Number(funnel?.[key]) || 0, percent: share(funnel?.[key], total) }));
}

const SOURCE_LABELS = { whatsapp: 'WhatsApp', whatsapp_ad: 'WhatsApp ad', facebook: 'Facebook', manual: 'Added by hand', import: 'Imported' };
const sourceLabel = (source) => {
  const key = String(source || 'Other');
  const text = key.replace(/_/g, ' ');
  return SOURCE_LABELS[key.toLowerCase()] || text.charAt(0).toUpperCase() + text.slice(1);
};
export function sourceRows(sources) {
  const rows = (sources || []).map((row) => ({ label: sourceLabel(row.source), value: Number(row.count) || 0 }));
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return rows.map((row) => ({ ...row, percent: share(row.value, total) }));
}
