/**
 * What the Getnera AI assistant can look up. Every tool is read-only and
 * returns counts and short lists (names, dates, statuses). Never message texts,
 * keys or tokens; phone numbers of contacts have their middle digits hidden.
 *
 * Whose data: the tenant always comes from the request's own context
 * (middleware/authMiddleware.js). In the customer panel no tool has a workspace
 * argument, and one sent anyway is refused. In the admin panel an optional
 * `workspace` (name or id) picks one; the lookup then runs in that tenant's context.
 */
const {
  AiReplyLogs, ApiKeys, BillingOrders, BrainProfiles, Campaigns, CampaignLogs, Clients, Conversations, FollowupRules, Leads,
  Messages, MetaWhatsappPhoneNumbers, MetaWhatsappTemplates, Subscriptions, Tenants, Tickets, Users, WhatsappNumberState,
} = require('../models');
const { escapeRegex } = require('../db/mongo');
const { runAsSystem, runAsTenant, currentTenantId } = require('./tenantContext');
const { hasSection, ownDataOnly, can, normalizeTenantRole } = require('./permissions');
const workspaceType = require('./workspaceType');
const subscriptions = require('./billing/subscriptions');
const limits = require('./billing/limits');
const aiAllowance = require('./billing/aiAllowance');
const { RANK } = require('./campaignStats');
const wallet = require('./billing/wallet');
const orders = require('./billing/orders');
const googleCalendar = require('./googleCalendar');
const messagingApiGate = require('./messagingApiGate');
const messagingApiRules = require('./messagingApiRules');
const messagingApiUsage = require('./messagingApiUsage');
const { findHelp } = require('./assistantHelp');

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

