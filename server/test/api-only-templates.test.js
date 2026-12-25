/**
 * API-only workspaces may create, edit and submit AUTHENTICATION templates
 * only (workspaceType.API_ONLY_TEMPLATE_CATEGORIES), on both template
 * routes. Full workspaces are unchanged. Meta is stubbed.
 */
const test = require('node:test');
const assert = require('node:assert');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startTestDb, stopTestDb, clearCollections, makeToken } = require('./setup');

let app;
const calls = [];
const realPost = axios.post;
const realDelete = axios.delete;
test.before(async () => {
  Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', AUTH_RATE_LIMIT: 'off', EMAIL_DELIVERY: 'memory', MFA_ENFORCED: 'false' });
  await startTestDb();
  ({ app } = require('../server'));
  axios.delete = async () => ({ data: { success: true } });
  axios.post = async (url, body) => { calls.push({ url, body }); return { data: { id: `M${calls.length}`, success: true, status: 'PENDING' } }; };
});
test.after(async () => { axios.post = realPost; axios.delete = realDelete; await stopTestDb(); });
test.beforeEach(async () => { await clearCollections(); calls.length = 0; });

test('Template categories of an API-only workspace', async (t) => {
  const { Users, Tenants, Clients, Templates, MetaWhatsappTemplates } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { encryptToken } = require('../services/clientSecrets');
  const sys = (fn) => runAsSystem(fn, 'test');

  async function seed(type) {
    await sys(() => Tenants.create({ id: 1, name: 'Shop', status: 'active', workspace_type: type }));
    const owner = await sys(() => Users.create({ tenant_id: 1, role: 'owner', email: 'o@shop.test', name: 'O', password_hash: bcrypt.hashSync('Original-Pass-1', 4), is_active: true, token_version: 0 }));
    const brand = await runAsTenant(1, () => Clients.create({ name: 'Shop', phone_number_id: 'P1', wa_business_id: 'W1', ...encryptToken('dummy') }));
    const meta = (id, category) => ({ template_id: id, waba_id: 'W1', name: `t_${id.toLowerCase()}`, language: 'en', status: 'APPROVED', category, components: [{ type: 'BODY', text: 'Hello there' }] });
    await sys(() => MetaWhatsappTemplates.create([meta('MK', 'MARKETING'), meta('UT', 'UTILITY')]));
    const local = await runAsTenant(1, () => Templates.create([
      { name: 'old_offer', category: 'MARKETING', language: 'en', body: 'Sale', client_id: brand.id, status: 'draft' },
      { name: 'old_update', category: 'UTILITY', language: 'en', body: 'Order ready', client_id: brand.id, status: 'draft' },
    ]));
    const headers = { Authorization: `Bearer ${makeToken(owner.toObject())}` };
    const send = (method, path, body) => request(app)[method](path).set(headers).send(body);
    return { send, marketing: local[0].id, utility: local[1].id };
  }
  const form = (category, name = 'new_one') => ({ name, language: 'en', category, header_format: 'NONE', body: 'Your order is ready.', buttons: [], samples: {} });
  const refused = (res, label) => {
    assert.strictEqual(res.status, 403, `${label}: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.code, 'CATEGORY_NOT_ALLOWED', label);
  };

  await t.test('A1. Create, edit and submit are refused for Marketing and Utility, on both routes, and Meta is never called', async () => {
    const { send, marketing, utility } = await seed('api_only');
    refused(await send('post', '/api/wa-templates', form('MARKETING')), 'create');
    refused(await send('post', '/api/wa-templates', form('marketing')), 'create, lower case');
    refused(await send('post', '/api/wa-templates', form('UTILITY')), 'create utility');
    refused(await send('put', '/api/wa-templates/UT', form('UTILITY')), 'edit a utility template');
    refused(await send('put', '/api/wa-templates/UT', form('AUTHENTICATION')), 'edit a utility template into authentication');
    refused(await send('post', '/api/templates', { name: 'x', category: 'UTILITY', body: 'Ready' }), 'old create utility');
    refused(await send('put', `/api/templates/${utility}`, { body: 'New text' }), 'old edit utility');
    refused(await send('post', `/api/templates/${utility}/submit`, {}), 'old submit utility');
    refused(await send('put', '/api/wa-templates/MK', form('MARKETING')), 'edit a marketing template');
    refused(await send('put', '/api/wa-templates/MK', form('UTILITY')), 'edit a marketing template into utility');
    refused(await send('put', '/api/wa-templates/UT', form('MARKETING')), 'edit a utility template into marketing');
    refused(await send('post', '/api/templates', { name: 'x', category: 'MARKETING', body: 'Sale' }), 'old create');
    refused(await send('put', `/api/templates/${marketing}`, { body: 'New sale' }), 'old edit');
    refused(await send('put', `/api/templates/${utility}`, { category: 'MARKETING' }), 'old edit into marketing');
    refused(await send('post', `/api/templates/${marketing}/submit`, {}), 'old submit');
    assert.strictEqual(calls.length, 0);
  });

  await t.test('A2. Authentication works; older templates stay visible, can be deleted, and an approved Utility one still sends', async () => {
    const { send } = await seed('api_only');
    const list = await send('get', '/api/wa-templates');
    assert.deepStrictEqual(list.body.allowed_categories, ['AUTHENTICATION']);
    assert.deepStrictEqual(list.body.templates.map((x) => x.category).sort(), ['MARKETING', 'UTILITY']);
    assert.strictEqual((await send('post', '/api/wa-templates', { name: 'login_code', language: 'en', category: 'AUTHENTICATION' })).status, 201);
    const { templateAllowed } = require('../services/messagingApiRules');
    assert.strictEqual(templateAllowed({ status: 'approved', category: 'UTILITY' }, 'notification').ok, true);
    const removed = await send('delete', '/api/wa-templates/UT');
    assert.strictEqual(removed.status, 200, JSON.stringify(removed.body));
  });

  await t.test('A3. A full workspace is unchanged', async () => {
    const { send, marketing } = await seed('full');
    assert.strictEqual((await send('get', '/api/wa-templates')).body.allowed_categories, undefined);
    assert.strictEqual((await send('post', '/api/wa-templates', form('MARKETING'))).status, 201);
    assert.strictEqual((await send('put', '/api/wa-templates/MK', form('MARKETING'))).status, 200);
    assert.strictEqual((await send('post', '/api/templates', { name: 'x', category: 'MARKETING', body: 'Sale' })).status, 201);
    assert.strictEqual((await send('post', `/api/templates/${marketing}/submit`, {})).status, 200);
  });
});
