/**
 * Support ticket notifications: which event goes out on which channel, once
 * each, from Getnera's own number, and never failing the request.
 */
const test = require('node:test');
const assert = require('node:assert');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

const SENDER = 90; // Getnera's own workspace
let app, models, runAsSystem, runAsTenant, notify, supportNotify;
let sends = [];
let refuse = null;
const realPost = axios.post;

test.before(async () => {
  Object.assign(process.env, {
    NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory', MFA_ENFORCED: 'false',
    NERA_APP_URL: 'https://app.nera.test', MEDIA_SERVER_URL: '',
    SUPPORT_WA_TPL_RAISED: '', SUPPORT_WA_TPL_RESOLVED: '', SUPPORT_WA_TPL_LANG: '',
  });
  await startTestDb();
  models = require('../models');
  ({ runAsSystem, runAsTenant } = require('../services/tenantContext'));
  notify = require('../services/notify');
  supportNotify = require('../services/supportNotify');
  ({ app } = require('../server'));
  axios.post = async (url, body, config) => {
    sends.push({ url, body, token: config.headers.Authorization });
    if (refuse) throw Object.assign(new Error('Request failed'), { response: { status: 400, data: { error: { code: refuse } } } });
    return { data: { messages: [{ id: `wamid.${sends.length}` }] } };
  };
});
test.after(async () => {
  axios.post = realPost;
  await stopTestDb();
});

const hash = bcrypt.hashSync('Original-Pass-1', 4);
let shop, admin;
test.beforeEach(async () => {
  await clearCollections();
  notify.clearOutbox();
  sends = [];
  refuse = null;
  process.env.SUPPORT_WA_TENANT_ID = String(SENDER);
  await runAsSystem(async () => {
    await models.Tenants.create([{ id: SENDER, name: 'Getnera' }, { id: 1, name: 'Shop' }]);
    const owner = (await models.Users.create({ tenant_id: 1, role: 'owner', email: 'owner@shop.test', name: 'Asha Rao', phone: '98765 43210', password_hash: hash, is_active: true })).toObject();
    await models.Tenants.updateOne({ id: 1 }, { $set: { owner_user_id: owner.id } });
    const member = (await models.Users.create({ tenant_id: 1, role: 'admin', email: 'member@shop.test', name: '', password_hash: hash, is_active: true })).toObject();
    const founder = (await models.Users.create({ tenant_id: null, is_platform_staff: true, staff_role: 'founder', role: 'founder', email: 'f@nera.test', name: 'F', password_hash: hash, is_active: true })).toObject();
    const bearer = (user, opts) => ({ Authorization: `Bearer ${makeToken(user, opts)}` });
    shop = { owner, headers: bearer(owner), member, memberHeaders: bearer(member) };
    admin = { headers: bearer(founder, { mfa: true }) };
  }, 'test');
  await runAsTenant(SENDER, () => models.Clients.create({ name: 'Getnera', phone_number_id: 'PN-NERA', wa_access_token: 'nera-token', whatsapp_status: 'verified' }));
});

const create = async (headers = shop.headers) => {
  const res = await request(app).post('/api/support/tickets').set(headers).send({ subject: 'Help', type: 'other', description: 'Please' });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  return res.body.ticket;
};
const setStatus = async (id, status) => assert.strictEqual((await request(app).patch(`/api/admin/support/tickets/${id}`).set(admin.headers).send({ status })).status, 200);
const adminReply = async (id, body) => assert.strictEqual((await request(app).post(`/api/admin/support/tickets/${id}/messages`).set(admin.headers).send(body)).status, 201);
const timeline = async (id) => (await request(app).get(`/api/admin/support/tickets/${id}`).set(admin.headers)).body.notifications;
// Sends happen after the answer: wait until `count` attempts are finished, then a little more for extras.
async function settled(id, count) {
  let rows = [];
  for (let i = 0; i < 100; i += 1) {
    rows = await timeline(id);
    if (rows.length >= count && rows.every((r) => r.status !== 'sending')) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  await new Promise((r) => setTimeout(r, 80));
  rows = await timeline(id);
  assert.strictEqual(rows.length, count, JSON.stringify(rows));
  return rows;
}
const short = (rows) => rows.map((r) => `${r.event}/${r.channel}/${r.status}`).sort();

test('created: email and WhatsApp from Getnera\'s own number', async () => {
  const ticket = await create();
  const rows = await settled(ticket.id, 2);
  assert.deepStrictEqual(short(rows), ['created/email/sent', 'created/whatsapp/sent']);
  assert.strictEqual(notify.outbox().length, 1);
  assert.strictEqual(sends.length, 1);
  assert.match(sends[0].url, /\/PN-NERA\/messages$/);
  assert.strictEqual(sends[0].token, 'Bearer nera-token');
  assert.deepStrictEqual([sends[0].body.to, sends[0].body.template], ['919876543210', {
    name: 'support_ticket_raised', language: { code: 'en' },
    components: [
      { type: 'body', parameters: [{ type: 'text', text: 'Asha' }, { type: 'text', text: ticket.ticket_no }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: ticket.ticket_no }] },
    ],
  }]);
  const wa = rows.find((r) => r.channel === 'whatsapp');
  assert.strictEqual(wa.messageId, 'wamid.1');
  assert.ok(wa.sentAt);
  // Staff only.
  const own = await request(app).get(`/api/support/tickets/${ticket.id}`).set(shop.headers);
  assert.ok(!JSON.stringify(own.body).includes('wamid'));
});

