/**
 * What the Getnera AI assistant can look up. Every tool is read-only and
 * returns counts and at most five names, never records.
 *
 * Whose data: the tenant always comes from the request's own context
 * (middleware/authMiddleware.js). In the customer panel no tool has a workspace
 * argument, and one sent anyway is refused. In the admin panel an optional
 * `workspace` (name or id) picks one; the lookup then runs in that tenant's context.
 */
const {
  Campaigns, CampaignLogs, Clients, Leads, Messages, MetaWhatsappPhoneNumbers, MetaWhatsappTemplates,
  Subscriptions, Tenants, Tickets, Users, WhatsappNumberState,
} = require('../models');
const { escapeRegex } = require('../db/mongo');
const { runAsSystem, runAsTenant, currentTenantId } = require('./tenantContext');
const { hasSection, ownDataOnly, can } = require('./permissions');
const workspaceType = require('./workspaceType');
const subscriptions = require('./billing/subscriptions');
const limits = require('./billing/limits');
const aiAllowance = require('./billing/aiAllowance');
const { RANK } = require('./campaignStats');

const TOP = 5;
const CACHE_MS = 5 * 60 * 1000;
const CACHE_MAX = 2000;
const DAY = 24 * 3600 * 1000;
const IST = 330 * 60 * 1000; // ranges are India calendar days

class ToolError extends Error {}

// ── Arguments ─────────────────────────────────────────────
const RANGES = ['today', '7d', '30d', 'custom'];
const dayStart = (date) => new Date(new Date(`${date}T00:00:00Z`).getTime() - IST);
const istDate = (at) => new Date(at.getTime() + IST).toISOString().slice(0, 10);
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

function rangeOf({ range = '7d', from, to }, now = new Date()) {
  if (range !== 'custom') {
    const days = { today: 1, '7d': 7, '30d': 30 }[range];
    return { label: range, match: { $gte: new Date(dayStart(istDate(now)).getTime() - (days - 1) * DAY), $lt: new Date(now.getTime() + 1) } };
  }
  if (!isDate(from) || !isDate(to) || from > to) throw new ToolError('custom needs from and to as YYYY-MM-DD');
  return { label: `${from} to ${to}`, match: { $gte: dayStart(from), $lt: new Date(dayStart(to).getTime() + DAY) } };
}

const RANGE_PARAMS = {
  range: { type: 'string', enum: RANGES },
  from: { type: 'string', description: 'YYYY-MM-DD, custom only' },
  to: { type: 'string' },
};
const WORKSPACE_PARAM = { workspace: { type: 'string', description: 'name or id; omit for all' } };

// Only known arguments, short texts, and listed values.
function checkArgs(params, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new ToolError('invalid arguments');
  const clean = {};
  for (const [name, value] of Object.entries(args)) {
    if (!Object.hasOwn(params, name)) throw new ToolError(`unknown argument ${name.slice(0, 40)}`);
    if (value === null || value === '') continue;
    if (!['string', 'number'].includes(typeof value) || String(value).length > 100) throw new ToolError(`invalid ${name}`);
    if (params[name].enum && !params[name].enum.includes(value)) throw new ToolError(`invalid ${name}`);
    clean[name] = String(value);
  }
  return clean;
}

// ── Small helpers ─────────────────────────────────────────
const groupCount = async (Model, match, field) => Object.fromEntries((await Model.aggregate([
  { $match: match }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }, { $limit: 8 },
])).map((row) => [row._id || 'unknown', row.n]));

const names = (rows) => rows.map((row) => String(row.name || '').slice(0, 60)).filter(Boolean);
// Staff see only their own leads, as in Reports.
const own = ({ identity, user }) => (ownDataOnly(identity) ? { assigned_to: user.id } : {});
const ownNote = ({ identity }) => (ownDataOnly(identity) ? { note: 'only those assigned to this person' } : {});

