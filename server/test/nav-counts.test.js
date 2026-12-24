/** Sidebar numbers and dots of both panels. Real server.js app on an in-memory MongoDB. */
const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { startTestDb, stopTestDb, makeToken } = require('./setup');

let app;
test.before(async () => {
  Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory' });
  await startTestDb();
  ({ app } = require('../server'));
});
test.after(stopTestDb);

test('Sidebar counts', async (t) => {
  const m = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const sys = (fn) => runAsSystem(fn, 'test');
  const user = async (tenant, data) => makeToken((await (tenant ? runAsTenant(tenant, () => m.Users.create({ is_active: true, token_version: 0, ...data })) : sys(() => m.Users.create({ tenant_id: null, is_platform_staff: true, is_active: true, token_version: 0, ...data })))).toObject(), { mfa: true });
  for (const [id, extra] of [[1, {}], [2, {}], [3, { workspace_type: 'api_only' }]]) await sys(() => m.Tenants.create({ id, name: `T${id}`, status: 'active', ...extra }));
  const founder = await user(null, { staff_role: 'founder', email: 'f@n.test' });
  const support = await user(null, { staff_role: 'support', email: 's@n.test' });
  const owner1 = await user(1, { role: 'owner', email: 'o1@n.test' });
  const owner2 = await user(2, { role: 'owner', email: 'o2@n.test' });
  const apiOwner = await user(3, { role: 'owner', email: 'o3@n.test' });
  const staff1 = await user(1, { role: 'staff', email: 's1@n.test', sections: ['templates'] });
  const get = async (token, base = '/api') => {
    const res = await request(app).get(`${base}/nav/counts`).set('Authorization', `Bearer ${token}`);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual(res.headers['cache-control'], 'no-store');
    return res.body;
  };
  const seen = (token, page, base = '/api') => request(app).post(`${base}/nav/seen`).set('Authorization', `Bearer ${token}`).send({ page });
  const later = () => new Date(Date.now() + 5);

  await t.test('admin: numbers, new waitlist sign-ups and payments', async () => {
    await sys(() => m.WaitlistSignups.create({ name: 'Old', phone: '1', created_at: new Date(Date.now() - 1000) }));
    assert.deepStrictEqual(await get(founder, '/api/admin'), { counts: { inbox: 0, support: 0 }, dots: { waitlist: false, payments: false } }, 'nothing old is new');
    await sys(() => m.PlatformWaContacts.create({ wa_id: '911', unread_count: 4 }));
    await sys(() => m.PlatformWaContacts.create({ wa_id: '912', unread_count: 0 }));
    await sys(() => m.WaitlistSignups.create({ name: 'New', phone: '2', created_at: later() }));
    await runAsTenant(1, () => m.BillingOrders.create({ purpose: 'subscription', razorpay_order_id: 'a', status: 'created' }));
    assert.deepStrictEqual(await get(founder, '/api/admin'), { counts: { inbox: 1, support: 0 }, dots: { waitlist: true, payments: false } }, 'an unpaid order is not a payment');
    await runAsTenant(1, () => m.BillingOrders.updateOne({ razorpay_order_id: 'a' }, { $set: { status: 'fulfilled', fulfilled_at: later() } }));
    assert.strictEqual((await get(founder, '/api/admin')).dots.payments, true);
    await new Promise((r) => setTimeout(r, 15));
    assert.strictEqual((await seen(founder, 'payments', '/api/admin')).status, 200);
    assert.deepStrictEqual((await get(founder, '/api/admin')).dots, { waitlist: true, payments: false });
  });

  await t.test('only pages the person may open', async () => {
    const answer = await get(support, '/api/admin');
    assert.ok(!('payments' in answer.dots) && !('inbox' in answer.counts), JSON.stringify(answer));
    assert.strictEqual((await seen(support, 'payments', '/api/admin')).status, 400);
    for (const page of ['nope', '__proto__', 'constructor', 'inbox', { $gt: '' }, null]) assert.strictEqual((await seen(founder, page, '/api/admin')).status, 400, String(page));
    assert.strictEqual((await request(app).get('/api/admin/nav/counts').set('Authorization', `Bearer ${owner1}`)).status, 403);
    assert.strictEqual((await request(app).get('/api/nav/counts').set('Authorization', `Bearer ${founder}`)).status, 403);
    assert.strictEqual((await request(app).get('/api/nav/counts')).status, 401);
    assert.deepStrictEqual(await get(staff1), { counts: {}, dots: { templates: false } });
    assert.deepStrictEqual(await get(apiOwner), { counts: {}, dots: { templates: false } }, 'API-only: no chats, no tasks');
  });

  await t.test('customer: chats, tasks and templates of their own workspace only', async () => {
    assert.deepStrictEqual(await get(owner1), { counts: { tasks: 0, inbox: 0 }, dots: { templates: false } });
    await get(owner2);
    await runAsTenant(1, async () => {
      const a = await m.Leads.create({ name: 'A', phone: '+91 98765 43210' });
      const b = await m.Leads.create({ name: 'B', phone: '9000000001' });
      await m.Conversations.create({ lead_id: a.id, unread_count: 3 });
      await m.Conversations.create({ lead_id: null, phone: '919876543210', unread_count: 1 }); // the same person
      await m.Conversations.create({ lead_id: null, phone: '919000000001', unread_count: 1 });
      await m.Conversations.create({ lead_id: 99999, unread_count: 5 }); // its lead is gone: not in the chat list
      await m.SalesTasks.create({ lead_id: b.id, task_type: 'call', unread: true, status: 'pending' });
      await m.Templates.create({ name: 'x', client_id: 1, status: 'approved', approved_at: later() });
    });
    assert.deepStrictEqual(await get(owner1), { counts: { tasks: 1, inbox: 2 }, dots: { templates: true } });
    assert.deepStrictEqual(await get(owner2), { counts: { tasks: 0, inbox: 0 }, dots: { templates: false } }, 'the other workspace sees nothing');
    await new Promise((r) => setTimeout(r, 15));
    await seen(owner1, 'templates');
    assert.strictEqual((await get(owner1)).dots.templates, false);
    assert.strictEqual((await get(staff1)).dots.templates, true, 'kept per person');
    // Made on the Meta side: only for the workspace that owns the account.
    await runAsTenant(2, () => m.Clients.create({ name: 'C2', wa_business_id: 'waba2' }));
    await sys(() => m.MetaWhatsappTemplates.create({ template_id: 't9', waba_id: 'waba2', status: 'REJECTED', reviewed_at: later() }));
    assert.strictEqual((await get(owner2)).dots.templates, true);
    assert.strictEqual((await get(owner1)).dots.templates, false);
  });
});