test('in progress: email only, and only the first time', async () => {
  const ticket = await create();
  await settled(ticket.id, 2);
  await setStatus(ticket.id, 'in_progress');
  await settled(ticket.id, 3);
  await setStatus(ticket.id, 'open');
  await setStatus(ticket.id, 'in_progress');
  assert.deepStrictEqual(short(await settled(ticket.id, 3)), ['created/email/sent', 'created/whatsapp/sent', 'in_progress/email/sent']);
  assert.ok(notify.outbox()[1].text.includes(`Our team is working on your ticket #${ticket.ticket_no}`));
  assert.deepStrictEqual([notify.outbox().length, sends.length], [2, 1]);
});

test('resolved: email and WhatsApp, once per resolve', async () => {
  const ticket = await create();
  await settled(ticket.id, 2);
  await Promise.all([setStatus(ticket.id, 'resolved'), setStatus(ticket.id, 'resolved')]);
  await settled(ticket.id, 4);
  assert.strictEqual(sends[1].body.template.name, 'support_ticket_resolved');
  await request(app).post(`/api/support/tickets/${ticket.id}/messages`).set(shop.headers).send({ body: 'Still broken' });
  await setStatus(ticket.id, 'resolved');
  await settled(ticket.id, 6);
  assert.deepStrictEqual([notify.outbox().length, sends.length], [3, 3]);
});

test('admin reply: email only; internal note: nothing', async () => {
  const ticket = await create();
  await settled(ticket.id, 2);
  await adminReply(ticket.id, { body: 'secret note', internal: true });
  await settled(ticket.id, 2);
  await adminReply(ticket.id, { body: 'First answer' });
  await adminReply(ticket.id, { body: 'Second answer' });
  assert.strictEqual((await settled(ticket.id, 4)).filter((r) => r.event === 'reply' && r.channel === 'email').length, 2);
  assert.deepStrictEqual([notify.outbox().length, sends.length], [3, 1]);
});

test('the same event twice sends once', async () => {
  const ticket = await create();
  await settled(ticket.id, 2);
  const row = await runAsSystem(() => models.Tickets.findOne({ id: ticket.id }, { _id: 0 }).lean(), 'test');
  await Promise.all([1, 2, 3].map(() => supportNotify.ticketEvent(row, 'created')));
  await Promise.all([1, 2, 3].map(() => supportNotify.ticketEvent(row, 'resolved', { key: 'resolved:1' })));
  await settled(ticket.id, 4);
  assert.deepStrictEqual([notify.outbox().length, sends.length], [2, 2]);
});

test('a WhatsApp or email failure never fails the request and is recorded', async () => {
  refuse = 132001;
  const ticket = await create();
  const wa = (await settled(ticket.id, 2)).find((r) => r.channel === 'whatsapp');
  assert.strictEqual(wa.status, 'failed');
  assert.match(wa.error, /132001/);
  assert.strictEqual(notify.outbox().length, 1, 'the email still goes out');

  const original = notify.supportTicketEmail;
  notify.supportTicketEmail = async () => { throw new Error('smtp down'); };
  try {
    await setStatus(ticket.id, 'resolved');
    assert.deepStrictEqual(short(await settled(ticket.id, 4)).slice(2), ['resolved/email/failed', 'resolved/whatsapp/failed']);
  } finally {
    notify.supportTicketEmail = original;
  }
});

test('phone: the creator\'s, else the owner\'s; none, no workspace set or switched off: skipped', async () => {
  const one = await create(shop.memberHeaders); // no phone of their own
  await settled(one.id, 2);
  assert.strictEqual(sends[0].body.to, '919876543210');
  await runAsSystem(() => models.Users.updateOne({ id: shop.member.id }, { $set: { phone: '+971 50 123 4567' } }), 'test');
  await settled((await create(shop.memberHeaders)).id, 2);
  assert.strictEqual(sends[1].body.to, '971501234567');
  assert.strictEqual(sends[1].body.template.components[0].parameters[0].text, 'there');

  const skippedWith = async (pattern) => {
    const wa = (await settled((await create()).id, 2)).find((r) => r.channel === 'whatsapp');
    assert.strictEqual(wa.status, 'skipped');
    assert.match(wa.error, pattern);
    assert.strictEqual(sends.length, 2);
  };
  const setting = (value) => request(app).patch('/api/tenant/settings').set(shop.headers).send({ support_whatsapp: value });
  assert.strictEqual((await request(app).get('/api/tenant').set(shop.headers)).body.tenant.support_whatsapp, true);
  assert.strictEqual((await setting('no')).status, 400);
  assert.strictEqual((await setting(false)).status, 200);
  assert.strictEqual((await request(app).get('/api/tenant').set(shop.headers)).body.tenant.support_whatsapp, false);
  await skippedWith(/switched off/);
  await setting(true);
  process.env.SUPPORT_WA_TENANT_ID = '';
  await skippedWith(/not set up/);
  process.env.SUPPORT_WA_TENANT_ID = String(SENDER);
  await runAsSystem(() => models.Users.updateMany({}, { $unset: { phone: '' } }), 'test');
  await skippedWith(/No phone/);
});

