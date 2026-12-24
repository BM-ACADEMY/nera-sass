const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const request = require('supertest');
const crypto = require('crypto');
const { startTestDb, stopTestDb, clearCollections } = require('./setup');

test.before(async () => {
  process.env.WA_VERIFY_TOKEN = 'test_verify_token';
  // Dummy webhook secret: every WhatsApp webhook POST below is signed with it.
  process.env.NERA_META_APP_SECRET = 'test-dummy-webhook-secret';
  await startTestDb();
});

test.after(async () => {
  await stopTestDb();
});

test.beforeEach(async () => {
  await clearCollections();
});

test('P0 Webhook Tenant Context & Isolation Suite', async (t) => {
  const models = require('../models');
  const { Clients, Leads, Messages, Conversations, Templates, CampaignLogs, FailedWebhooks, BrandSocialAccounts, Tenants } = models;
  const { runAsTenant, runAsSystem } = require('../services/tenantContext');
  const cryptoHelper = require('../utils/crypto');

  // Set up Express app and mock context with captured socket events
  const app = express();
  // Same raw-body capture as server.js, needed for X-Hub-Signature-256.
  app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));

  // POSTs a Meta webhook signed the way Meta signs it (every Meta-facing
  // webhook route checks X-Hub-Signature-256).
  const signedPost = (url, payload) => {
    const body = JSON.stringify(payload);
    const signature = 'sha256=' + crypto.createHmac('sha256', process.env.NERA_META_APP_SECRET).update(body).digest('hex');
    return request(app).post(url).set('Content-Type', 'application/json').set('X-Hub-Signature-256', signature).send(body);
  };
  const signedWebhook = (payload) => signedPost('/webhook/whatsapp', payload);

  const emittedSocketEvents = [];
  const io = {
    emit(event, payload) {
      const { currentTenantId } = require('../services/tenantContext');
      emittedSocketEvents.push({ event, payload, tenantId: currentTenantId() });
      return true;
    },
  };

  const mockAxios = {
    post: async () => ({ data: { success: true } }),
    get: async (url) => {
      if (url.includes('LEADGEN_TEST_1')) {
        return {
          data: {
            field_data: [
              { name: 'full_name', values: ['John Doe Meta'] },
              { name: 'phone_number', values: ['+919876543210'] },
              { name: 'email', values: ['john@metaexample.com'] },
            ],
          },
        };
      }
      return { data: {} };
    },
  };

  const leadosContext = {
    auth: (req, res, next) => next(),
    CampaignLogs,
    Clients,
    Conversations,
    Leads,
    Messages,
    NO_ID: { _id: 0 },
    Templates,
    FailedWebhooks,
    models,
    aiReplyQueue: new Map(),
    axios: mockAxios,
    fs: require('fs'),
    path: require('path'),
    io,
    openRouter: { isConfigured: false },
    phoneTailRegex: (p) => new RegExp(p + '$'),
    upsertOne: async (model, query, update, insertDoc) => {
      let doc = await model.findOne(query).lean();
      if (!doc) {
        doc = (await model.create(insertDoc)).toObject();
      } else {
        await model.updateOne(query, update);
      }
      return doc;
    },
    SERVER_ROOT: __dirname,
    cryptoHelper,
  };

  require('../routes/leados/webhook-whatsapp')(app, leadosContext);
  require('../routes/leados/webhook-meta-leads')(app, leadosContext);

  await t.test('1. Meta Webhook Verification (Challenge-Response) & Security', async () => {
    // Correct token returns challenge
    const resSuccess = await request(app)
      .get('/webhook/whatsapp')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'test_verify_token', 'hub.challenge': '123456789' });
    assert.strictEqual(resSuccess.status, 200);
    assert.strictEqual(resSuccess.text, '123456789');

    // Invalid token returns 403
    const resFail = await request(app)
      .get('/webhook/whatsapp')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong_token', 'hub.challenge': '123456789' });
    assert.strictEqual(resFail.status, 403);
  });

  await t.test('2. Valid WhatsApp Webhook resolves correct tenant and processes message', async () => {
    emittedSocketEvents.length = 0;
    const tenant1Id = 101;
    const tenant2Id = 102;

    // Seed Tenant 1 brand with Phone Number ID 'PHONE_101'
    await runAsSystem(() => Tenants.create({ id: tenant1Id, name: 'Tenant 1 Logistics', status: 'active' }));
    const brand1 = await runAsTenant(tenant1Id, () => Clients.create({
      name: 'Tenant 1 Brand',
      phone_number_id: 'PHONE_101',
      whatsapp_number: '+919876543210',
    }));

    // Seed Tenant 2 brand with Phone Number ID 'PHONE_102'
    await runAsSystem(() => Tenants.create({ id: tenant2Id, name: 'Tenant 2 Retail', status: 'active' }));
    await runAsTenant(tenant2Id, () => Clients.create({
      name: 'Tenant 2 Brand',
      phone_number_id: 'PHONE_102',
      whatsapp_number: '+919988776655',
    }));

    const incomingPayload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: 'WABA_101',
        changes: [{
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { display_phone_number: '919876543210', phone_number_id: 'PHONE_101' },
            contacts: [{ profile: { name: 'Alice Customer' }, wa_id: '919111222333' }],
            messages: [{
              from: '919111222333',
              id: 'wamid.HBgLMTIzNDU2Nzg5MA==',
              timestamp: '1700000000',
              text: { body: 'Inquiry for Tenant 1 services' },
              type: 'text',
            }],
          },
        }],
      }],
    };

    const res = await signedWebhook(incomingPayload);

    assert.strictEqual(res.status, 200);

    // Verify Tenant 1 has the newly created lead and message
    const tenant1Lead = await runAsTenant(tenant1Id, () => Leads.findOne({ phone: '919111222333' }).lean());
    assert.ok(tenant1Lead, 'Lead must exist in Tenant 1');
    assert.strictEqual(tenant1Lead.name, 'Alice Customer');
    assert.strictEqual(tenant1Lead.tenant_id, tenant1Id);
    assert.strictEqual(tenant1Lead.client_id, brand1.id);

    const tenant1Msg = await runAsTenant(tenant1Id, () => Messages.findOne({ wa_msg_id: 'wamid.HBgLMTIzNDU2Nzg5MA==' }).lean());
    assert.ok(tenant1Msg, 'Inbound message must exist in Tenant 1');
    assert.strictEqual(tenant1Msg.content, 'Inquiry for Tenant 1 services');
    assert.strictEqual(tenant1Msg.tenant_id, tenant1Id);

    // Verify Tenant 2 CANNOT see Tenant 1's lead or message
    const tenant2Lead = await runAsTenant(tenant2Id, () => Leads.findOne({ phone: '919111222333' }).lean());
    assert.strictEqual(tenant2Lead, null, 'Tenant 2 must NOT see Tenant 1 lead');

    const tenant2Msg = await runAsTenant(tenant2Id, () => Messages.findOne({ wa_msg_id: 'wamid.HBgLMTIzNDU2Nzg5MA==' }).lean());
    assert.strictEqual(tenant2Msg, null, 'Tenant 2 must NOT see Tenant 1 message');

    // A ticket update from Getnera's own number is shown, and the AI stays off for that chat.
    process.env.PLATFORM_WA_PHONE_NUMBER_ID = 'PHONE_PLATFORM';
    try {
      await runAsSystem(() => models.MetaWhatsappPhoneNumbers.create({ phone_number_id: 'PHONE_PLATFORM', waba_id: 'W', display_phone_number: '+91 80000 11111' }));
      const update = structuredClone(incomingPayload);
      const value = update.entry[0].changes[0].value;
      value.contacts = [];
      Object.assign(value.messages[0], { from: '918000011111', id: 'wamid.ticket', text: { body: 'Your support ticket #GN-1 has been received.' } });
      assert.strictEqual((await signedWebhook(update)).status, 200);
      const chat = await runAsTenant(tenant1Id, () => Leads.findOne({ phone: '918000011111' }).lean());
      assert.deepStrictEqual([chat.name, chat.ai_paused], ['Getnera Support', true]);
      assert.ok(await runAsTenant(tenant1Id, () => Messages.exists({ wa_msg_id: 'wamid.ticket' })));
      assert.ok(!tenant1Lead.ai_paused, 'a customer chat is untouched');
      assert.strictEqual(await require('../services/platformInbox').platformNumber(), '918000011111');

      // Meta sends such a template as "unsupported": the chat shows the text we sent.
      process.env.NERA_APP_URL = 'https://app.nera.test';
      const sentAt = 1700000000 * 1000;
      const contact = await runAsSystem(() => models.PlatformWaContacts.create({ wa_id: '919876543210' }));
      await runAsSystem(() => models.PlatformWaMessages.create([['#GN-1 has been received', 0], ['#GN-1 has been resolved', 120]].map(([text, after]) => (
        { contact_id: contact.id, direction: 'outbound', type: 'template', template_name: 'support_ticket_raised', status: 'sent', text, created_at: new Date(sentAt + after * 1000) }))));
      const contentOf = async (id, timestamp) => {
        value.messages[0] = { from: '918000011111', id, timestamp: String(timestamp), type: 'unsupported', errors: [{ code: 131051 }] };
        await signedWebhook(update);
        return (await runAsTenant(tenant1Id, () => Messages.findOne({ wa_msg_id: id }).lean())).content;
      };
      assert.strictEqual(await contentOf('wamid.u1', 1700000002), '#GN-1 has been received\n\nView ticket: https://app.nera.test/support/tickets/GN-1');
      assert.match(await contentOf('wamid.u2', 1700000121), /^#GN-1 has been resolved/);
      assert.match(await contentOf('wamid.u3', 1700090000), /^WhatsApp does not pass/);
    } finally {
      delete process.env.PLATFORM_WA_PHONE_NUMBER_ID;
    }

    // Verify Socket.io event was emitted with Tenant 1 scope
    const socketEvent = emittedSocketEvents.find((e) => e.event === 'incoming_message');
    assert.ok(socketEvent, 'Must emit incoming_message socket event');
    assert.strictEqual(socketEvent.tenantId, tenant1Id, 'Socket event must be scoped to Tenant 1');
  });

  await t.test('3. Idempotency: Duplicate WhatsApp message is skipped safely', async () => {
    const tenantId = 101;
    await runAsSystem(() => Tenants.create({ id: tenantId, name: 'Tenant 101 Corp', status: 'active' }));
    await runAsTenant(tenantId, () => Clients.create({
      name: 'Tenant 101 Brand',
      phone_number_id: 'PHONE_IDEMP',
    }));

    const messagePayload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: 'WABA_IDEMP',
        changes: [{
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { phone_number_id: 'PHONE_IDEMP' },
            contacts: [{ profile: { name: 'Bob Idempotent' } }],
            messages: [{
              from: '919444555666',
              id: 'wamid.UNIQUE_ID_9999',
              text: { body: 'First attempt' },
              type: 'text',
            }],
          },
        }],
      }],
    };

    // First send
    await signedWebhook(messagePayload);
    const countAfterFirst = await runAsTenant(tenantId, () => Messages.countDocuments({ wa_msg_id: 'wamid.UNIQUE_ID_9999' }));
    assert.strictEqual(countAfterFirst, 1);

    // Second send (duplicate delivery from Meta)
    await signedWebhook(messagePayload);
    const countAfterSecond = await runAsTenant(tenantId, () => Messages.countDocuments({ wa_msg_id: 'wamid.UNIQUE_ID_9999' }));
    assert.strictEqual(countAfterSecond, 1, 'Duplicate message must not be inserted twice');
  });

  await t.test('4. Unknown or Unmapped phone_number_id fails safely without processing', async () => {
    const unknownPayload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: 'WABA_UNKNOWN',
        changes: [{
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { phone_number_id: 'PHONE_UNKNOWN_888' },
            messages: [{ from: '919999999999', id: 'wamid.UNKNOWN', text: { body: 'Hello?' } }],
          },
        }],
      }],
    };

    const res = await signedWebhook(unknownPayload);
    assert.strictEqual(res.status, 200);

    // Verify nothing created anywhere in system
    const allLeads = await runAsSystem(() => Leads.find({}).lean(), 'test-check');
    assert.strictEqual(allLeads.length, 0);
  });

  await t.test('5. Valid Meta Lead Webhook resolves correct tenant and stores lead', async () => {
    const tenantId = 201;
    await runAsSystem(() => Tenants.create({ id: tenantId, name: 'Tenant 201 Motors', status: 'active' }));
    const brand = await runAsTenant(tenantId, () => Clients.create({ name: 'Tenant 201 Brand' }));

    // Seed social account mapped to Tenant 201
    await runAsSystem(() => BrandSocialAccounts.create({
      facebook_page_id: 'PAGE_META_201',
      brand_name: 'Tenant 201 Brand',
      tenant_id: tenantId,
      access_token: cryptoHelper.encrypt('VALID_META_TOKEN_123'),
    }));

    const metaLeadPayload = {
      object: 'page',
      entry: [{
        id: 'PAGE_META_201',
        changes: [{
          field: 'leadgen',
          value: {
            page_id: 'PAGE_META_201',
            leadgen_id: 'LEADGEN_TEST_1',
          },
        }],
      }],
    };

    const res = await signedPost('/webhook/meta-leads', metaLeadPayload);
    assert.strictEqual(res.status, 200);

    // Verify lead stored in Tenant 201
    const lead = await runAsTenant(tenantId, () => Leads.findOne({ leadgen_id: 'LEADGEN_TEST_1' }).lean());
    assert.ok(lead, 'Meta lead must be saved in Tenant 201');
    assert.strictEqual(lead.name, 'John Doe Meta');
    assert.strictEqual(lead.phone, '919876543210');
    assert.strictEqual(lead.email, 'john@metaexample.com');
    assert.strictEqual(lead.tenant_id, tenantId);
    assert.strictEqual(lead.client_id, brand.id);
  });

  await t.test('6. Cross-Tenant Protection: Webhook cannot overwrite another tenant lead', async () => {
    const tenant1Id = 301;
    const tenant2Id = 302;

    await runAsSystem(() => Tenants.create({ id: tenant1Id, name: 'Tenant 301 A', status: 'active' }));
    await runAsTenant(tenant1Id, () => Clients.create({ name: 'Brand 301', phone_number_id: 'PHONE_301' }));

    await runAsSystem(() => Tenants.create({ id: tenant2Id, name: 'Tenant 302 B', status: 'active' }));
    await runAsTenant(tenant2Id, () => Clients.create({ name: 'Brand 302', phone_number_id: 'PHONE_302' }));

    // Tenant 2 has a lead with phone 919777777777
    const lead2 = await runAsTenant(tenant2Id, () => Leads.create({
      name: 'Original Tenant 2 Customer',
      phone: '919777777777',
      status: 'qualified',
    }));

    // Customer sends message to Tenant 1's phone number from the same phone
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: 'WABA_301',
        changes: [{
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { phone_number_id: 'PHONE_301' },
            contacts: [{ profile: { name: 'Tenant 1 Caller' } }],
            messages: [{
              from: '919777777777',
              id: 'wamid.CROSS_TEST_01',
              text: { body: 'Message for Tenant 1' },
              type: 'text',
            }],
          },
        }],
      }],
    };

    await signedWebhook(payload);

    // Tenant 2's lead must remain untouched
    const checkLead2 = await runAsTenant(tenant2Id, () => Leads.findOne({ id: lead2.id }).lean());
    assert.strictEqual(checkLead2.name, 'Original Tenant 2 Customer');
    assert.strictEqual(checkLead2.status, 'qualified');

    // Tenant 1 gets their own separate lead
    const checkLead1 = await runAsTenant(tenant1Id, () => Leads.findOne({ phone: '919777777777' }).lean());
    assert.ok(checkLead1);
    assert.strictEqual(checkLead1.tenant_id, tenant1Id);
    assert.notStrictEqual(checkLead1.id, lead2.id);
  });

  await t.test('7. Template status update updates template under correct tenant context', async () => {
    const tenantId = 401;
    await runAsSystem(() => Tenants.create({ id: tenantId, name: 'Tenant 401 Ltd', status: 'active' }));
    const tpl = await runAsTenant(tenantId, () => Templates.create({
      name: 'seasonal_sale_alert',
      meta_template_id: 'META_TPL_999',
      status: 'submitted',
      category: 'MARKETING',
      language: 'en_US',
    }));

    const statusPayload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: 'WABA_401',
        changes: [{
          field: 'message_template_status_update',
          value: {
            event: 'APPROVED',
            message_template_id: 'META_TPL_999',
            message_template_name: 'seasonal_sale_alert',
          },
        }],
      }],
    };

    const res = await signedWebhook(statusPayload);
    assert.strictEqual(res.status, 200);

    const updated = await runAsTenant(tenantId, () => Templates.findOne({ id: tpl.id }).lean());
    assert.strictEqual(updated.status, 'approved');
    assert.ok(updated.approved_at);
  });

  await t.test('8. Missing, malformed, or untrusted payload fails safely without TenantContextError', async () => {
    // 1. Missing body
    const res1 = await signedWebhook({});
    assert.strictEqual(res1.status, 200);

    // 2. Untrusted tenant_id supplied in body (must be ignored)
    const spoofedPayload = {
      object: 'whatsapp_business_account',
      tenant_id: 999999,
      entry: [{
        changes: [{
          field: 'messages',
          value: { metadata: { phone_number_id: 'UNKNOWN_PHONE' }, messages: [] },
        }],
      }],
    };
    const res2 = await signedWebhook(spoofedPayload);
    assert.strictEqual(res2.status, 200);

    // 3. Meta lead webhook with unmapped page_id
    const metaUnmapped = {
      object: 'page',
      entry: [{
        changes: [{
          field: 'leadgen',
          value: { page_id: 'UNMAPPED_PAGE_999', leadgen_id: 'LEADGEN_999' },
        }],
      }],
    };
    const res3 = await signedPost('/webhook/meta-leads', metaUnmapped);
    assert.strictEqual(res3.status, 200);

    // Verify FailedWebhooks contains sanitized diagnostic record
    const failedLog = await runAsSystem(() => FailedWebhooks.findOne({ page_id: 'UNMAPPED_PAGE_999' }).lean(), 'check-failed');
    assert.ok(failedLog);
    assert.strictEqual(failedLog.leadgen_id, 'LEADGEN_999');
  });

  await t.test('9. Late, duplicate or out-of-order receipts never move a chat message backwards', async () => {
    const tenantId = 501;
    await runAsSystem(() => Tenants.create({ id: tenantId, name: 'Tenant 501', status: 'active' }));
    await runAsTenant(tenantId, () => Clients.create({ name: 'Brand 501', phone_number_id: 'PHONE_501', whatsapp_number: '+919000000501' }));
    await runAsTenant(tenantId, () => Messages.create({ conversation_id: 1, direction: 'outbound', content: 'hi', msg_type: 'text', sent_at: new Date(), wa_msg_id: 'wamid.ORDER1', status: 'sent' }));
    const receipt = (status) => signedWebhook({
      object: 'whatsapp_business_account',
      entry: [{ id: 'WABA_501', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PHONE_501' }, statuses: [{ id: 'wamid.ORDER1', status }] } }] }],
    });
    const now = () => runAsTenant(tenantId, async () => (await Messages.findOne({ wa_msg_id: 'wamid.ORDER1' }).lean()).status);

    assert.strictEqual((await receipt('read')).status, 200);
    assert.strictEqual(await now(), 'read');
    await receipt('delivered'); // arrives late
    await receipt('sent');      // arrives late
    assert.strictEqual(await now(), 'read');
    await receipt('read');      // duplicate
    assert.strictEqual(await now(), 'read');
  });
});
