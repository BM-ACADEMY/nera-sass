/**
 * #658: no POST webhook route can be added without a signature or key check.
 * Source scan of every route file, plus the retired integrations webhook.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const GUARDS = /requireMetaSignature|hasInternalKey|relayAuthorized|isValidRazorpaySignature|isValidSignature|verifySignature|retiredWebhook|gone\b|WEBHOOK_RETIRED|x-hub-signature-256|x-razorpay-signature/i;
// Staff-login settings routes that only mention 'webhook' in the name.
const NOT_RECEIVERS = new Set(['/reply-webhook/rotate-secret']);
const POST_WEBHOOK = /\b(?:app|router)\.post\(\s*['"`]([^'"`]*webhook[^'"`]*)['"`]/gi;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'test', 'scripts', 'uploads', 'migrations'].includes(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out); else if (e.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('#658-1. every POST webhook route sits in a file that verifies a signature or key, or is retired', () => {
  const unguarded = [];
  for (const file of walk(ROOT)) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    for (const m of src.matchAll(POST_WEBHOOK)) {
      if (NOT_RECEIVERS.has(m[1])) continue;
      if (!GUARDS.test(src)) unguarded.push(`${rel}: POST ${m[1]}`);
    }
  }
  assert.deepStrictEqual(unguarded, [], 'Add requireMetaSignature (or a key check) or retire the route');
});

test('#658-2. the integrations Meta webhook is retired (410), not handled', () => {
  const src = fs.readFileSync(path.join(ROOT, 'routes/integrationsRoutes.js'), 'utf8');
  assert.ok(/router\.post\("\/meta\/webhook", retiredWebhook\)/.test(src));
  assert.ok(!/handleMetaWebhook/.test(src), 'the old handler must not be routed');
  assert.ok(/status\(410\)/.test(src));
});
