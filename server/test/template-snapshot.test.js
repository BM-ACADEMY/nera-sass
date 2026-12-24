/**
 * A sent template keeps { header, body, footer, buttons } with its values, so
 * the chat can show the parts: admin inbox sends, and customer campaigns
 * through the send queue. A secret link never reaches the snapshot. Failure
 * reasons carry Meta's error number. axios is stubbed: nothing leaves the machine.
 */
const test = require('node:test');
const assert = require('node:assert');
const axiosModule = require('axios');
const { startTestDb, stopTestDb, clearCollections } = require('./setup');

const realRequest = axiosModule.Axios.prototype.request;
const sent = [];
let refuse = null;

test.before(async () => {
  Object.assign(process.env, {
    NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false', EMAIL_DELIVERY: 'memory',
    PLATFORM_WA_PHONE_NUMBER_ID: 'P0', PLATFORM_WA_ACCESS_TOKEN: 'dummy', PLATFORM_WA_BUSINESS_ACCOUNT_ID: 'WABA_P',
  });
  axiosModule.Axios.prototype.request = async (config) => {
    if (!String(config.url).startsWith('https://graph.facebook.com/')) throw new Error(`blocked outbound call ${config.url}`);
    sent.push(config);
    if (refuse) throw Object.assign(new Error('refused'), { response: { status: 400, data: { error: refuse } } });
    return { status: 200, data: { messages: [{ id: `wamid.${sent.length}` }] } };
  };
  await startTestDb();
});
test.after(async () => { axiosModule.Axios.prototype.request = realRequest; await stopTestDb(); });
test.beforeEach(async () => { await clearCollections(); refuse = null; });

