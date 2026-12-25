/**
 * Every customer route either checks a section (so the plan reaches it) or is
 * on the reviewed list below with the reason why it needs none. A new route
 * with neither makes this test fail: add requireSection / requirePlanSection /
 * requirePermission to it, or add it here after a review.
 */
const test = require('node:test');
const assert = require('node:assert');
const { listRoutes } = require('./routeList'); // before server.js
const { startTestDb, stopTestDb } = require('./setup');

const OPEN = [
  // [reason, routes...]
  ['the person\'s own login and devices', /^\w+ \/api\/(auth|account)\//],
  ['Settings, Team and activity log pages: always open', 'GET /api/tenant', 'PATCH /api/tenant/settings', /^\w+ \/api\/team\//, 'GET /api/activity', 'GET /api/users', 'POST /api/users'],
  ['Billing page: a workspace without a plan must be able to buy one', /^\w+ \/api\/billing\//],
  ['Support page and help chat: always open', /^\w+ \/api\/support\//],
  ['announcements from Getnera', /^\w+ \/api\/announcements\//],
  ['sidebar counts: navCounts.js leaves out locked sections', 'GET /api/nav/counts', 'POST /api/nav/seen'],
  ['Getnera AI assistant: assistantTools.js leaves out locked sections', 'POST /api/assistant/ask'],
  ['the workspace\'s own data must stay exportable', 'GET /api/data-export/workspace.csv', 'GET /api/contacts/find', 'GET /api/contacts/:id/export.csv', 'POST /api/contacts/:id/erase'],
  ['Developer pages: decided by the Messaging API switch', /^\w+ \/api\/api-keys/, /^\w+ \/api\/reply-webhook/],
  ['notices of the workspace (number quality, payments): no leads or messages', /^\w+ \/api\/notices/],
  ['WhatsApp Number page: always open', 'GET /api/whatsapp/overview', /^\w+ \/api\/whatsapp\/profile/, /^\w+ \/api\/whatsapp\/health/, 'GET /api/meta/embedded-signup/config', /^\w+ \/api\/clients/],
  ['Settings > Integrations: Facebook leads keep coming in without a plan', /^\w+ \/api\/facebook-leads/, 'POST /api/meta/pages/:page_id/subscribe'],
  ['n8n AI and follow-up calls: checked inside (planStop in internal.js), answered without an error', /^\w+ \/api\/internal\/(send-reply|ai\/reply|context|send-template|followups\/mark)$/],
  ['n8n: saves what came in or tells a person; customer data is never lost', /^\w+ \/api\/internal\/(save-conversation|update-lead|handover)$/],
  ['workflow log and Getnera\'s own founder message: no customer data', 'POST /api/workflows/log', 'POST /api/communication/send-founder'],
];

test('every customer route has a section check or a reviewed exception', async (t) => {
  process.env.NERA_NO_AUTOSTART = 'true';
  process.env.JOBS_ENABLED = 'false';
  await startTestDb();
  t.after(stopTestDb);
  const { app } = require('../server');
  const { auth, internalAuth, requireAuth } = require('../middleware/authMiddleware');
  const routes = listRoutes(app);
  assert.ok(routes.length > 500, `the route list is complete (${routes.length})`);

  const customer = routes.filter((route) => [auth, internalAuth, requireAuth].some((check) => route.checks.includes(check)));
  assert.ok(customer.length > 250, `customer routes are recognised (${customer.length})`);
  const checked = (route) => route.checks.some((check) => check.access && check.access.sections.length);
  const names = new Set();
  const matched = new Set();
  const missing = [];
  for (const route of customer) {
    const name = `${route.method} ${route.path}`;
    names.add(name);
    const rule = OPEN.flatMap(([, ...rules]) => rules).find((r) => (typeof r === 'string' ? r === name : r.test(name)));
    if (rule) matched.add(rule);
    if (!checked(route) && !rule) missing.push(name);
  }
  assert.deepStrictEqual([...new Set(missing)], [], 'these routes have no section check and no reviewed exception');
  const unused = OPEN.flatMap(([, ...rules]) => rules).filter((rule) => !matched.has(rule));
  assert.deepStrictEqual(unused.map(String), [], 'exceptions that no route needs any more');

  // Routes with a login of another kind are not customer routes; everything
  // else without any known login must be on this list.
  const { internalPlatformAuth } = require('../middleware/authMiddleware');
  const noLogin = routes.filter((route) => !customer.includes(route) && !route.checks.includes(internalPlatformAuth) && !route.checks.some((check) => check.staffOnly))
    .map((route) => `${route.method} ${route.path}`).filter((name) => !/^\w+ \/api\/(admin|public|v1|auth|chatbot)\//.test(name) && !/^\w+ (\/webhook\/|\/api\/webhooks\/)/.test(name));
  assert.deepStrictEqual(noLogin.sort(), [
    'GET /api/auth/google/callback-calender', 'GET /api/facebook-leads/callback', // the way back from Google and Facebook (signed state)
    'GET /api/leads/template', // an empty sample sheet
    'GET /api/templates/:id/campaign-sheet', // checks the login itself, without a workspace: the read is refused (fails closed)
    'GET /api/whatsapp-media/:mediaId', // takes the login from ?token=, then the same checks
    'GET /health', 'POST /api/platform/workflows/log',
  ].filter((name) => !/^\w+ \/api\/auth\//.test(name)).sort());
});
