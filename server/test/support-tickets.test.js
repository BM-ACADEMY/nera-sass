/**
 * Support tickets (Phase 1): create and its mail, tenant isolation, replies and
 * reopening, internal notes, admin filters, attachments, stats and auto close.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'support-files-'));
const DAY = 86400000;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
let app, models, runAsSystem, notify, support;

test.before(async () => {
  Object.assign(process.env, {
    NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory', MFA_ENFORCED: 'false',
    SUPPORT_EMAIL: 'support@nera.test', SUPPORT_FILES_DIR: filesDir, NERA_APP_URL: 'https://app.nera.test', MEDIA_SERVER_URL: '',
  });
  await startTestDb();
  models = require('../models');
  ({ runAsSystem } = require('../services/tenantContext'));
  notify = require('../services/notify');
  support = require('../services/supportTickets');
  ({ app } = require('../server'));
});
test.after(async () => {
  await stopTestDb();
  fs.rmSync(filesDir, { recursive: true, force: true });
});
test.beforeEach(async () => {
  await clearCollections();
  notify.clearOutbox();
});

const hash = bcrypt.hashSync('Original-Pass-1', 4);
async function workspace(id, name = `Shop ${id}`, tenant = {}) {
  return runAsSystem(async () => {
    await models.Tenants.create({ id, name, status: 'active', ...tenant });
    const owner = (await models.Users.create({ tenant_id: id, role: 'owner', email: `owner${id}@shop.test`, name: `Owner ${id}`, phone: `900000000${id}`, password_hash: hash, is_active: true })).toObject();
    await models.Tenants.updateOne({ id }, { $set: { owner_user_id: owner.id } });
    return { id, owner, headers: { Authorization: `Bearer ${makeToken(owner)}` } };
  }, 'test');
}
async function staff(role = 'founder') {
  const user = (await runAsSystem(() => models.Users.create({ tenant_id: null, is_platform_staff: true, staff_role: role, role, email: `${role}@nera.test`, name: `Staff ${role}`, password_hash: hash, is_active: true }), 'test')).toObject();
  return { user, headers: { Authorization: `Bearer ${makeToken(user, { mfa: true })}` } };
}
const create = (who, body = {}) => request(app).post('/api/support/tickets').set(who.headers).send({ subject: 'Invoice is wrong', type: 'billing', description: 'GST number is missing.', ...body });
async function newTicket(who, body) {
  const res = await create(who, body);
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  return res.body.ticket;
}
const reply = (who, id, body) => request(app).post(`/api/support/tickets/${id}/messages`).set(who.headers).send({ body });
const adminReply = (who, id, body) => request(app).post(`/api/admin/support/tickets/${id}/messages`).set(who.headers).send(body);
const patch = (who, id, body) => request(app).patch(`/api/admin/support/tickets/${id}`).set(who.headers).send(body);
const adminList = async (who, query = {}) => (await request(app).get('/api/admin/support/tickets').query(query).set(who.headers)).body;
const setTicket = (id, fields) => runAsSystem(() => models.Tickets.updateOne({ id }, { $set: fields }), 'test');
// Mails go out after the answer, so wait for them.
async function mails(count) {
  for (let i = 0; i < 100 && notify.outbox().length < count; i += 1) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 40));
  assert.strictEqual(notify.outbox().length, count, `expected ${count} mail(s): ${notify.outbox().map((m) => m.subject)}`);
  return notify.outbox();
}

test('create: numbered ticket, first message, confirmation mail, shown to staff', async () => {
  const shop = await workspace(1);
  const admin = await staff();
  const first = await newTicket(shop);
  const second = await newTicket(shop, { subject: 'Second' });
  assert.match(first.ticket_no, /^GN-\d{4,}$/);
  assert.strictEqual(Number(second.ticket_no.slice(3)), Number(first.ticket_no.slice(3)) + 1);
  assert.strictEqual(first.status, 'open');
  assert.strictEqual(first.channel, 'mail');

  const detail = await request(app).get(`/api/support/tickets/${first.id}`).set(shop.headers);
  assert.deepStrictEqual(detail.body.messages.map((m) => [m.from, m.body]), [['customer', 'GST number is missing.']]);

  const mail = (await mails(2)).find((m) => m.subject.includes(first.ticket_no));
  assert.strictEqual(mail.to, 'owner1@shop.test');
  assert.match(mail.from, /support@nera\.test/);
  assert.ok(mail.subject.includes(`[#${first.ticket_no}]`));
  assert.ok(mail.text.includes(`We received your ticket #${first.ticket_no}, we will reply within 24 hours`));
  assert.ok(mail.text.includes(`https://app.nera.test/support/tickets/${first.ticket_no}`));

  const list = await adminList(admin);
  assert.strictEqual(list.total, 2);
  assert.strictEqual(list.tickets[0].customer, 'Shop 1');
});

test('create: input is checked and the first number is GN-1001', async () => {
  const shop = await workspace(1);
  for (const body of [{ subject: ' ' }, { description: '' }, { type: 'nope' }, { subject: 'x'.repeat(201) }, { subject: { $ne: 1 } }]) {
    assert.strictEqual((await create(shop, body)).status, 400, JSON.stringify(body));
  }
  assert.strictEqual((await request(app).post('/api/support/tickets').send({})).status, 401);
  // A caller cannot set staff fields or another workspace.
  const ticket = await newTicket(shop, { tenant_id: 2, status: 'closed', channel: 'whatsapp', priority: 'high' });
  const row = await runAsSystem(() => models.Tickets.findOne({ id: ticket.id }).lean(), 'test');
  assert.deepStrictEqual([row.tenant_id, row.status, row.channel, row.priority], [1, 'open', 'mail', 'normal']);
  assert.strictEqual(row.ticket_no, `GN-${1000 + row.id}`);
});

test('a customer whose plan ended can still raise and answer tickets', async () => {
  const shop = await workspace(1);
  await runAsSystem(() => models.Subscriptions.create({ tenant_id: 1, plan_name: 'Starter', status: 'active', current_period_end: new Date(Date.now() - 30 * DAY) }), 'test');
  const ticket = await newTicket(shop);
  assert.strictEqual((await reply(shop, ticket.id, 'How do I renew?')).status, 201);
  const admin = await staff();
  const { body } = await request(app).get(`/api/admin/support/tickets/${ticket.id}`).set(admin.headers);
  assert.deepStrictEqual([body.tenant.plan, body.tenant.plan_status], ['Starter', 'ended']);
});

test('a failing mail does not fail the request', async () => {
  const shop = await workspace(1);
  const original = notify.supportTicketEmail;
  const { error: log } = console;
  const logged = [];
  notify.supportTicketEmail = async () => { throw new Error('smtp down'); };
  console.error = (...args) => logged.push(args.join(' '));
  try {
    await newTicket(shop);
    await new Promise((r) => setTimeout(r, 80));
  } finally {
    notify.supportTicketEmail = original;
    console.error = log;
  }
  assert.ok(logged.some((line) => line.includes('[support] created email') && line.includes('smtp down')), logged.join('\n'));
});

test('tenant isolation: B cannot list, read, reply to or download from A\'s ticket', async () => {
  const a = await workspace(1);
  const b = await workspace(2);
  const admin = await staff();
  const made = await request(app).post('/api/support/tickets').set(a.headers)
    .field('subject', 'Private').field('type', 'other').field('description', 'Secret text').attach('attachments', PNG, 'shot.png');
  assert.strictEqual(made.status, 201, JSON.stringify(made.body));
  const { id } = made.body.ticket;
  const file = (await request(app).get(`/api/support/tickets/${id}`).set(a.headers)).body.messages[0].attachments[0];

  assert.deepStrictEqual((await request(app).get('/api/support/tickets').set(b.headers)).body.tickets, []);
  assert.strictEqual((await request(app).get(`/api/support/tickets/${id}`).set(b.headers)).status, 404);
  assert.strictEqual((await reply(b, id, 'hi')).status, 404);
  assert.strictEqual((await request(app).get(`/api/support/tickets/${id}/files/${file.id}`).set(b.headers)).status, 404);
  assert.strictEqual((await request(app).get(`/api/support/tickets/${id}/files/${file.id}`).set(a.headers)).status, 200);
  assert.strictEqual(await runAsSystem(() => models.TicketMessages.countDocuments({ ticket_id: id }), 'test'), 1);

  // Customers cannot use the admin API, nor staff the customer one.
  assert.strictEqual((await request(app).get('/api/admin/support/tickets').set(a.headers)).status, 403);
  assert.strictEqual((await patch(a, id, { status: 'closed' })).status, 403);
  assert.strictEqual((await request(app).get('/api/support/tickets').set(admin.headers)).status, 403);
});

test('staff reply reaches the customer by panel and mail; internal notes never do', async () => {
  const shop = await workspace(1);
  const ops = await staff('ops');
  const ticket = await newTicket(shop);
  await mails(1);
  assert.strictEqual((await adminReply(ops, ticket.id, { body: 'Do not refund this one', internal: true })).status, 201);
  assert.strictEqual((await adminReply(ops, ticket.id, { body: 'Fixed invoice <b>sent</b>.' })).status, 201);

  const customer = await request(app).get(`/api/support/tickets/${ticket.id}`).set(shop.headers);
  assert.deepStrictEqual(customer.body.messages.map((m) => m.body), ['GST number is missing.', 'Fixed invoice <b>sent</b>.']);
  assert.ok(!JSON.stringify(customer.body).includes('Staff ops'), 'staff names stay private');
  const admin = await request(app).get(`/api/admin/support/tickets/${ticket.id}`).set(ops.headers);
  assert.deepStrictEqual(admin.body.messages.map((m) => m.internal), [false, true, false]);
  assert.strictEqual(admin.body.tenant.name, 'Shop 1');
  assert.strictEqual(admin.body.tenant.phone, '9000000001');

  const [, mail] = await mails(2);
  assert.ok(mail.subject.includes(`[#${ticket.ticket_no}]`));
  assert.ok(mail.text.includes('Fixed invoice <b>sent</b>.'));
  assert.ok(mail.html.includes('&lt;b&gt;sent'));
  assert.ok(!JSON.stringify(notify.outbox()).includes('refund'));
  // Nor do they leave in a workspace export.
  const exported = await require('../services/tenantData').exportTenant(1);
  assert.strictEqual(exported.collections.ticket_messages.length, 2);
});

test('resolve mails once; a customer reply reopens; closed is read-only', async () => {
  const shop = await workspace(1);
  const admin = await staff();
  const ticket = await newTicket(shop);
  await mails(1);
  assert.strictEqual((await patch(admin, ticket.id, { status: 'resolved' })).body.ticket.status, 'resolved');
  await patch(admin, ticket.id, { status: 'resolved' });
  const [, mail] = await mails(2);
  assert.ok(mail.text.includes('Is your issue solved? Reply in the panel to reopen.'));

  const reopened = await reply(shop, ticket.id, 'Still wrong');
  assert.strictEqual(reopened.status, 201);
  assert.strictEqual(reopened.body.ticket.status, 'open');
  assert.strictEqual(reopened.body.ticket.resolved_at, null);

  await patch(admin, ticket.id, { status: 'in_progress' });
  assert.strictEqual((await reply(shop, ticket.id, 'More')).body.ticket.status, 'in_progress');

  await patch(admin, ticket.id, { status: 'closed' });
  assert.strictEqual((await reply(shop, ticket.id, 'Hello?')).status, 409);
  assert.strictEqual((await adminReply(admin, ticket.id, { body: 'Hi' })).status, 409);
  assert.strictEqual((await adminReply(admin, ticket.id, { body: 'note', internal: true })).status, 201);
});

test('links use the ticket number; another workspace gets 404', async () => {
  const a = await workspace(1);
  const b = await workspace(2);
  const ticket = await newTicket(a);
  const open = (who, no) => request(app).get(`/api/support/tickets/${no}`).set(who.headers);
  assert.strictEqual((await open(a, ticket.ticket_no)).body.ticket.id, ticket.id);
  assert.strictEqual((await open(a, ticket.ticket_no.toLowerCase())).status, 200);
  assert.strictEqual((await open(b, ticket.ticket_no)).status, 404);
  for (const bad of ['GN-1', 'GN-x', 'XX-1001']) assert.strictEqual((await open(a, bad)).status, 404, bad);
});

test('admin: filters, search, sort, pages, updates and open count', async () => {
  const a = await workspace(1, 'Zeta Clinic');
  const b = await workspace(2, 'Alpha Gym');
  const admin = await staff();
  const t1 = await newTicket(a, { subject: 'Card failed', type: 'billing' });
  const t2 = await newTicket(b, { subject: 'bot is silent', type: 'whatsapp' });
  const t3 = await newTicket(b, { subject: 'Login (help)', type: 'account' });
  await patch(admin, t2.id, { status: 'in_progress', starred: true, priority: 'high', assigned_to: admin.user.id });
  await setTicket(t3.id, { last_activity_at: new Date(Date.now() - 60 * DAY), channel: 'chatbot' });

  const ids = async (query) => (await adminList(admin, query)).tickets.map((t) => t.id);
  assert.deepStrictEqual(await ids({ status: 'in_progress' }), [t2.id]);
  assert.deepStrictEqual((await ids({ status: 'open,in_progress' })).length, 3);
  assert.deepStrictEqual(await ids({ type: 'billing' }), [t1.id]);
  assert.deepStrictEqual(await ids({ channel: 'chatbot' }), [t3.id]);
  assert.deepStrictEqual(await ids({ starred: 'true' }), [t2.id]);
  for (const range of ['today', 'week', 'month']) assert.deepStrictEqual((await ids({ range })).sort(), [t1.id, t2.id].sort(), range);
  assert.deepStrictEqual(await ids({ search: `#${t1.ticket_no}` }), [t1.id]);
  assert.deepStrictEqual(await ids({ search: '(help' }), [t3.id]);
  assert.deepStrictEqual((await ids({ search: 'alpha' })).sort(), [t2.id, t3.id].sort());
  assert.deepStrictEqual(await ids({ sort: 'subject', order: 'asc' }), [t2.id, t1.id, t3.id]);
  assert.deepStrictEqual(await ids({ sort: 'customer', order: 'desc' }), [t1.id, t3.id, t2.id]);
  const page = await adminList(admin, { sort: 'ticket_no', order: 'asc', limit: 2, page: 2 });
  assert.deepStrictEqual([page.tickets.map((t) => t.id), page.total, page.page, page.limit], [[t3.id], 3, 2, 2]);
  for (const query of [{ status: 'nope' }, { sort: 'constructor' }, { range: 'year' }, { channel: 'whatsapp' }]) {
    assert.strictEqual((await request(app).get('/api/admin/support/tickets').query(query).set(admin.headers)).status, 400);
  }

  const row = (await adminList(admin, { starred: 'true' })).tickets[0];
  assert.deepStrictEqual([row.priority, row.assigned_name, row.customer], ['high', 'Staff founder', 'Alpha Gym']);
  assert.strictEqual((await patch(admin, t1.id, { assigned_to: a.owner.id })).status, 400, 'only staff can be assigned');
  assert.strictEqual((await patch(admin, t1.id, {})).status, 400);
  assert.strictEqual((await patch(admin, 99999, { starred: true })).status, 404);
  assert.deepStrictEqual((await request(app).get('/api/admin/support/open-count').set(admin.headers)).body, { open: 2 });
});

test('attachments: images and PDF only, by content, at most 5 MB', async () => {
  const shop = await workspace(1);
  const admin = await staff();
  const send = (buffer, name) => request(app).post('/api/support/tickets').set(shop.headers)
    .field('subject', 'File').field('type', 'technical').field('description', 'See file').attach('attachments', buffer, name);
  assert.strictEqual((await send(Buffer.from('<html><script>alert(1)</script></html>'), 'photo.png')).status, 400);
  assert.strictEqual((await send(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'big.png')).status, 413);
  // 3 MB arrives in many chunks: the tenant context must survive the upload.
  const made = await send(Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(3 * 1024 * 1024)]), '../../bill.pdf');
  assert.strictEqual(made.status, 201, JSON.stringify(made.body));
  const { messages } = (await request(app).get(`/api/admin/support/tickets/${made.body.ticket.id}`).set(admin.headers)).body;
  const [file] = messages[0].attachments;
  assert.strictEqual(file.mime, 'application/pdf');
  assert.strictEqual(file.ref, undefined, 'the stored location stays on the server');
  const got = await request(app).get(`/api/admin/support/tickets/${made.body.ticket.id}/files/${file.id}`).set(admin.headers);
  assert.strictEqual(got.status, 200);
  assert.match(got.headers['content-disposition'], /^attachment/);

  // A file on an internal note is not for the customer.
  await request(app).post(`/api/admin/support/tickets/${made.body.ticket.id}/messages`).set(admin.headers).field('body', 'note').field('internal', 'true').attach('attachments', PNG, 'n.png');
  const note = await runAsSystem(() => models.TicketMessages.findOne({ internal: true }).lean(), 'test');
  assert.strictEqual((await request(app).get(`/api/support/tickets/${made.body.ticket.id}/files/${note.attachments[0].id}`).set(shop.headers)).status, 404);
});

test('stats: reply-time buckets and channels', async () => {
  const shop = await workspace(1);
  const admin = await staff();
  const now = Date.now();
  for (const [hours, channel] of [[0.5, 'mail'], [2, 'mail'], [2.5, 'mail'], [30, 'chatbot'], [null, 'mail']]) {
    const t = await newTicket(shop);
    await setTicket(t.id, { channel, first_reply_at: hours === null ? null : new Date(new Date(t.created_at).getTime() + hours * 3600000) });
  }
  const old = await newTicket(shop);
  await setTicket(old.id, { created_at: new Date(now - 60 * DAY) });
  const { body } = await request(app).get('/api/admin/support/stats').query({ range: 'week' }).set(admin.headers);
  assert.deepStrictEqual([body.total, body.replied], [5, 4]);
  assert.deepStrictEqual(body.reply_time.map((b) => [b.bucket, b.percent]), [['0-1h', 25], ['1-4h', 50], ['4-24h', 0], ['>24h', 25]]);
  assert.deepStrictEqual(body.channels, [{ channel: 'mail', count: 4 }, { channel: 'chatbot', count: 1 }, { channel: 'website', count: 0 }]);
});

test('auto close: only tickets resolved at least 7 days ago', async () => {
  const shop = await workspace(1);
  const [old, recent, open] = [await newTicket(shop), await newTicket(shop), await newTicket(shop)];
  await setTicket(old.id, { status: 'resolved', resolved_at: new Date(Date.now() - 8 * DAY) });
  await setTicket(recent.id, { status: 'resolved', resolved_at: new Date(Date.now() - 6 * DAY) });
  await setTicket(open.id, { last_activity_at: new Date(Date.now() - 30 * DAY) });
  assert.deepStrictEqual(await support.closeStale(), { closed: 1 });
  const { tickets } = (await request(app).get('/api/support/tickets').set(shop.headers)).body;
  assert.deepStrictEqual(Object.fromEntries(tickets.map((t) => [t.id, t.status])), { [old.id]: 'closed', [recent.id]: 'resolved', [open.id]: 'open' });
});

test('date ranges are India-time days, weeks from Monday', () => {
  const now = new Date('2026-12-16T20:00:00Z'); // Thursday 17 Dec, 01:30 in India
  assert.strictEqual(support.rangeStart('today', now).toISOString(), '2026-12-16T18:30:00.000Z');
  assert.strictEqual(support.rangeStart('week', now).toISOString(), '2026-12-13T18:30:00.000Z');
  assert.strictEqual(support.rangeStart('month', now).toISOString(), '2026-11-30T18:30:00.000Z');
  assert.strictEqual(support.rangeStart('all', now), null);
});