test('Template snapshots', async (t) => {
  const { MetaWhatsappPhoneNumbers, MetaWhatsappTemplates, PlatformWaMessages, Messages, Leads, Clients, Tenants, Campaigns, CampaignMessageQueue } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { encryptToken } = require('../services/clientSecrets');
  const inbox = require('../services/platformInbox');
  const queue = require('../services/whatsappSendQueue');
  const sys = (fn) => runAsSystem(fn, 'test');

  const seedPlatform = () => sys(async () => {
    await MetaWhatsappPhoneNumbers.create({ phone_number_id: 'P0', waba_id: 'WABA_P' });
    await MetaWhatsappTemplates.create({ template_id: 'T1', waba_id: 'WABA_P', name: 'offer', language: 'en', status: 'APPROVED', category: 'UTILITY', components: [
      { type: 'HEADER', format: 'TEXT', text: 'Hello {{1}}' },
      { type: 'BODY', text: 'Your code for {{1}} is ready. Pay ₹{{2}}.' },
      { type: 'FOOTER', text: 'Getnera' },
      { type: 'BUTTONS', buttons: [
        { type: 'QUICK_REPLY', text: 'OK' }, { type: 'URL', text: 'Open', url: 'https://getnera.in/d/{{1}}', example: ['x'] },
        { type: 'PHONE_NUMBER', text: 'Call', phone_number: '+911234567890' }, { type: 'COPY_CODE', example: 'A' },
      ] },
    ] });
  });
  const values = { header: 'Ravi $& Co', body: { 1: 'Demo', 2: '100' }, buttons: { 1: 'abc', 3: 'SAVE10' } };
  const expected = {
    header: 'Hello Ravi $& Co', body: 'Your code for Demo is ready. Pay ₹100.', footer: 'Getnera',
    buttons: [
      { type: 'QUICK_REPLY', text: 'OK' }, { type: 'URL', text: 'Open', url: 'https://getnera.in/d/abc' },
      { type: 'PHONE_NUMBER', text: 'Call', phone_number: '+911234567890' }, { type: 'COPY_CODE', text: 'Copy offer code', code: 'SAVE10' },
    ],
  };

  await t.test('S1. Admin inbox: new chat and template send store the filled parts', () => sys(async () => {
    await seedPlatform();
    const { contact_id: contactId } = await inbox.startConversation({ phone: '919123456789', templateName: 'offer', language: 'en', values });
    await inbox.sendTemplate({ contactId, name: 'offer', language: 'en', values });
    const rows = await PlatformWaMessages.find({}).lean();
    assert.strictEqual(rows.length, 2);
    for (const row of rows) assert.deepStrictEqual(row.template_snapshot, expected);
    assert.strictEqual(rows[0].text, 'Hello Ravi $& Co\n\nYour code for Demo is ready. Pay ₹100.\n\nGetnera');
  }));

  await t.test('S2. A send with a secret stores neither the secret nor a snapshot', () => sys(async () => {
    await seedPlatform();
    const template = (await inbox.listTemplates())[0];
    const built = inbox.buildTemplateMessage(template, values);
    await inbox.sendBuiltTemplate({ phone: '919123456789', template, built, storedText: 'Sign-in link hidden' });
    const row = await PlatformWaMessages.findOne({}).lean();
    assert.strictEqual(row.text, 'Sign-in link hidden');
    assert.strictEqual(row.template_snapshot, undefined);
    assert.ok(!JSON.stringify(row).includes('abc'));
    await inbox.sendBuiltTemplate({ phone: '919123456780', template, built });
    assert.deepStrictEqual((await PlatformWaMessages.findOne({ text: built.text }).lean()).template_snapshot, expected);
  }));

  await t.test('S3. The reason keeps Meta\'s error number, refused at once or reported later', () => sys(async () => {
    await seedPlatform();
    refuse = { code: 131026, message: 'Message undeliverable' };
    await assert.rejects(inbox.startConversation({ phone: '919123456789', templateName: 'offer', language: 'en', values }));
    let row = await PlatformWaMessages.findOne({}).lean();
    assert.deepStrictEqual([row.status, row.error_code], ['failed', 131026]);
    refuse = null;
    const { message } = await inbox.startConversation({ phone: '919123456780', templateName: 'offer', language: 'en', values });
    const title = 'This message was not delivered to maintain healthy ecosystem engagement.';
    const calls = sent.length;
    await inbox.handleWebhookValue({ statuses: [{ id: message.wa_message_id, status: 'failed', errors: [{ code: 131049, title }] }] });
    row = await PlatformWaMessages.findOne({ id: message.id }).lean();
    assert.deepStrictEqual([row.status, row.error, row.error_code], ['failed', title, 131049]);
    assert.strictEqual(sent.length, calls, 'not sent again');
  }));

  await t.test('S4. A customer campaign keeps header, footer and buttons; a row queued before this change gets no snapshot', async () => {
    await sys(() => Tenants.create({ id: 1, name: 'Shop', status: 'active' }));
    await runAsTenant(1, async () => {
      const brand = await Clients.create({ name: 'Shop', phone_number_id: 'P1', whatsapp_status: 'verified', ...encryptToken('dummy') });
      const lead = await Leads.create({ name: 'Ravi', phone: '919876543210', client_id: brand.id, whatsapp_opt_in: true });
      await require('../services/consent').recordOptIn({ leadId: lead.id, source: 'form', text: 'Agreed' });
      const base = {
        template_name: 'sale', template_language: 'en', template_body: 'Hi {{1}}, sale today', template_header: 'For {{1}}', phone_number_id: 'P1',
        template_parameters: { header: { 1: { source: 'recipient_name' } }, body: { 1: { source: 'recipient_name' } } },
      };
      const run = async (campaign) => {
        const row = await Campaigns.create({ name: 'C', status: 'running', client_id: brand.id });
        await queue.enqueueCampaign(row.id, [lead.toObject()], campaign);
        const queued = await CampaignMessageQueue.findOne({ campaign_id: row.id }).lean();
        assert.strictEqual(await queue.processRow(queued, {}), 'sent', (await CampaignMessageQueue.findOne({ id: queued.id }).lean()).skip_reason);
        return Messages.findOne({}).sort({ id: -1 }).lean();
      };
      const saved = await run({ ...base, template_header_format: 'TEXT', template_footer: 'Shop', template_buttons: [{ type: 'URL', text: 'Buy', url: 'https://shop.test' }] });
      assert.strictEqual(saved.content, 'Hi Ravi, sale today');
      assert.deepStrictEqual(saved.template_snapshot, { header: 'For Ravi', body: 'Hi Ravi, sale today', footer: 'Shop', buttons: [{ type: 'URL', text: 'Buy', url: 'https://shop.test' }] });
      assert.strictEqual((await run(base)).template_snapshot, undefined);
    });
  });
});
