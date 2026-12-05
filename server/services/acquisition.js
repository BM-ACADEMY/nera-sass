/**
 * Where a customer came from and what business they run, recorded when staff
 * create the workspace. Used only for Afra's own owner panel (counts by
 * industry and Meta ad source). It holds no customer chat or contact data.
 *
 * Every value is cleaned here: unknown industries become 'other', free text is
 * trimmed and cut short, anything that is not a plain string is dropped.
 */
const INDUSTRIES = ['clinic', 'education', 'salon', 'gym', 'real_estate', 'retail', 'restaurant', 'services', 'other'];
const SOURCES = ['meta_ads', 'google_ads', 'referral', 'whatsapp', 'website', 'outbound', 'event', 'other'];
const UTM_FIELDS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

const clean = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Returns { industry, source, utm_* } or null when nothing usable was sent. */
function sanitizeAcquisition(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const out = {};
  const industry = clean(input.industry, 40).toLowerCase().replace(/[\s-]+/g, '_');
  if (industry) out.industry = INDUSTRIES.includes(industry) ? industry : 'other';
  const source = clean(input.source, 40).toLowerCase().replace(/[\s-]+/g, '_');
  if (source) out.source = SOURCES.includes(source) ? source : 'other';
  for (const field of UTM_FIELDS) {
    const value = clean(input[field], 100);
    if (value && /^[\w .:@+-]+$/.test(value)) out[field] = value;
  }
  return Object.keys(out).length ? out : null;
}

module.exports = { INDUSTRIES, SOURCES, sanitizeAcquisition };
