/**
 * Support tickets (Phase 1): customers raise them in the customer panel, staff
 * answer in the admin panel. supportNotify.js tells the customer by email and
 * WhatsApp. Tickets come from the panel (mail), the chatbot
 * (supportChat.js) or the form on getnera.in (website, routes/publicSupport.js).
 *
 * Customer functions run in the caller's tenant context, so the tenant-scope
 * plugin limits every query to that workspace. Admin functions run in the
 * system context (staffAuth) and name the tenant on every insert.
 */
const { Tickets, TicketMessages, ChatSessions, Users, Tenants, Clients } = require('../models');
const { escapeRegex } = require('../db/mongo');
const { runAsSystem, runAsTenant } = require('./tenantContext');
const { STAFF_PERMISSIONS } = require('./permissions');
const { saveFiles, removeFiles } = require('./supportFiles');
const subscriptions = require('./billing/subscriptions');
const { notifyStaff, notifyWorkspace } = require('./realtime');
const notify = require('./notify');
const { ticketEvent } = require('./supportNotify');

const TYPES = ['billing', 'technical', 'whatsapp', 'account', 'sales', 'other'];
const STATUSES = ['open', 'in_progress', 'resolved', 'closed'];
const PRIORITIES = ['low', 'normal', 'high'];
const CHANNELS = ['mail', 'chatbot', 'website'];
const RANGES = ['today', 'week', 'month', 'all'];
const FIRST_TICKET_NO = 1000; // GN-1001 is the first ticket
const AUTO_CLOSE_DAYS = 7;
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const IST_OFFSET = 5.5 * HOUR;
const MAX_SUBJECT = 200;
const MAX_BODY = 10000;
const NO_ID = { _id: 0 };

class SupportError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const notFound = () => new SupportError(404, 'This ticket was not found.', 'TICKET_NOT_FOUND');

function requiredText(value, label, max) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new SupportError(400, `${label} is required.`);
  if (text.length > max) throw new SupportError(400, `${label} can be at most ${max} characters.`);
  return text;
}

// A ticket's id, or its number as used in links (GN-1001).
const idOf = (value) => {
  const number = /^GN-(\d+)$/i.exec(value);
  const id = number ? Number(number[1]) - FIRST_TICKET_NO : Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw notFound();
  return id;
};

// Start of a range as India-time calendar days (weeks start on Monday).
function rangeStart(range, now = new Date()) {
  if (!range || range === 'all') return null;
  if (!RANGES.includes(range)) throw new SupportError(400, 'Unknown date range.');
  const ist = new Date(now.getTime() + IST_OFFSET);
  const day = { today: ist.getUTCDate(), week: ist.getUTCDate() - ((ist.getUTCDay() + 6) % 7), month: 1 }[range];
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), day) - IST_OFFSET);
}

// Both panels reload; `workspace: false` for changes customers do not see.
function announce(ticket, { workspace = true } = {}) {
  const payload = { ticket_id: ticket.id };
  notifyStaff('support:changed', payload);
  if (workspace && ticket.tenant_id != null) runAsTenant(ticket.tenant_id, () => notifyWorkspace('support:changed', payload));
}

// ── What each side sees ───────────────────────────────────
const presentFiles = (attachments) => (attachments || []).map(({ id, name, mime, size }) => ({ id, name, mime, size }));

const customerTicket = (t) => ({
  id: t.id,
  ticket_no: t.ticket_no,
  subject: t.subject,
  type: t.type,
  description: t.description,
  status: t.status,
  channel: t.channel,
  last_activity_at: t.last_activity_at,
  resolved_at: t.resolved_at || null,
  created_at: t.created_at,
});

async function namesOf(ids) {
  const wanted = [...new Set(ids.filter((id) => id != null))];
  if (!wanted.length) return new Map();
  const users = await runAsSystem(() => Users.find({ id: { $in: wanted } }, { _id: 0, id: 1, name: 1, email: 1 }).lean(), 'support-names');
  return new Map(users.map((u) => [u.id, u.name || u.email]));
}

