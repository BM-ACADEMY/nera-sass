/** Messaging API switch: off by default; a number must be on the list. Pure functions, no DB. */
const test = require('node:test');
const assert = require('node:assert');
const gate = require('../services/messagingApiGate');

const on = { messaging_api: { enabled: true, approved_phone_number_ids: ['123456789012345'] } };

test('Messaging API switch', async (t) => {
  await t.test('M1. A workspace with no setting is off', () => {
    for (const tenant of [null, {}, { messaging_api: null }, { messaging_api: { enabled: 'yes' } }]) assert.strictEqual(gate.isEnabled(tenant), false);
  });
  await t.test('M2. Switched on but the number is not listed: refused', () => {
    assert.strictEqual(gate.senderApproved(on, '999999999999999'), false);
    assert.throws(() => gate.assertSenderApproved(on, '999999999999999'), (e) => e.status === 403 && e.code === 'SENDER_NOT_APPROVED');
  });
  await t.test('M3. Listed number on a switched-on workspace: allowed', () => {
    assert.strictEqual(gate.senderApproved(on, '123456789012345'), true);
    assert.strictEqual(gate.senderApproved(on, 123456789012345), true);
    assert.doesNotThrow(() => gate.assertSenderApproved(on, '123456789012345'));
  });
  await t.test('M4. Listed number but switched off: refused', () => {
    assert.strictEqual(gate.senderApproved({ messaging_api: { enabled: false, approved_phone_number_ids: ['123456789012345'] } }, '123456789012345'), false);
  });
  await t.test('M5. Empty number is never approved', () => {
    for (const id of ['', null, undefined, '  ']) assert.strictEqual(gate.senderApproved(on, id), false);
  });
  await t.test('M6. Staff input is cleaned: real boolean, numeric ids only, no duplicates, max 20', () => {
    const out = gate.sanitizeSettings({ enabled: 'true', approved_phone_number_ids: ['12345678', '12345678', 'abc', '<x>', 9876543210, null, {}] });
    assert.deepStrictEqual(out, { enabled: false, approved_phone_number_ids: ['12345678', '9876543210'], api_plan: null });
    const many = gate.sanitizeSettings({ enabled: true, approved_phone_number_ids: Array.from({ length: 40 }, (_, i) => String(100000 + i)) });
    assert.strictEqual(many.approved_phone_number_ids.length, gate.MAX_NUMBERS);
    for (const bad of [null, 'x', [], undefined]) assert.strictEqual(gate.sanitizeSettings(bad), null);
  });
  await t.test('M7. Middleware: 403 with a clear code when off, passes when on', () => {
    let status; let body; let passed = false;
    const res = { status(s) { status = s; return this; }, json(b) { body = b; return this; } };
    gate.requireMessagingApi({ tenant: {} }, res, () => { passed = true; });
    assert.strictEqual(passed, false); assert.strictEqual(status, 403); assert.strictEqual(body.code, 'MESSAGING_API_NOT_ENABLED');
    gate.requireMessagingApi({ tenant: on }, res, () => { passed = true; });
    assert.strictEqual(passed, true);
  });
});
