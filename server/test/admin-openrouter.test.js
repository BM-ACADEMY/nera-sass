const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { startTestDb, stopTestDb, makeToken } = require('./setup');

test('Founder OpenRouter usage separates provider spend and workspace estimates', async t => {
  Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', MFA_ENFORCED: 'false', AUTH_RATE_LIMIT: 'off' });
  await startTestDb();
  t.after(stopTestDb);
  const { app } = require('../server');
  const { Users, Tenants, AiReplyLogs } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const staff = role => runAsSystem(async () => makeToken((await Users.create({
    name: role, email: role + '@example.test', staff_role: role, is_platform_staff: true,
    tenant_id: null, is_active: true, token_version: 0, password_hash: 'x',
  })).toObject()), 'test');
  const founder = await staff('founder');
  const ops = await staff('ops');
  const get = (token, days) => request(app).get('/api/admin/usages/openrouter?days=' + days).set('Authorization', 'Bearer ' + token);
  process.env.OPENROUTER_API_KEY = 'mock-production';
  process.env.OPENROUTER_MANAGEMENT_KEY = 'mock-management';
  delete process.env.OPENROUTER_INR_PER_USD;
  const upstream = t.mock.method(global, 'fetch', async (url, options) => {
    if (url.includes('frankfurter.dev')) {
      assert.equal(options.headers, undefined);
      return { ok: true, json: async () => ({ date: '2026-12-14', rate: 92.25, base: 'USD', quote: 'INR' }) };
    }
    const key = url.endsWith('/key');
    assert.equal(options.headers.Authorization, 'Bearer mock-' + (key ? 'production' : 'management'));
    return { ok: true, json: async () => ({ data: key
      ? { usage_daily: 0, usage_monthly: 0.28, label: 'mock-production' }
      : { total_credits: 10, total_usage: 8 } }) };
  });
  assert.equal((await get(ops, 7)).status, 403);
  assert.equal((await get(founder, 365)).status, 400);
  assert.equal(upstream.mock.callCount(), 0);
  await runAsSystem(() => Tenants.create({ id: 1, name: 'Example', status: 'active' }), 'test');
  await runAsTenant(1, async () => {
    await AiReplyLogs.create({ message_id: 1, model: 'test-model', status: 'sent', total_tokens: 200, cost_usd: 0.01 });
    await AiReplyLogs.create({ message_id: 2, model: 'test-model', status: 'failed', cost_usd: null });
    await AiReplyLogs.create({ message_id: 3, status: 'sent', created_at: new Date(Date.now() - 10 * 86400000) });
  });
  const res = await get(founder, 7);
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.inrPerUsd, 92.25);
  assert.equal(res.body.series[0].sent, 1);
  assert.equal(res.body.series[0].cost, 0.01);
  assert.match(res.body.series[0].period, /^\d{4}-\d{2}-\d{2}$/);
  const hourly = await get(founder, 1);
  assert.match(hourly.body.series[0].period, / \d{2}:00$/);
  assert.equal(res.body.usage.balance, 2);
  assert.equal(res.body.usage.today, 0);
  assert.equal(res.body.usage.month, 0.28);
  assert.deepEqual(res.body.workspaces, [{ name: 'Example', sent: 1, tokens: 200, cost: 0.01, unknown: 0 }]);
  assert.equal(res.body.models[0].name, 'test-model');
  assert.doesNotMatch(res.text, /mock-production|mock-management/);
  delete process.env.OPENROUTER_MANAGEMENT_KEY;
  upstream.mock.mockImplementation(async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer mock-production');
    return { ok: true, json: async () => ({ data: url.endsWith('/credits')
      ? { total_credits: 10, total_usage: 1.37 }
      : { limit: 2, limit_remaining: 1.71 } }) };
  });
  const direct = await get(founder, 7);
  assert.equal(direct.body.usage.balance, 8.63);
  assert.equal(direct.body.usage.remaining, 1.71);
  assert.equal(direct.body.usage.limit, 2);
  upstream.mock.mockImplementation(async () => ({ status: 401, ok: false }));
  const denied = await get(founder, 30);
  assert.equal(denied.body.usage.status, 'denied');
  assert.equal(denied.body.usage.balance, null);
  assert.equal(denied.body.workspaces[0].sent, 2);
  assert.equal(denied.body.workspaces[0].unknown, 1);
});