// Customers see staff as one team, never by name.
// `visitor`: the name on the website form, for messages without a login.
async function presentMessages(rows, { admin = false, visitor } = {}) {
  const names = await namesOf(rows.filter((m) => admin || m.from === 'customer').map((m) => m.author_id));
  const author = (m) => {
    if (m.from === 'admin' && !admin) return `${notify.productName()} Support`;
    return names.get(m.author_id) || (m.from === 'admin' ? 'Staff' : visitor || 'Customer');
  };
  return rows.map((m) => ({
    id: m.id,
    from: m.from,
    author_name: author(m),
    body: m.body,
    attachments: presentFiles(m.attachments),
    ...(admin ? { internal: Boolean(m.internal) } : {}),
    created_at: m.created_at,
  }));
}

// ── Customer ──────────────────────────────────────────────
async function createTicket({ tenantId, userId, input, files }) {
  const subject = requiredText(input?.subject, 'Subject', MAX_SUBJECT).replace(/\s+/g, ' ');
  const description = requiredText(input?.description, 'Description', MAX_BODY);
  if (!TYPES.includes(input.type)) throw new SupportError(400, 'Choose what the ticket is about.');

  return openTicket({ userId, subject, type: input.type, description, channel: 'mail', attachments: await saveFiles(files, tenantId) });
}

/** The chatbot's summary as the customer left it: { type, subject, details }. */
function checkDraft(input) {
  if (!TYPES.includes(input.type)) throw new SupportError(400, 'Choose what the ticket is about.');
  return {
    type: input.type,
    subject: requiredText(input.subject, 'Subject', MAX_SUBJECT).replace(/\s+/g, ' '),
    details: requiredText(input.details, 'Details', MAX_BODY),
  };
}

// A chat passed on by the bot: the details and the transcript are the first message.
// Its files stay with the chat when this fails, so the customer can try again.
function createFromChat({ userId, type, subject, details, transcript, attachments }) {
  return openTicket({ userId, subject, type, description: `${details}\n\n${transcript}`, channel: 'chatbot', attachments, keepFiles: true });
}

/**
 * A ticket from the form on getnera.in. Nobody is signed in: the tenant is only
 * a match on the email typed, so it names no user and proves nothing.
 */
function createFromWebsite({ type, subject, description, contact, files }) {
  return runAsSystem(async () => {
    const user = await Users.findOne(
      { email: contact.email, tenant_id: { $ne: null }, is_active: { $ne: false } }, { _id: 0, tenant_id: 1 },
    ).collation({ locale: 'en', strength: 2 }).lean();
    const tenantId = user?.tenant_id ?? null;
    return openTicket({ tenantId, contact, subject, type, description, channel: 'website', attachments: await saveFiles(files, tenantId) });
  }, 'support-website');
}

// `tenantId` and `contact` are for website tickets; others take the caller's tenant.
async function openTicket({ userId, tenantId, contact, subject, type, description, channel, attachments, keepFiles = false }) {
  const tenant = contact ? { tenant_id: tenantId } : {};
  const now = new Date();
  let id;
  let ticket;
  try {
    id = await Tickets.nextId();
    ticket = (await Tickets.create({
      id, ticket_no: `GN-${FIRST_TICKET_NO + id}`, created_by: userId, subject, type, description,
      channel, ...tenant, contact, last_activity_at: now, created_at: now, updated_at: now,
    })).toObject();
    await TicketMessages.create({ ...tenant, ticket_id: id, from: 'customer', author_id: userId, body: description, attachments, created_at: now });
  } catch (error) {
    if (ticket) await Tickets.deleteOne({ id }).catch(() => {});
    if (!keepFiles) await removeFiles(attachments);
    throw error;
  }
  ticketEvent(ticket, 'created');
  announce(ticket);
  return customerTicket(ticket);
}

