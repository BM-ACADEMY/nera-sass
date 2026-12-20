/**
 * Support form on getnera.in: POST /api/public/support opens a website ticket,
 * every mail goes to the address on the form and nothing goes by WhatsApp.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'public-support-'));
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
const hash = bcrypt.hashSync('Original-Pass-1', 4);
const FORM = {
  name: 'Priya Raman', email: 'Priya@Visitor.test', phone: '+91 98765 43210', business: 'Priya Textiles', is_customer: 'no',
  topic: "Can't log in", description: 'The login page says my password is wrong.\nI changed it yesterday.', consent: 'true',
};
let app, models, runAsSystem, notify, resetLimits;
let whatsapps = 0;
const realPost = axios.post;

test.before(async () => {
  Object.assign(process.env, {
    NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'on', EMAIL_DELIVERY: 'memory', MFA_ENFORCED: 'false',
    SUPPORT_EMAIL: 'support@nera.test', SUPPORT_FILES_DIR: filesDir, NERA_SITE_URL: 'https://site.test', MEDIA_SERVER_URL: '',
    PLATFORM_WA_PHONE_NUMBER_ID: '111', PLATFORM_WA_TOKEN: 'token',
  });
  await startTestDb();
  models = require('../models');
  ({ runAsSystem } = require('../services/tenantContext'));
  notify = require('../services/notify');
  ({ resetLimits } = require('../routes/publicSupport'));
  ({ app } = require('../server'));
  axios.post = async () => { whatsapps += 1; return { data: { messages: [{ id: 'wamid.1' }] } }; };
});
test.after(async () => {
  axios.post = realPost;
  await stopTestDb();
  fs.rmSync(filesDir, { recursive: true, force: true });
});
test.beforeEach(async () => {
  await clearCollections();
  notify.clearOutbox();
  resetLimits();
  whatsapps = 0;
  process.env.EMAIL_DELIVERY = 'memory';
});

const submit = (fields = {}, { file, ip = '10.0.0.1' } = {}) => {
  const req = request(app).post('/api/public/support').set('X-Forwarded-For', ip);
  for (const [key, value] of Object.entries({ ...FORM, ...fields })) if (value !== undefined) req.field(key, value);
  if (file) req.attach('screenshot', file, 'screen.png');
  return req;
};
const db = (fn) => runAsSystem(fn, 'test');
const tickets = () => db(() => models.Tickets.find({}, { _id: 0 }).sort({ id: 1 }).lean());
async function staff() {
  const user = (await db(() => models.Users.create({ tenant_id: null, is_platform_staff: true, staff_role: 'founder', role: 'founder', email: 'founder@nera.test', name: 'Staff', password_hash: hash, is_active: true }))).toObject();
  return { Authorization: `Bearer ${makeToken(user, { mfa: true })}` };
}
async function workspace(id, email) {
  return db(async () => {
    await models.Tenants.create({ id, name: `Shop ${id}`, status: 'active' });
    const owner = (await models.Users.create({ tenant_id: id, role: 'owner', email, name: 'Owner', phone: '9000000001', password_hash: hash, is_active: true })).toObject();
    await models.Tenants.updateOne({ id }, { $set: { owner_user_id: owner.id } });
    return { Authorization: `Bearer ${makeToken(owner)}` };
  });
}
async function mails(count) {
  for (let i = 0; i < 100 && notify.outbox().length < count; i += 1) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 60));
  assert.strictEqual(notify.outbox().length, count, `${notify.outbox().map((m) => m.subject)}`);
  return notify.outbox();
}

test('creates a website ticket with type, contact, file and a copy by email', async () => {
  const res = await submit({}, { file: PNG });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  const [ticket] = await tickets();
  assert.strictEqual(res.body.ticket_no, ticket.ticket_no);
  assert.deepStrictEqual([ticket.channel, ticket.type, ticket.status, ticket.tenant_id], ['website', 'account', 'open', null]);
  assert.strictEqual(ticket.subject, "Can't log in: The login page says my password is wrong. I changed it yeste");
  assert.deepStrictEqual(ticket.contact, { name: 'Priya Raman', email: 'priya@visitor.test', phone: '919876543210', business: 'Priya Textiles', isCustomer: false });

  const [mail] = await mails(1);
  assert.strictEqual(mail.to, 'priya@visitor.test');
  assert.strictEqual(mail.subject, `[#${ticket.ticket_no}] We received your request #${ticket.ticket_no}`);
  assert.match(mail.text, /I changed it yesterday\./);
  assert.match(mail.text, /https:\/\/site\.test\/customer-support/);

  const admin = await staff();
  const detail = (await request(app).get(`/api/admin/support/tickets/${ticket.id}`).set(admin)).body;
  assert.strictEqual(detail.tenant, null);
  assert.strictEqual(detail.ticket.contact.email, 'priya@visitor.test');
  assert.strictEqual(detail.messages[0].author_name, 'Priya Raman');
  const [file] = detail.messages[0].attachments;
  const download = await request(app).get(`/api/admin/support/tickets/${ticket.id}/files/${file.id}`).set(admin);
  assert.ok(PNG.equals(download.body));
  assert.strictEqual(whatsapps, 0);
});

test('every topic maps to its ticket type', async () => {
  const types = { "Can't log in": 'account', 'Billing / payment': 'billing', 'WhatsApp connection': 'whatsapp', 'Templates / campaigns': 'technical', 'Sales / pricing question': 'sales', Other: 'other' };
  for (const [topic, type] of Object.entries(types)) {
    resetLimits();
    const res = await submit({ topic });
    assert.strictEqual((await db(() => models.Tickets.findOne({ ticket_no: res.body.ticket_no }).lean())).type, type);
  }
});

test('the email of an existing user puts the ticket in their workspace', async () => {
  const owner = await workspace(1, 'Owner@Shop.test');
  const other = await workspace(2, 'two@shop.test');
  await submit({ email: 'owner@shop.test', is_customer: 'yes' });
  const [ticket] = await tickets();
  assert.strictEqual(ticket.tenant_id, 1);
  const own = await request(app).get('/api/support/tickets').set(owner);
  assert.strictEqual(own.body.total, 1);
  assert.strictEqual((await request(app).get('/api/support/tickets').set(other)).body.total, 0);
  const detail = (await request(app).get(`/api/admin/support/tickets/${ticket.id}`).set(await staff())).body;
  assert.strictEqual(detail.tenant.name, 'Shop 1');
  assert.strictEqual(detail.ticket.contact.isCustomer, true);
  await mails(1);
  assert.strictEqual(whatsapps, 0);
});

test('a ticket without a workspace is never shown to a customer', async () => {
  const owner = await workspace(1, 'owner@shop.test');
  await submit();
  const [ticket] = await tickets();
  assert.strictEqual((await request(app).get('/api/support/tickets').set(owner)).body.total, 0);
  assert.strictEqual((await request(app).get(`/api/support/tickets/${ticket.id}`).set(owner)).status, 404);
});

test('wrong fields: 400 with a message per field and no ticket', async () => {
  for (const email of [undefined, '', 'priya', 'a@b', 'a@b.test,c@d.test']) {
    resetLimits();
    const res = await submit({ email });
    assert.strictEqual(res.status, 400);
    assert.deepStrictEqual(res.body.fields, { email: 'Enter a valid email so we can reply.' });
  }
  resetLimits();
  const all = await request(app).post('/api/public/support').field('phone', '12');
  assert.deepStrictEqual(Object.keys(all.body.fields).sort(), ['consent', 'description', 'email', 'is_customer', 'name', 'phone', 'topic']);
  const text = await submit({}, { file: Buffer.from('not a picture at all') });
  assert.deepStrictEqual(Object.keys(text.body.fields), ['screenshot']);
  const big = await submit({}, { file: Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]) });
  assert.deepStrictEqual(Object.keys(big.body.fields), ['screenshot']);
  assert.strictEqual((await submit({ phone: '+91 ', business: '' })).status, 200);
  assert.strictEqual((await tickets()).length, 1);
});

test('limits: 5 in 15 minutes per connection, 3 a day per email', async () => {
  for (let i = 0; i < 5; i += 1) assert.strictEqual((await submit({ email: `p${i}@visitor.test` })).status, 200);
  assert.strictEqual((await submit({ email: 'p9@visitor.test' })).status, 429);
  for (let i = 0; i < 3; i += 1) assert.strictEqual((await submit({}, { ip: `10.0.1.${i}` })).status, 200);
  assert.strictEqual((await submit({ email: 'PRIYA@visitor.test' }, { ip: '10.0.1.9' })).status, 429);
  assert.strictEqual((await tickets()).length, 8);
});

test('honeypot: looks like a success, creates nothing', async () => {
  const res = await submit({ website: 'https://spam.test' });
  assert.strictEqual(res.status, 200);
  assert.match(res.body.ticket_no, /^GN-\d{4}$/);
  assert.strictEqual((await tickets()).length, 0);
  await mails(0);
});

test('reply, status mails go to the form email; notes send nothing; no WhatsApp', async () => {
  await workspace(1, 'priya@visitor.test'); // a matched workspace changes nothing here
  await submit();
  const [ticket] = await tickets();
  await mails(1);
  notify.clearOutbox();
  const admin = await staff();
  const send = () => request(app).post(`/api/admin/support/tickets/${ticket.id}/messages`).set(admin);
  const patch = (status) => request(app).patch(`/api/admin/support/tickets/${ticket.id}`).set(admin).send({ status });

  assert.strictEqual((await send().send({ body: 'Secret note', internal: true })).status, 201);
  await mails(0);

  assert.strictEqual((await send().field('body', 'Please reset your password.').attach('attachments', PNG, 'steps.png')).status, 201);
  const [reply] = await mails(1);
  assert.strictEqual(reply.to, 'priya@visitor.test');
  assert.ok(reply.subject.includes(`[#${ticket.ticket_no}]`));
  assert.match(reply.text, /Please reset your password\./);
  assert.ok(!reply.text.includes('Secret note'));
  assert.strictEqual(reply.attachments[0].filename, 'steps.png');
  assert.ok(PNG.equals(reply.attachments[0].content));

  notify.clearOutbox();
  await patch('in_progress');
  await mails(1);
  await patch('open');
  await patch('in_progress');
  const [working] = await mails(1);
  assert.match(working.subject, new RegExp(`Our team is working on #${ticket.ticket_no}`));
  await patch('resolved');
  const resolved = (await mails(2))[1];
  assert.match(resolved.subject, new RegExp(`#${ticket.ticket_no} is resolved`));
  assert.match(resolved.text, /Not fixed\? Reply on the support page with your ticket number\./);
  assert.strictEqual(whatsapps, 0);
});

test('a failed email is recorded on the ticket and the form still succeeds', async () => {
  const env = { ...process.env };
  Object.assign(process.env, { EMAIL_DELIVERY: 'unconfigured', NODE_ENV: 'production' });
  for (const key of ['NERA_SMTP_HOST', 'EMAIL_HOST', 'NERA_SMTP_USER', 'EMAIL_USER']) process.env[key] = '';
  try {
    const res = await submit();
    assert.strictEqual(res.status, 200);
    let row;
    for (let i = 0; i < 100 && row?.status !== 'failed'; i += 1) {
      await new Promise((r) => setTimeout(r, 20));
      [row] = (await tickets())[0].notifications;
    }
    assert.deepStrictEqual([row.channel, row.event, row.status], ['email', 'created', 'failed']);
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
    Object.assign(process.env, env);
  }
});

test('admin list: channel filter, search by contact, chart count', async () => {
  const owner = await workspace(1, 'owner@shop.test');
  await request(app).post('/api/support/tickets').set(owner).send({ subject: 'From the panel', type: 'billing', description: 'x' });
  await submit();
  const admin = await staff();
  const list = (query) => request(app).get('/api/admin/support/tickets').query(query).set(admin).then((r) => r.body.tickets);
  const website = await list({ channel: 'website' });
  assert.deepStrictEqual(website.map((t) => [t.channel, t.customer]), [['website', 'Priya Raman']]);
  assert.strictEqual((await list({ channel: 'mail' })).length, 1);
  assert.strictEqual((await list({ search: 'priya@visitor' })).length, 1);
  assert.strictEqual((await list({ sort: 'customer', order: 'asc' })).length, 2);
  const stats = (await request(app).get('/api/admin/support/stats').query({ range: 'all' }).set(admin)).body;
  assert.deepStrictEqual(stats.channels.find((c) => c.channel === 'website'), { channel: 'website', count: 1 });
});