// ── The lookups. They run in one tenant's context, or (admin panel) in the system context for all. ──
async function templates() {
  const match = {};
  if (currentTenantId()) {
    const wabas = (await Clients.find({ wa_business_id: { $nin: [null, ''] } }, { _id: 0, wa_business_id: 1 }).lean()).map((c) => c.wa_business_id);
    if (!wabas.length) return { total: 0, note: 'no WhatsApp number connected' };
    match.waba_id = { $in: wabas };
  }
  // Meta's template list is platform data: the WABA filter above is what limits it to this workspace.
  return runAsSystem(async () => {
    const statuses = { approved: ['APPROVED'], pending: ['PENDING', 'IN_APPEAL'], rejected: ['REJECTED'] };
    const groups = await Promise.all(Object.entries(statuses).map(async ([label, list]) => {
      const where = { ...match, status: { $in: list } };
      const [count, rows] = await Promise.all([
        MetaWhatsappTemplates.countDocuments(where),
        MetaWhatsappTemplates.find(where, { _id: 0, name: 1 }).sort({ last_synced_at: -1, name: 1 }).limit(TOP).lean(),
      ]);
      return [label, { count, names: names(rows) }];
    }));
    return { total: await MetaWhatsappTemplates.countDocuments(match), ...Object.fromEntries(groups) };
  }, 'assistant-templates');
}

async function leads(args, who) {
  const { label, match } = rangeOf(args);
  const where = { created_at: match, ...own(who) };
  const [total, status, source] = await Promise.all([Leads.countDocuments(where), groupCount(Leads, where, 'status'), groupCount(Leads, where, 'source')]);
  return { range: label, new_leads: total, by_status: status, by_source: source, ...ownNote(who) };
}

// Finds leads by name. Never phone numbers, emails or notes: only what tells the person which lead it is.
async function findLeads({ name }, who) {
  if (!name || name.trim().length < 2) throw new ToolError('name needs at least 2 letters');
  const text = name.trim();
  const search = async (pattern) => {
    const where = { ...own(who), name: { $regex: pattern, $options: 'i' } };
    const [count, rows] = await Promise.all([
      Leads.countDocuments(where),
      Leads.find(where, { _id: 0, name: 1, status: 1, source: 1, created_at: 1 }).sort({ created_at: -1 }).limit(TOP).lean(),
    ]);
    return { count, leads: rows.map((row) => ({ name: String(row.name).slice(0, 60), status: row.status, source: row.source, added: istDate(new Date(row.created_at)) })) };
  };
  const found = await search(escapeRegex(text));
  if (found.count || text.length < 4) return { ...found, ...ownNote(who) };
  // A spelling mistake ("aakah"): names with a word that starts the same way.
  const similar = await search(`(^|\\s)${escapeRegex(text.slice(0, 3))}`);
  return { count: 0, similar_names: similar.leads, ...ownNote(who) };
}

async function contacts(args, who) {
  const [total, optedOut] = await Promise.all([Leads.countDocuments(own(who)), Leads.countDocuments({ ...own(who), opted_out: true })]);
  return { contacts: total, opted_out: optedOut, ...ownNote(who) };
}