test('no support workspace set: the platform number sends, and the chat shows it', async () => {
  process.env.SUPPORT_WA_TENANT_ID = '';
  Object.assign(process.env, { PLATFORM_WA_PHONE_NUMBER_ID: 'PN-PLATFORM', PLATFORM_WA_ACCESS_TOKEN: 'platform-token', PLATFORM_WA_BUSINESS_ACCOUNT_ID: 'WABA-P' });
  try {
    const template = (name, status) => ({
      waba_id: 'WABA-P', name, language: 'en', status, category: 'UTILITY',
      components: [
        { type: 'BODY', text: 'Hi {{1}}, your support ticket #{{2}}.' },
        { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'View ticket', url: 'https://app.nera.test/support/tickets/{{1}}' }] },
      ],
    });
    await runAsSystem(() => models.MetaWhatsappTemplates.create([template('support_ticket_raised', 'APPROVED'), template('support_ticket_resolved', 'PAUSED')]), 'test');
    const ticket = await create();
    const wa = (await settled(ticket.id, 2)).find((r) => r.channel === 'whatsapp');
    assert.deepStrictEqual([wa.status, wa.messageId], ['sent', 'wamid.1']);
    assert.match(sends[0].url, /\/PN-PLATFORM\/messages$/);
    assert.strictEqual(sends[0].token, 'Bearer platform-token');
    assert.deepStrictEqual([sends[0].body.to, sends[0].body.template], ['919876543210', {
      name: 'support_ticket_raised', language: { code: 'en' },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: 'Asha' }, { type: 'text', text: ticket.ticket_no }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: ticket.ticket_no }] },
      ],
    }]);
    const [message] = await runAsSystem(() => models.PlatformWaMessages.find({}).lean(), 'test');
    assert.ok(message.text.includes(ticket.ticket_no));

    await setStatus(ticket.id, 'resolved'); // its template is not approved: recorded, nothing sent
    const failed = (await settled(ticket.id, 4)).find((r) => r.event === 'resolved' && r.channel === 'whatsapp');
    assert.strictEqual(failed.status, 'failed');
    assert.strictEqual(sends.length, 1);
  } finally {
    for (const key of ['PLATFORM_WA_PHONE_NUMBER_ID', 'PLATFORM_WA_ACCESS_TOKEN', 'PLATFORM_WA_BUSINESS_ACCOUNT_ID']) delete process.env[key];
  }
});

test('a person saves their own WhatsApp number, and the next ticket uses it', async () => {
  const phone = (method, body) => request(app)[method]('/api/support/phone').set(shop.memberHeaders).send(body);
  assert.deepStrictEqual((await phone('get')).body, { phone: '919876543210', own: null, enabled: true });
  for (const bad of ['12345', 'call me', '98765 43210 ext 5 99', { a: 1 }]) assert.strictEqual((await phone('post', { phone: bad })).status, 400, JSON.stringify(bad));
  assert.strictEqual((await phone('post', {})).status, 400);
  assert.deepStrictEqual((await phone('post', { phone: ' 91234 56789 ' })).body, { phone: '919123456789', own: '919123456789', enabled: true });
  const owner = await runAsSystem(() => models.Users.findOne({ id: shop.owner.id }).lean(), 'test');
  assert.strictEqual(owner.phone, '98765 43210', 'only their own');
  await settled((await create(shop.memberHeaders)).id, 2);
  assert.strictEqual(sends[0].body.to, '919123456789');
  assert.deepStrictEqual((await phone('post', { phone: '' })).body, { phone: '919876543210', own: null, enabled: true });
  assert.strictEqual((await request(app).get('/api/support/phone')).status, 401);
});

test('no personal number: the workspace\'s connected number gets the update', async () => {
  await runAsSystem(() => models.Users.updateMany({}, { $unset: { phone: '' } }), 'test');
  await runAsTenant(1, () => models.Clients.create([
    { name: 'Shop', phone_number_id: 'PN-1', whatsapp_number: '917826990000', whatsapp_status: 'verified' },
  ]));
  assert.deepStrictEqual((await request(app).get('/api/support/phone').set(shop.headers)).body, { phone: '917826990000', own: null, enabled: true });
  await settled((await create()).id, 2);
  assert.deepStrictEqual([sends[0].body.to, sends[0].body.template.components[0].parameters[0].text], ['917826990000', 'Asha']);
});

test('numbers become E.164 digits', () => {
  for (const [input, out] of [['98765 43210', '919876543210'], ['09876543210', '919876543210'], ['+91-98765-43210', '919876543210'], ['0091 9876543210', '919876543210'], ['12345', null], ['', null], [null, null]]) {
    assert.strictEqual(supportNotify.toE164(input), out, String(input));
  }
});
