/** Signup tracking: industry and source are cleaned before they are stored. Pure functions, no DB. */
const test = require('node:test');
const assert = require('node:assert');
const { sanitizeAcquisition } = require('../services/acquisition');

test('Acquisition (industry and source)', async (t) => {
  await t.test('A1. Known industry and source are kept', () => {
    assert.deepStrictEqual(sanitizeAcquisition({ industry: 'Salon', source: 'meta-ads', utm_campaign: 'salon-dec-test' }), { industry: 'salon', source: 'meta_ads', utm_campaign: 'salon-dec-test' });
  });
  await t.test('A2. Unknown values become other, never free text', () => {
    assert.deepStrictEqual(sanitizeAcquisition({ industry: 'spaceships', source: 'my cousin' }), { industry: 'other', source: 'other' });
  });
  await t.test('A3. Nothing usable gives null', () => {
    for (const input of [null, undefined, 'x', [], {}, { industry: '', source: 5 }]) assert.strictEqual(sanitizeAcquisition(input), null);
  });
  await t.test('A4. Odd characters in a campaign name are dropped, long ones cut', () => {
    assert.strictEqual(sanitizeAcquisition({ utm_campaign: '<script>x</script>' }), null);
    assert.strictEqual(sanitizeAcquisition({ utm_campaign: 'a'.repeat(300) }).utm_campaign.length, 100);
  });
  await t.test('A5. Extra fields are ignored', () => {
    assert.deepStrictEqual(sanitizeAcquisition({ industry: 'gym', phone: '9999999999', chat: 'hello' }), { industry: 'gym' });
  });
});