async function campaigns(args) {
  const { label, match } = rangeOf(args);
  const [logs, created, latest] = await Promise.all([
    CampaignLogs.aggregate([{ $match: { sent_at: match } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Campaigns.countDocuments({ created_at: match }),
    Campaigns.find({ created_at: match }, { _id: 0, name: 1 }).sort({ created_at: -1 }).limit(TOP).lean(),
  ]);
  // Cumulative, as on the Campaigns page: "delivered" includes messages then read or answered.
  const reached = (rank) => logs.filter((row) => RANK[row._id] >= rank).reduce((sum, row) => sum + row.n, 0);
  return {
    range: label, campaigns: created, names: names(latest),
    sent: reached(RANK.sent), delivered: reached(RANK.delivered), read: reached(RANK.read),
    failed: logs.find((row) => row._id === 'failed')?.n || 0,
  };
}

async function messages(args) {
  const { label, match } = rangeOf(args);
  const [received, sent] = await Promise.all(['inbound', 'outbound'].map((direction) => Messages.countDocuments({ direction, sent_at: match })));
  return { range: label, received, sent };
}

async function plan() {
  const tenantId = currentTenantId();
  const [subscription, limit, tenant] = await Promise.all([
    subscriptions.current(),
    limits.limits(null),
    runAsSystem(() => Tenants.findOne({ id: tenantId }, { _id: 0, ai_reply_quota_month: 1 }).lean(), 'assistant-plan'),
  ]);
  const [allowance, users, numbers] = await Promise.all([
    aiAllowance.check(tenant),
    Users.countDocuments({ is_active: { $ne: false } }),
    Clients.countDocuments({ phone_number_id: { $nin: [null, ''] } }),
  ]);
  const live = subscriptions.isLive(subscription);
  let replies = 'no limit set';
  if (allowance.allowance > 0) replies = `${allowance.used ?? 0} of ${allowance.allowance}`;
  else if (allowance.allowance === -1) replies = 'unlimited';
  else if (subscription && !live) replies = 'none, the plan has ended';
  else if (allowance.allowance === 0) replies = 'none in this plan';
  return {
    plan: subscription ? `${subscription.plan_name}${subscription.trial ? ' (free trial)' : ''}` : 'none',
    active: live,
    ...(live && subscription.status === 'cancelled' ? { cancelled: 'yes, it works until the end date' } : {}),
    ...(subscription?.current_period_end ? { [live ? 'valid_until' : 'ended_on']: istDate(new Date(subscription.current_period_end)) } : {}),
    ai_replies_used: replies,
    users_used: `${users} of ${limit.seats}`,
    whatsapp_numbers_used: `${numbers} of ${limit.numbers}`,
  };
}

async function whatsapp() {
  const brand = await Clients.findOne({ phone_number_id: { $nin: [null, ''] } }, { _id: 0, phone_number_id: 1, whatsapp_number: 1, whatsapp_status: 1 }).lean();
  if (!brand) return { connected: false };
  const [phone, state] = await Promise.all([
    runAsSystem(() => MetaWhatsappPhoneNumbers.findOne({ phone_number_id: brand.phone_number_id }, { _id: 0, display_phone_number: 1, quality_rating: 1 }).lean(), 'assistant-whatsapp'),
    WhatsappNumberState.findOne({ phone_number_id: brand.phone_number_id }, { _id: 0, quality_rating: 1, marketing_paused: 1 }).lean(),
  ]);
  return {
    connected: brand.whatsapp_status === 'verified',
    status: brand.whatsapp_status || 'unknown',
    number: phone?.display_phone_number || brand.whatsapp_number || null,
    quality: state?.quality_rating || phone?.quality_rating || 'not known',
    marketing_paused: Boolean(state?.marketing_paused),
  };
}

async function platform(args) {
  const { label, match } = rangeOf(args);
  const tenants = await Tenants.find({ status: { $ne: 'deleted' } }, { _id: 0, id: 1, status: 1, created_at: 1 }).lean();
  const ids = tenants.map((t) => t.id);
  const [subs, open] = await Promise.all([
    Subscriptions.find({ tenant_id: { $in: ids } }, { _id: 0, status: 1, current_period_end: 1 }).lean(),
    Tickets.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
  ]);
  const live = subs.filter((sub) => subscriptions.isLive(sub)).length;
  return {
    total_workspaces: ids.length,
    suspended: tenants.filter((t) => t.status === 'suspended').length,
    workspaces_with_active_plan: live,
    workspaces_with_expired_plan: subs.length - live,
    workspaces_without_plan: ids.length - subs.length,
    range: label,
    new_signups: tenants.filter((t) => t.created_at >= match.$gte && t.created_at < match.$lt).length,
    open_tickets: open,
  };
}

// sections: a customer needs one of them. one: the admin panel must name a workspace.
const TOOLS = {
  get_templates_summary: { description: 'WhatsApp templates by status', params: {}, sections: ['templates'], run: templates },
  get_leads_summary: { description: 'New leads by status and source', params: RANGE_PARAMS, sections: ['leads', 'dashboard', 'reports'], run: leads },
  find_leads: { description: 'Find leads by name', params: { name: { type: 'string' } }, sections: ['leads'], one: true, run: findLeads },
  get_contacts_count: { description: 'All contacts (leads) ever', params: {}, sections: ['leads', 'dashboard', 'reports'], run: contacts },
  get_campaigns_summary: { description: 'Campaign messages sent, delivered, read, failed', params: RANGE_PARAMS, sections: ['campaigns'], run: campaigns },
  get_messages_summary: { description: 'Chat messages received and sent', params: RANGE_PARAMS, sections: ['inbox', 'reports'], run: messages },
  get_plan_status: { description: 'Plan, expiry, usage against limits', params: {}, one: true, run: plan },
  get_whatsapp_status: { description: 'Number connection and quality', params: {}, one: true, run: whatsapp },
  get_platform_summary: { description: 'All workspaces: active, expired, signups, open tickets', params: RANGE_PARAMS, admin: true, run: platform },
};

// who.open: the sections the plan opens (assistant.js), null when plans lock
// nothing. The dashboard is always open, so on its own it opens no lead data.
const inPlan = (section, sections, who) => !who.open || (section === 'dashboard'
  ? sections.some((other) => other !== 'dashboard' && who.open.has(other))
  : who.open.has(section));

const isAdmin = (who) => who.panel === 'admin';
function allowed(tool, who) {
  if (isAdmin(who)) return can(who.identity, 'platform.tenants.view');
  if (tool.admin) return false;
  if (!tool.sections) return true;
  return workspaceType.sectionsAllowed(who.tenant, tool.sections) && tool.sections.some((section) => hasSection(who.identity, section) && inPlan(section, tool.sections, who));
}
const paramsOf = (tool, who) => (isAdmin(who) && !tool.admin ? { ...tool.params, ...WORKSPACE_PARAM } : tool.params);

/** The tools this person may use, in the model's format. */
const definitions = (who) => Object.entries(TOOLS).filter(([, tool]) => allowed(tool, who)).map(([name, tool]) => ({
  type: 'function',
  function: { name, description: tool.description, parameters: { type: 'object', properties: paramsOf(tool, who) } },
}));

async function findWorkspace(value) {
  const text = value.trim();
  const open = { status: { $ne: 'deleted' } };
  const fields = { _id: 0, id: 1, name: 1 };
  const byId = /^\d{1,9}$/.test(text) ? await Tenants.findOne({ ...open, id: Number(text) }, fields).lean() : null;
  if (byId) return byId;
  const like = (pattern) => Tenants.find({ ...open, name: { $regex: pattern, $options: 'i' } }, fields).sort({ name: 1 }).limit(TOP + 1).lean();
  const exact = await like(`^${escapeRegex(text)}$`);
  const rows = exact.length ? exact : await like(escapeRegex(text));
  if (!rows.length) throw new ToolError('no workspace with this name');
  if (rows.length > 1) throw new ToolError(`several workspaces match, ask which: ${rows.slice(0, TOP).map((row) => `${row.name} (${row.id})`).join(', ')}`);
  return rows[0];
}

// ── Cache: the same lookup for the same workspace within five minutes ──
const cache = new Map();
async function cached(key, load) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await load();
  cache.delete(key);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { value, until: Date.now() + CACHE_MS });
  return value;
}

/**
 * Runs a tool the model asked for. who: { panel, identity, user, tenant }.
 * Resolves to compact JSON text; a refused call answers { error } to the model.
 */
async function run(name, rawArgs, who) {
  try {
    const tool = Object.hasOwn(TOOLS, name) ? TOOLS[name] : null;
    if (!tool || !allowed(tool, who)) throw new ToolError('unknown tool');
    let args;
    try { args = JSON.parse(rawArgs || '{}'); } catch { throw new ToolError('invalid arguments'); }
    const { workspace, ...clean } = checkArgs(paramsOf(tool, who), args);

    let target = null;
    if (isAdmin(who)) {
      if (workspace) target = await findWorkspace(workspace);
      else if (tool.one) throw new ToolError('ask which workspace');
    } else if (currentTenantId() !== who.identity.tenantId) {
      throw new ToolError('not allowed');
    }
    const person = ownDataOnly(who.identity) ? who.user.id : 'all';
    const key = JSON.stringify([target?.id ?? currentTenantId() ?? 'platform', person, name, clean]);
    const result = await cached(key, () => (target ? runAsTenant(target.id, () => tool.run(clean, who)) : tool.run(clean, who)));
    return JSON.stringify(target ? { workspace: target.name, ...result } : result);
  } catch (error) {
    if (error instanceof ToolError) return JSON.stringify({ error: error.message });
    console.error(`[assistant] ${String(name).slice(0, 60)} failed:`, error.message);
    return JSON.stringify({ error: 'this data could not be read' });
  }
}

module.exports = { TOOLS, definitions, run, clearCache: () => cache.clear() };