// ── Tickets, AI, team, billing, Messaging API, chats ──────
const MAX_TEAM = 20;
const MAX_CHATS = 10;
const day = (at) => (at ? istDate(new Date(at)) : null);
const moment = (at) => (at ? `${new Date(new Date(at).getTime() + IST).toISOString().slice(0, 16).replace('T', ' ')} IST` : null);
const rupees = (paise) => `₹${((Number(paise) || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
/** 919876543210 -> 91••••••3210 */
function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length < 7 ? null : `${digits.slice(0, 2)}${'•'.repeat(digits.length - 6)}${digits.slice(-4)}`;
}
// Some chats have the phone number as their name: that is masked too.
const contactName = (name, phone) => {
  const text = String(name || '').trim();
  return (/\d{7,}/.test(text.replace(/[\s+()-]/g, '')) || !text ? maskPhone(text) || maskPhone(phone) : text.slice(0, 60)) || 'no name';
};
const userNames = async (ids) => new Map((await Users.find({ id: { $in: [...new Set(ids.filter((id) => id != null))] } }, { _id: 0, id: 1, name: 1 }).lean()).map((u) => [u.id, u.name || 'no name']));

async function tickets() {
  const [byStatus, rows] = await Promise.all([
    groupCount(Tickets, {}, 'status'),
    Tickets.find({}, { _id: 0, ticket_no: 1, subject: 1, status: 1, last_activity_at: 1 }).sort({ last_activity_at: -1, id: -1 }).limit(TOP).lean(),
  ]);
  return {
    open: (byStatus.open || 0) + (byStatus.in_progress || 0), resolved: byStatus.resolved || 0, closed: byStatus.closed || 0,
    latest: rows.map((t) => ({ ticket: t.ticket_no, subject: String(t.subject || '').slice(0, 80), status: t.status, last_activity: day(t.last_activity_at) })),
  };
}

const workspace = (fields, label) => {
  const id = currentTenantId();
  return runAsSystem(() => Tenants.findOne({ id }, { _id: 0, ...fields }).lean(), label);
};
// tenants.ai_enabled false stops the AI of the whole workspace; missing means on.
const aiSwitchedOff = async () => (await workspace({ ai_enabled: 1 }, 'assistant-ai'))?.ai_enabled === false;

async function automations() {
  const [brains, off, rules, booking] = await Promise.all([
    BrainProfiles.countDocuments({ ai_enabled: true }), aiSwitchedOff(),
    FollowupRules.find({}, { _id: 0, stage: 1, touch_number: 1, active: 1 }).sort({ stage: 1, touch_number: 1 }).lean(),
    googleCalendar.getBookingContext(),
  ]);
  const on = rules.filter((rule) => rule.active !== false);
  const label = (rule) => ({ name: `${rule.stage || 'any stage'}${rule.touch_number ? `, follow-up ${rule.touch_number}` : ''}` });
  const list = [['AI replies', brains > 0 && !off], ['Google Calendar booking', booking.enabled], ['Google Meet links', booking.enabled && booking.settings.meet_enabled !== false]];
  return {
    on: list.filter(([, active]) => active).map(([name]) => name), off: list.filter(([, active]) => !active).map(([name]) => name),
    follow_up_rules: { on: on.length, off: rules.length - on.length, names: names(on.slice(0, TOP).map(label)) },
  };
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
async function aiBrain() {
  const since = new Date(Date.now() - 7 * DAY);
  const [brains, off, last, week] = await Promise.all([
    BrainProfiles.find({}, { _id: 0, brand_name: 1, ai_enabled: 1, 'profile.business_name': 1, 'profile.business_hours': 1, 'profile.timezone': 1 }).sort({ id: 1 }).limit(TOP).lean(),
    aiSwitchedOff(),
    AiReplyLogs.findOne({ status: 'sent' }, { _id: 0, created_at: 1 }).sort({ created_at: -1 }).lean(),
    AiReplyLogs.countDocuments({ status: 'sent', created_at: { $gte: since } }),
  ]);
  if (!brains.length) return { set_up: false, ai_replies: 'off' };
  const hours = ({ days, open, close } = {}) => (days?.length && open && close ? `${days.map((d) => DAY_NAMES[d]).join(', ')} ${open}-${close}` : 'not set');
  return {
    brands: brains.map((b) => ({
      name: String(b.brand_name || b.profile?.business_name || 'main').slice(0, 60), ai_replies: b.ai_enabled && !off ? 'on' : 'off',
      business_hours: hours(b.profile?.business_hours), timezone: b.profile?.timezone || 'Asia/Kolkata',
    })),
    last_ai_reply: moment(last?.created_at) || 'never', ai_replies_last_7_days: week,
  };
}

async function team(args, { identity }) {
  const where = { removed_at: null };
  const [total, rows] = await Promise.all([
    Users.countDocuments(where),
    Users.find(where, { _id: 0, name: 1, email: 1, role: 1, is_active: 1, last_login: 1 }).sort({ id: 1 }).limit(MAX_TEAM).lean(),
  ]);
  // In the customer panel only the Owner is told the sign-in emails.
  const emails = identity.kind === 'staff' || identity.role === 'owner';
  return {
    members: total,
    people: rows.map((u) => ({
      name: String(u.name || 'no name').slice(0, 60), role: normalizeTenantRole(u.role), ...(u.is_active === false ? { disabled: true } : {}),
      last_sign_in: moment(u.last_login) || 'never', ...(emails ? { email: u.email } : {}),
    })),
  };
}

const PAYMENT_STATUS = { fulfilled: 'paid', paid: 'paid, waiting for Razorpay', created: 'unpaid', failed: 'failed' };
const PURPOSE = { subscription: 'plan', wallet_topup: 'wallet top-up', api_plan: 'Messaging API plan' };
async function billing() {
  const [subscription, balance, payments] = await Promise.all([subscriptions.current(), wallet.balancePaise(), orders.listOrdersForStaff(TOP)]);
  const live = subscriptions.isLive(subscription);
  return {
    plan: subscription ? `${subscription.plan_name}${subscription.trial ? ' (free trial)' : ''}` : 'none', active: live,
    ...(subscription?.current_period_end ? { [live ? 'renew_by' : 'ended_on']: day(subscription.current_period_end) } : {}),
    wallet_balance: rupees(balance),
    last_payments: payments.map((p) => ({
      date: day(p.created_at), for: `${PURPOSE[p.purpose] || p.purpose}${p.plan_code ? ` ${p.plan_code}` : ''}`, amount: rupees(p.amount_paise),
      status: PAYMENT_STATUS[p.status] || p.status, ...(p.invoice_number ? { invoice: p.invoice_number } : {}),
    })),
  };
}

// The same numbers as Developer > Usage & Plan.
async function messagingApi() {
  const [tenant, { month, row }, live, keys] = await Promise.all([
    workspace({ messaging_api: 1 }, 'assistant-messaging-api'), messagingApiUsage.current(), subscriptions.active(null), ApiKeys.countDocuments({ revoked_at: null }),
  ]);
  const settings = messagingApiGate.settingsOf(tenant);
  const usage = messagingApiRules.usageSummary({ row, month, apiPlanCode: settings.api_plan, basePlanCode: live?.plan?.code || null });
  return {
    enabled: settings.enabled, api_plan: usage.plan?.name || 'none',
    ...(settings.api_plan_until ? { [settings.api_plan ? 'api_plan_until' : 'api_plan_ended_on']: day(settings.api_plan_until) } : {}),
    month, messages_sent: usage.used.total, otps: usage.used.otp, notifications: usage.used.notification,
    ...(usage.plan ? { plan_limit: usage.plan.messages_month, messages_left: usage.messages_left } : {}),
    free_otps_left: usage.included_otps_left,
    approved_numbers: settings.approved_phone_number_ids.length, active_api_keys: keys,
  };
}

async function conversations({ count }) {
  const size = count === undefined ? TOP : Number(count);
  if (!Number.isInteger(size) || size < 1) throw new ToolError(`count is 1 to ${MAX_CHATS}`);
  const [rows, unread] = await Promise.all([
    Conversations.find({ last_message_at: { $ne: null } }, { _id: 0, lead_id: 1, phone: 1, last_message_at: 1, unread_count: 1, assigned_to: 1 }).sort({ last_message_at: -1 }).limit(Math.min(size, MAX_CHATS)).lean(),
    Conversations.countDocuments({ unread_count: { $gt: 0 } }),
  ]);
  const leadOf = new Map((await Leads.find({ id: { $in: rows.map((c) => c.lead_id).filter((id) => id != null) } }, { _id: 0, id: 1, name: 1, phone: 1, assigned_to: 1 }).lean()).map((l) => [l.id, l]));
  const owner = (c) => leadOf.get(c.lead_id)?.assigned_to ?? c.assigned_to;
  const people = await userNames(rows.map(owner));
  return {
    chats_with_unread: unread,
    latest: rows.map((c) => ({
      contact: contactName(leadOf.get(c.lead_id)?.name, leadOf.get(c.lead_id)?.phone || c.phone), last_message: moment(c.last_message_at),
      unread: Number(c.unread_count) || 0, assigned_to: people.get(owner(c)) || 'nobody',
    })),
  };
}

async function findContact({ query }, who) {
  const text = String(query || '').trim();
  const digits = text.replace(/[\s+()-]/g, '');
  const byPhone = /^\d{4,15}$/.test(digits);
  if (!byPhone && text.length < 2) throw new ToolError('query needs a name (2 letters or more) or the last 4 digits');
  const where = { ...own(who), ...(byPhone ? { phone: { $regex: `${digits}$` } } : { name: { $regex: escapeRegex(text), $options: 'i' } }) };
  const [count, rows] = await Promise.all([
    Leads.countDocuments(where),
    Leads.find(where, { _id: 0, id: 1, name: 1, phone: 1, status: 1, source: 1, assigned_to: 1, created_at: 1 }).sort({ created_at: -1 }).limit(TOP).lean(),
  ]);
  const [people, chats] = await Promise.all([
    userNames(rows.map((l) => l.assigned_to)),
    Conversations.find({ lead_id: { $in: rows.map((l) => l.id) } }, { _id: 0, lead_id: 1, last_message_at: 1 }).sort({ last_message_at: 1 }).lean(),
  ]);
  const lastOf = new Map(chats.map((c) => [c.lead_id, c.last_message_at]));
  return {
    count,
    contacts: rows.map((l) => ({
      name: contactName(l.name, l.phone), phone: maskPhone(l.phone), status: l.status, source: l.source, added: day(l.created_at),
      last_message: moment(lastOf.get(l.id)) || 'none', assigned_to: people.get(l.assigned_to) || 'nobody',
    })),
    ...ownNote(who),
  };
}

// ── Admin panel only ──────────────────────────────────────
// As on the Payments page: money that arrived, by the day the payment was started.
async function payments(args) {
  const { label, match } = rangeOf({ range: '30d', ...args });
  const rows = await BillingOrders.aggregate([
    { $match: { created_at: match, status: 'fulfilled' } },
    { $group: { _id: '$purpose', n: { $sum: 1 }, paise: { $sum: '$amount_paise' }, gst: { $sum: '$gst_paise' } } }, { $sort: { paise: -1 } },
  ]);
  const sum = (field) => rows.reduce((total, row) => total + (row[field] || 0), 0);
  return {
    range: label, paid_payments: sum('n'), paid_total: rupees(sum('paise')), gst_part: rupees(sum('gst')),
    by_purpose: Object.fromEntries(rows.map((row) => [PURPOSE[row._id] || row._id || 'unknown', { payments: row.n, paid: rupees(row.paise) }])),
  };
}

async function workspaces({ name }) {
  const text = String(name || '').trim();
  if (!text) throw new ToolError('name is needed');
  const where = { status: { $ne: 'deleted' }, $or: [{ name: { $regex: escapeRegex(text), $options: 'i' } }, ...(/^\d{1,9}$/.test(text) ? [{ id: Number(text) }] : [])] };
  const [count, rows] = await Promise.all([Tenants.countDocuments(where), Tenants.find(where, { _id: 0, id: 1, name: 1, status: 1, workspace_type: 1, created_at: 1 }).sort({ name: 1 }).limit(TOP).lean()]);
  const subs = new Map((await Subscriptions.find({ tenant_id: { $in: rows.map((t) => t.id) } }, { _id: 0 }).sort({ id: 1 }).lean()).map((sub) => [sub.tenant_id, sub]));
  const planOf = (sub) => (sub ? `${sub.plan_name}, ${subscriptions.isLive(sub) ? 'until' : 'ended'} ${day(sub.current_period_end) || 'no date'}` : 'none');
  return {
    count,
    workspaces: rows.map((t) => ({ id: t.id, name: t.name, status: t.status || 'active', type: workspaceType.isApiOnly(t) ? 'API only' : 'Full', plan: planOf(subs.get(t.id)), created: day(t.created_at) })),
  };
}

// ── How to use the panel ──────────────────────────────────
function help({ question }, who) {
  if (!question) throw new ToolError('question is needed');
  const { topics, hidden } = findHelp(question, who);
  if (!topics.length) return { result: hidden ? 'no help topic: this page is not open to this person or workspace' : 'no help topic' };
  return { topics: topics.map((t) => ({ title: t.title, steps: t.steps, ...(t.path ? { page: `[${t.page}](${t.path})`, path: t.path } : {}) })) };
}

// sections: a customer needs one of them. permission: a customer needs it.
// staff: the platform permission needed in the admin panel (default platform.tenants.view).
// one: the admin panel must name a workspace. everywhere: takes no workspace at all.
const TOOLS = {
  get_help: { description: 'How to do something in Getnera, where to find it, or why it does not work: steps and page. Use for every how/where/why question', params: { question: { type: 'string', description: 'the question in short English words' } }, everywhere: true, run: help },
  get_templates_summary: { description: 'WhatsApp templates by status', params: {}, sections: ['templates'], run: templates },
  get_leads_summary: { description: 'New leads by status and source', params: RANGE_PARAMS, sections: ['leads', 'dashboard', 'reports'], run: leads },
  find_leads: { description: 'Find leads by name', params: { name: { type: 'string' } }, sections: ['leads'], one: true, run: findLeads },
  get_contacts_count: { description: 'All contacts (leads) ever', params: {}, sections: ['leads', 'dashboard', 'reports'], run: contacts },
  get_campaigns_summary: { description: 'Campaign messages sent, delivered, read, failed', params: RANGE_PARAMS, sections: ['campaigns'], run: campaigns },
  get_messages_summary: { description: 'Chat messages received and sent', params: RANGE_PARAMS, sections: ['inbox', 'reports'], run: messages },
  get_plan_status: { description: 'Plan, expiry, usage against limits', params: {}, one: true, run: plan },
  get_whatsapp_status: { description: 'Number connection and quality', params: {}, one: true, run: whatsapp },
  get_platform_summary: { description: 'All workspaces: active, expired, signups, open tickets', params: RANGE_PARAMS, admin: true, run: platform },
  get_tickets_summary: { description: 'Support tickets to Getnera: open, closed, latest subjects', params: {}, staff: 'platform.support', run: tickets },
  get_automations_summary: { description: 'Automations on and off: AI replies, follow-up rules, booking', params: {}, sections: ['ai_brain', 'followups'], one: true, run: automations },
  get_ai_brain_status: { description: 'AI Brain on/off, business hours, last AI reply', params: {}, sections: ['ai_brain'], one: true, run: aiBrain },
  get_team: { description: 'Team members: name, role, last sign-in', params: {}, permission: 'team.view', one: true, run: team },
  get_billing_summary: { description: 'Plan renewal, wallet balance, last payments and invoice numbers', params: {}, permission: 'billing.view', staff: 'platform.billing.view', one: true, run: billing },
  get_messaging_api_status: { description: 'Messaging API (OTP): plan, messages used and left, API keys count', params: {}, permission: 'api_keys.manage', staff: 'platform.messaging_api.manage', one: true, run: messagingApi },
  get_recent_conversations: { description: 'Latest WhatsApp chats: contact, time, unread, assignee', params: { count: { type: 'string', description: `1 to ${MAX_CHATS}` } }, sections: ['inbox'], one: true, run: conversations },
  find_contact: { description: 'Find a contact by name or last 4 phone digits: status, assignee, last message time', params: { query: { type: 'string' } }, sections: ['leads'], one: true, run: findContact },
  get_payments_summary: { description: 'Razorpay money received from all workspaces, by purpose', params: RANGE_PARAMS, admin: true, staff: 'platform.billing.view', run: payments },
  find_workspace: { description: 'Find workspaces by name or id: status, type, plan', params: { name: { type: 'string' } }, admin: true, run: workspaces },
};

const isAdmin = (who) => who.panel === 'admin';
function allowed(tool, who) {
  if (isAdmin(who)) return can(who.identity, 'platform.tenants.view') && (!tool.staff || can(who.identity, tool.staff));
  if (tool.admin || (tool.permission && !can(who.identity, tool.permission))) return false;
  if (!tool.sections) return true;
  return workspaceType.sectionsAllowed(who.tenant, tool.sections) && tool.sections.some((section) => hasSection(who.identity, section));
}
const paramsOf = (tool, who) => (isAdmin(who) && !tool.admin && !tool.everywhere ? { ...tool.params, ...WORKSPACE_PARAM } : tool.params);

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
    // Answers depend on the role (emails, own leads) and the sections (help topics).
    const { role, staffRole, sections } = who.identity;
    const person = [who.panel, role || staffRole, sections || [], ownDataOnly(who.identity) ? who.user.id : 'all'];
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
