/**
 * Template messages stored before snapshots: the chat gets their parts only
 * when the stored text is exactly the template with its values filled in.
 */
const test = require('node:test');
const assert = require('node:assert');
const { startTestDb, stopTestDb, clearCollections } = require('./setup');

test.before(async () => { Object.assign(process.env, { NERA_NO_AUTOSTART: 'true', JOBS_ENABLED: 'false' }); await startTestDb(); });
test.after(stopTestDb);
test.beforeEach(clearCollections);

const hello = {
  header: 'Hello World', footer: 'WhatsApp Business Platform sample message', buttons: [],
  body: 'Welcome and congratulations!! This message demonstrates your ability to send a message.',
};
const joined = (d) => [d.header, d.body, d.footer].filter(Boolean).join('\n\n');

test('O1. The parts of an exact match', () => {
  const { partsFromText } = require('../services/templateText');
  assert.deepStrictEqual(partsFromText(hello, joined(hello)), hello);
  const offer = { header: 'Hi {{1}}', body: 'Pay {{1}}\n\nby {{2}}.', footer: 'Getnera', buttons: [{ type: 'URL', text: 'Open', url: 'https://a.in/{{1}}' }] };
  assert.deepStrictEqual(partsFromText(offer, 'Hi Ravi\n\nPay 100\n\nby Friday.\n\nGetnera'), { header: 'Hi Ravi', body: 'Pay 100\n\nby Friday.', footer: 'Getnera', buttons: offer.buttons });
  assert.strictEqual(partsFromText({ body: 'Only {{name}} here' }, 'Only you here').body, 'Only you here');
});

test('O2. Anything else stays plain text', () => {
  const { partsFromText } = require('../services/templateText');
  for (const text of ['', 'Hello World', hello.body, joined({ ...hello, body: 'Edited later.' }), joined({ ...hello, footer: '' }), joined({ ...hello, header: 'Hello' })]) {
    assert.strictEqual(partsFromText(hello, text), null, text);
  }
  assert.strictEqual(partsFromText(null, 'x'), null);
});

test('O3. Stored rows: matched by brand WABA, a saved snapshot is never replaced', async () => {
  const { MetaWhatsappTemplates } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const { addMissingParts } = require('../services/templateText');
  await runAsSystem(async () => {
    await MetaWhatsappTemplates.create({ template_id: 'H1', waba_id: 'W1', name: 'hello_world', language: 'en_US', status: 'APPROVED', category: 'UTILITY', components: [
      { type: 'HEADER', format: 'TEXT', text: hello.header }, { type: 'BODY', text: hello.body }, { type: 'FOOTER', text: hello.footer },
    ] });
    const row = (extra) => ({ type: 'template', template_name: 'hello_world', text: joined(hello), ...extra });
    const saved = { header: 'Saved', body: 'x', footer: '', buttons: [] };
    const rows = await addMissingParts([row(), row({ template_snapshot: saved }), row({ type: 'text' }), row({ text: 'other' })], { wabaId: 'W1' });
    assert.deepStrictEqual(rows.map((r) => r.template_snapshot), [hello, saved, undefined, undefined]);
    assert.strictEqual((await addMissingParts([row()], { wabaId: 'W2' }))[0].template_snapshot, undefined, 'another WABA');
  }, 'test');
});
