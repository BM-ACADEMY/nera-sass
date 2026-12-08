/** Messaging API rules (OTP and notifications). Pure functions, no DB, no network. */
const test = require('node:test');
const assert = require('node:assert');
const r = require('../services/messagingApiRules');

test('Messaging API rules', async (t) => {
  await t.test('R1. Phone numbers need the country code; 10-digit local numbers are refused', () => {
    assert.strictEqual(r.normalisePhone('+91 98765 43210'), '919876543210');
    assert.strictEqual(r.normalisePhone(919876543210), '919876543210');
    for (const bad of ['9876543210', '', 'abc', null, undefined, {}, '0919876543210', '1234567890123456']) assert.strictEqual(r.normalisePhone(bad), null, String(bad));
  });
  await t.test('R2. Masked number shows only the last 4 digits', () => {
    assert.strictEqual(r.maskPhone('919876543210'), '********3210');
  });
  await t.test('R3. Codes are 6 digits and hash only the exact workspace, request, number and code', () => {
    for (let i = 0; i < 200; i += 1) assert.match(r.generateCode(), /^\d{6}$/);
    const base = { tenantId: 1, requestId: 7, digits: '919876543210', code: '123456', secret: 'test-secret' };
    const h = r.hashCode(base);
    assert.strictEqual(r.codesMatch(h, r.hashCode(base)), true);
    for (const change of [{ tenantId: 2 }, { requestId: 8 }, { digits: '919876543211' }, { code: '123457' }]) assert.strictEqual(r.codesMatch(h, r.hashCode({ ...base, ...change })), false);
    assert.strictEqual(r.codesMatch('', ''), false);
    // Keyed: another server secret gives another hash; no secret, no hash.
    assert.strictEqual(r.codesMatch(h, r.hashCode({ ...base, secret: 'other-secret' })), false);
    assert.notStrictEqual(h, require('crypto').createHash('sha256').update('1:7:919876543210:123456').digest('hex'));
    assert.throws(() => r.hashCode({ ...base, secret: '' }), (e) => e.code === 'SERVER_CONFIG');
  });
  await t.test('R4. Codes need an approved AUTHENTICATION template; notifications an approved UTILITY one; marketing is refused', () => {
    const row = (category, status = 'APPROVED') => ({ category, status });
    assert.strictEqual(r.templateAllowed(row('AUTHENTICATION'), 'otp').ok, true);
    assert.strictEqual(r.templateAllowed(row('UTILITY'), 'notification').ok, true);
    assert.strictEqual(r.templateAllowed(row('MARKETING'), 'notification').code, 'TEMPLATE_NOT_ALLOWED');
    assert.strictEqual(r.templateAllowed(row('UTILITY'), 'otp').code, 'TEMPLATE_NOT_ALLOWED');
    assert.strictEqual(r.templateAllowed(row('AUTHENTICATION'), 'notification').code, 'TEMPLATE_NOT_ALLOWED');
    assert.strictEqual(r.templateAllowed(row('UTILITY', 'PENDING'), 'notification').code, 'TEMPLATE_NOT_APPROVED');
    assert.strictEqual(r.templateAllowed(null, 'notification').code, 'TEMPLATE_NOT_FOUND');
    assert.strictEqual(r.templateAllowed({ status: 'APPROVED' }, 'notification').ok, false);
  });
  await t.test('R5. Notification parameters: flattened, limited, never anything but text or numbers', () => {
    assert.deepStrictEqual(r.cleanParameters(['Order\n123', 45, '  a      b ']), ['Order 123', '45', 'a   b']);
    assert.deepStrictEqual(r.cleanParameters(undefined), []);
    for (const bad of ['x', {}, [{}], [''], ['a'.repeat(1025)], new Array(11).fill('x'), [null]]) assert.throws(() => r.cleanParameters(bad), (e) => e.code === 'INVALID_PARAMETERS', JSON.stringify(bad));
  });
  await t.test('R6. Verify: pending and in time passes; expired, used, missing and over-tried are refused', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    const row = (over) => ({ status: 'pending', attempts: 0, expires_at: new Date(now.getTime() + 60000), ...over });
    assert.strictEqual(r.checkVerify(row(), now).ok, true);
    assert.strictEqual(r.checkVerify(row({ expires_at: new Date(now.getTime() - 1) }), now).code, 'OTP_EXPIRED');
    assert.strictEqual(r.checkVerify(row({ status: 'verified' }), now).code, 'OTP_NOT_FOUND');
    assert.strictEqual(r.checkVerify(null, now).code, 'OTP_NOT_FOUND');
    assert.strictEqual(r.checkVerify(row({ attempts: 3 }), now).code, 'OTP_TOO_MANY_ATTEMPTS');
    assert.strictEqual(r.checkVerify(row({ attempts: 2 }), now).ok, true);
  });
  await t.test('R7. Resend gap is 30 seconds', () => {
    const now = new Date('2026-12-07T10:00:30Z');
    assert.strictEqual(r.resendWait(null, now), 0);
    assert.strictEqual(r.resendWait(new Date('2026-12-07T10:00:10Z'), now), 10);
    assert.strictEqual(r.resendWait(new Date('2026-12-07T10:00:00Z'), now), 0);
  });
  await t.test('R8. The daily limit counts from midnight India time', () => {
    assert.strictEqual(r.startOfIndiaDay(new Date('2026-12-07T10:00:00Z')).toISOString(), '2026-12-06T18:30:00.000Z');
    assert.strictEqual(r.startOfIndiaDay(new Date('2026-12-07T19:00:00Z')).toISOString(), '2026-12-07T18:30:00.000Z');
  });
  await t.test('R10. India only by default; the whole number keys the limits', () => {
    delete process.env.MESSAGING_API_COUNTRY_CODES;
    assert.strictEqual(r.countryAllowed('919876543210'), true);
    for (const foreign of ['14155550100', '447700900123', '9198765']) assert.strictEqual(r.countryAllowed(foreign), false, foreign);
    assert.strictEqual(r.countryAllowed('14155550100', ['91', '1']), true);
    assert.notStrictEqual(r.phoneKey('919876543210'), r.phoneKey('19876543210'));
    assert.strictEqual(r.indiaDay(new Date('2026-12-07T18:29:00Z')), '2026-12-07');
    assert.strictEqual(r.indiaDay(new Date('2026-12-07T18:30:00Z')), '2026-12-08');
  });
  await t.test('R9. Limits match the sprint rules', () => {
    assert.deepStrictEqual([r.OTP_DIGITS, r.OTP_TTL_SECONDS, r.OTP_MAX_ATTEMPTS, r.OTP_RESEND_SECONDS], [6, 300, 3, 30]);
  });
});