const pageOf = (query, size) => ({
  limit: Math.min(Math.max(Number.parseInt(query.limit, 10) || size, 1), 100),
  page: Math.max(Number.parseInt(query.page, 10) || 1, 1),
});

async function listOwnTickets(query = {}) {
  const { page, limit } = pageOf(query, 20);
  const [rows, total] = await Promise.all([
    Tickets.find({}, NO_ID).sort({ last_activity_at: -1, id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Tickets.countDocuments({}),
  ]);
  return { tickets: rows.map(customerTicket), page, limit, total };
}

async function loadTicket(ticketId) {
  const ticket = await Tickets.findOne({ id: idOf(ticketId) }, NO_ID).lean();
  if (!ticket) throw notFound();
  return ticket;
}

async function getOwnTicket(ticketId) {
  const ticket = await loadTicket(ticketId);
  const messages = await TicketMessages.find({ ticket_id: ticket.id, internal: { $ne: true } }, NO_ID).sort({ created_at: 1, id: 1 }).lean();
  return { ticket: customerTicket(ticket), messages: await presentMessages(messages, { visitor: ticket.contact?.name }) };
}

async function replyAsCustomer({ ticketId, tenantId, userId, input, files }) {
  const { id, status } = await loadTicket(ticketId);
  const body = requiredText(input?.body, 'Message', MAX_BODY);
  const closed = () => new SupportError(409, 'This ticket is closed. Please open a new ticket.', 'TICKET_CLOSED');
  if (status === 'closed') throw closed();

  const attachments = await saveFiles(files, tenantId);
  const now = new Date();
  try {
    // One atomic step, so a reply can neither land on a ticket that has just
    // been closed nor leave a resolved one resolved.
    const ticket = await Tickets.findOneAndUpdate({ id, status: { $ne: 'closed' } }, [{
      $set: {
        resolved_at: { $cond: [{ $eq: ['$status', 'resolved'] }, null, '$resolved_at'] },
        status: { $cond: [{ $eq: ['$status', 'resolved'] }, 'open', '$status'] },
        last_activity_at: now,
        updated_at: now,
      },
    }], { new: true, projection: NO_ID }).lean();
    if (!ticket) throw closed();
    const message = (await TicketMessages.create({ ticket_id: id, from: 'customer', author_id: userId, body, attachments, created_at: now })).toObject();
    announce(ticket);
    return { ticket: customerTicket(ticket), message: (await presentMessages([message]))[0] };
  } catch (error) {
    await removeFiles(attachments);
    throw error;
  }
}

// The stored attachment of a message the caller may read. Customers never
// reach a file on an internal note.
async function findAttachment({ ticketId, fileId, admin = false }) {
  const message = await TicketMessages.findOne({
    ticket_id: idOf(ticketId), 'attachments.id': String(fileId), ...(admin ? {} : { internal: { $ne: true } }),
  }, NO_ID).lean();
  if (!message) throw new SupportError(404, 'This file was not found.');
  return message.attachments.find((file) => file.id === String(fileId));
}

// ── Admin ─────────────────────────────────────────────────
const supportStaff = () => Users.find(
  { is_platform_staff: true, is_active: { $ne: false }, staff_role: { $in: STAFF_PERMISSIONS['platform.support'] } },
  { _id: 0, id: 1, name: 1, email: 1 },
).sort({ name: 1 }).lean();

async function presentAdminTickets(rows) {
  const [names, tenants] = await Promise.all([
    namesOf(rows.flatMap((t) => [t.created_by, t.assigned_to])),
    Tenants.find({ id: { $in: [...new Set(rows.map((t) => t.tenant_id))] } }, { _id: 0, id: 1, name: 1 }).lean(),
  ]);
  const tenantNames = new Map(tenants.map((t) => [t.id, t.name]));
  return rows.map((t) => ({
    ...customerTicket(t),
    tenant_id: t.tenant_id,
    customer: tenantNames.get(t.tenant_id) || t.contact?.name || null,
    contact: t.contact || null,
    created_by: t.created_by,
    created_by_name: names.get(t.created_by) || null,
    priority: t.priority,
    starred: Boolean(t.starred),
    assigned_to: t.assigned_to ?? null,
    assigned_name: names.get(t.assigned_to) || null,
    first_reply_at: t.first_reply_at || null,
  }));
}

const SORTS = {
  ticket_no: 'id',
  subject: 'subject',
  customer: 'customer_sort',
  type: 'type',
  status: 'status',
  last_activity_at: 'last_activity_at',
  channel: 'channel',
  priority: 'priority',
  created_at: 'created_at',
};

// A filter value, or several separated by commas. Unknown values are refused.
function choices(value, allowed, label) {
  if (value === undefined || value === '' || value === 'all') return null;
  const list = String(value).split(',');
  if (list.some((item) => !allowed.includes(item))) throw new SupportError(400, `Unknown ${label}.`);
  return { $in: list };
}

async function listTickets(query = {}) {
  const match = {};
  const status = choices(query.status, STATUSES, 'status');
  const type = choices(query.type, TYPES, 'type');
  const channel = choices(query.channel, CHANNELS, 'channel');
  if (status) match.status = status;
  if (type) match.type = type;
  if (channel) match.channel = channel;
  if (query.starred === 'true') match.starred = true;
  const since = rangeStart(query.range);
  if (since) match.last_activity_at = { $gte: since };

  const search = String(query.search || '').trim().replace(/^#/, '').slice(0, 100);
  if (search) {
    const re = { $regex: escapeRegex(search), $options: 'i' };
    const [tenants, users] = await Promise.all([
      Tenants.find({ name: re }, { _id: 0, id: 1 }).lean(),
      Users.find({ tenant_id: { $ne: null }, $or: [{ name: re }, { email: re }] }, { _id: 0, id: 1 }).lean(),
    ]);
    match.$or = [{ ticket_no: re }, { subject: re }, { 'contact.name': re }, { 'contact.email': re }, { tenant_id: { $in: tenants.map((t) => t.id) } }, { created_by: { $in: users.map((u) => u.id) } }];
  }

  const sort = query.sort || 'last_activity_at';
  if (!Object.hasOwn(SORTS, sort)) throw new SupportError(400, 'Unknown sort column.');
  const direction = query.order === 'asc' ? 1 : -1;
  const { page, limit } = pageOf(query, 10);

  const byCustomer = sort === 'customer' ? [
    { $lookup: { from: 'tenants', localField: 'tenant_id', foreignField: 'id', as: 'tenant_row' } },
    { $set: { customer_sort: { $ifNull: [{ $first: '$tenant_row.name' }, '$contact.name'] } } },
  ] : [];
  const order = sort === 'ticket_no' ? { id: direction } : { [SORTS[sort]]: direction, id: -1 };
  const [rows, total] = await Promise.all([
    Tickets.aggregate([
      { $match: match }, ...byCustomer, { $sort: order }, { $skip: (page - 1) * limit }, { $limit: limit }, { $unset: ['_id', 'tenant_row'] },
    ]).collation({ locale: 'en', strength: 2 }),
    Tickets.countDocuments(match),
  ]);
  return { tickets: await presentAdminTickets(rows), page, limit, total };
}

async function tenantInfo(ticket) {
  const person = { _id: 0, name: 1, email: 1, phone: 1 };
  const [tenant, creator, subscription, brand] = await Promise.all([
    Tenants.findOne({ id: ticket.tenant_id }, { _id: 0, id: 1, name: 1, status: 1, owner_user_id: 1 }).lean(),
    Users.findOne({ id: ticket.created_by }, person).lean(),
    subscriptions.current(ticket.tenant_id),
    runAsTenant(ticket.tenant_id, () => Clients.findOne({}, { _id: 0, whatsapp_number: 1, phone: 1 }).lean()),
  ]);
  const owner = tenant?.owner_user_id ? await Users.findOne({ id: tenant.owner_user_id }, person).lean() : null;
  let planStatus = null;
  if (subscription) planStatus = subscriptions.isLive(subscription) ? 'active' : 'ended';
  return {
    id: ticket.tenant_id,
    name: tenant?.name || null,
    status: tenant?.status || null,
    plan: subscription?.plan_name || null,
    plan_status: planStatus,
    phone: creator?.phone || owner?.phone || brand?.whatsapp_number || brand?.phone || null,
    owner: owner ? { name: owner.name, email: owner.email } : null,
    raised_by: creator ? { name: creator.name, email: creator.email } : null,
  };
}

async function getTicket(ticketId) {
  const ticket = await loadTicket(ticketId);
  const [[presented], messages, tenant, staff] = await Promise.all([
    presentAdminTickets([ticket]),
    TicketMessages.find({ ticket_id: ticket.id }, NO_ID).sort({ created_at: 1, id: 1 }).lean(),
    ticket.tenant_id == null ? null : tenantInfo(ticket),
    supportStaff(),
  ]);
  return {
    ticket: presented,
    messages: await presentMessages(messages, { admin: true, visitor: ticket.contact?.name }),
    tenant,
    notifications: (ticket.notifications || []).map(({ key: _key, ...row }) => row),
    staff: staff.map((s) => ({ id: s.id, name: s.name || s.email })),
  };
}

async function updateTicket(ticketId, input) {
  const { id } = await loadTicket(ticketId);
  const { status, priority, starred, assigned_to: assignedTo } = input || {};
  const now = new Date();
  const set = {};
  if (priority !== undefined) {
    if (!PRIORITIES.includes(priority)) throw new SupportError(400, 'Unknown priority.');
    set.priority = priority;
  }
  if (starred !== undefined) {
    if (typeof starred !== 'boolean') throw new SupportError(400, 'starred must be true or false.');
    set.starred = starred;
  }
  if (assignedTo !== undefined) {
    if (assignedTo !== null && !(await supportStaff()).some((s) => s.id === assignedTo)) {
      throw new SupportError(400, 'Choose an active team member.');
    }
    set.assigned_to = assignedTo;
  }
  if (status !== undefined && !STATUSES.includes(status)) throw new SupportError(400, 'Unknown status.');
  if (!Object.keys(set).length && status === undefined) throw new SupportError(400, 'Nothing to change.');

  let changed = null;
  if (status !== undefined) {
    const times = {
      open: { resolved_at: null, closed_at: null },
      in_progress: { resolved_at: null, closed_at: null },
      resolved: { resolved_at: now, closed_at: null },
      closed: { closed_at: now },
    }[status];
    // Matches only a real change, so resolving twice sends one email.
    changed = await Tickets.findOneAndUpdate(
      { id, status: { $ne: status } },
      { $set: { ...set, ...times, status, last_activity_at: now, updated_at: now } },
      { new: true, projection: NO_ID },
    ).lean();
  }
  if (!changed && Object.keys(set).length) await Tickets.updateOne({ id }, { $set: { ...set, updated_at: now } });
  const ticket = changed || await loadTicket(id);
  if (changed?.status === 'in_progress') ticketEvent(ticket, 'in_progress');
  if (changed?.status === 'resolved') ticketEvent(ticket, 'resolved', { key: `resolved:${now.getTime()}` });
  announce(ticket, { workspace: Boolean(changed) });
  return (await presentAdminTickets([ticket]))[0];
}

async function replyAsAdmin({ ticketId, userId, input, files }) {
  const ticket = await loadTicket(ticketId);
  const body = requiredText(input?.body, 'Message', MAX_BODY);
  const internal = input.internal === true || input.internal === 'true'; // a multipart form sends text
  const closed = () => new SupportError(409, 'This ticket is closed. Change its status to reply.', 'TICKET_CLOSED');
  if (!internal && ticket.status === 'closed') throw closed();

  const attachments = await saveFiles(files, ticket.tenant_id);
  const now = new Date();
  let message;
  try {
    if (!internal) {
      const updated = await Tickets.updateOne({ id: ticket.id, status: { $ne: 'closed' } }, [{
        $set: { first_reply_at: { $ifNull: ['$first_reply_at', now] }, last_activity_at: now, updated_at: now },
      }]);
      if (!updated.matchedCount) throw closed();
    }
    message = (await TicketMessages.create({
      tenant_id: ticket.tenant_id, ticket_id: ticket.id, from: 'admin', author_id: userId, body, attachments, internal, created_at: now,
    })).toObject();
  } catch (error) {
    await removeFiles(attachments);
    throw error;
  }
  if (!internal) ticketEvent(ticket, 'reply', { key: `reply:${message.id}`, body, files: attachments });
  announce(ticket, { workspace: !internal });
  return (await presentMessages([message], { admin: true }))[0];
}

const openCount = () => Tickets.countDocuments({ status: 'open' });

const BUCKETS = [
  { key: '0-1h', max: HOUR },
  { key: '1-4h', max: 4 * HOUR },
  { key: '4-24h', max: 24 * HOUR },
  { key: '>24h', max: Infinity },
];

// Tickets created in the range: how fast the first visible staff reply came
// (percent of the tickets that have one) and how many came in per channel.
async function stats(range = 'week') {
  const since = rangeStart(range);
  const chats = await ChatSessions.find(since ? { created_at: { $gte: since } } : {}, { _id: 0, handed_off_at: 1, 'messages.rating': 1 }).lean();
  const ratings = chats.flatMap((c) => c.messages.map((m) => m.rating));
  const handoffs = chats.filter((c) => c.handed_off_at).length;
  const rows = await Tickets.find(since ? { created_at: { $gte: since } } : {}, { _id: 0, channel: 1, created_at: 1, first_reply_at: 1 }).lean();
  const replied = rows.filter((t) => t.first_reply_at);
  const counts = BUCKETS.map(() => 0);
  for (const t of replied) counts[BUCKETS.findIndex((b) => t.first_reply_at - t.created_at < b.max)] += 1;
  return {
    range,
    total: rows.length,
    replied: replied.length,
    reply_time: BUCKETS.map((b, i) => ({ bucket: b.key, count: counts[i], percent: replied.length ? Math.round((counts[i] / replied.length) * 1000) / 10 : 0 })),
    channels: CHANNELS.map((channel) => ({ channel, count: rows.filter((t) => t.channel === channel).length })),
    bot: {
      chats: chats.length,
      handoffs,
      solved_percent: chats.length ? Math.round(((chats.length - handoffs) / chats.length) * 100) : 0,
      up: ratings.filter((r) => r === 'up').length,
      down: ratings.filter((r) => r === 'down').length,
    },
  };
}

// ── Daily job ─────────────────────────────────────────────
// A customer reply reopens a resolved ticket, so one still resolved after the
// wait has had none.
async function closeStale(now = new Date()) {
  return runAsSystem(async () => {
    const result = await Tickets.updateMany(
      { status: 'resolved', resolved_at: { $lte: new Date(now.getTime() - AUTO_CLOSE_DAYS * DAY) } },
      { $set: { status: 'closed', closed_at: now, updated_at: now } },
    );
    if (result.modifiedCount) notifyStaff('support:changed', {});
    return { closed: result.modifiedCount };
  }, 'support-auto-close');
}

module.exports = {
  SupportError, rangeStart,
  createTicket, checkDraft, createFromChat, createFromWebsite, presentMessages, listOwnTickets, getOwnTicket, replyAsCustomer, findAttachment,
  listTickets, getTicket, updateTicket, replyAsAdmin, openCount, stats, closeStale,
};
