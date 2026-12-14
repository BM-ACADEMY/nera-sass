import test from 'node:test';
import assert from 'node:assert';
import {
  canSeeDeveloper, atKeyLimit, validKeyForm, revokeConfirmed, logQuery, pageCount, logCsv, usageBar, monthLabel, MAX_ACTIVE_KEYS,
} from './developerPolicy.js';

test('Developer menu: Messaging API on and allowed to manage keys', () => {
  assert.strictEqual(canSeeDeveloper({ tenant: { messaging_api_enabled: true }, permissions: { manage_api_keys: true } }), true);
  assert.strictEqual(canSeeDeveloper({ tenant: { messaging_api_enabled: false }, permissions: { manage_api_keys: true } }), false);
  assert.strictEqual(canSeeDeveloper({ tenant: { messaging_api_enabled: true }, permissions: { manage_api_keys: false } }), false);
  assert.strictEqual(canSeeDeveloper(null), false);
});

test('create key form and the 10 active keys limit', () => {
  assert.deepStrictEqual(validKeyForm('  Shop backend ', ''), { ok: true, name: 'Shop backend', rate: 60 });
  assert.strictEqual(validKeyForm('x', '600').rate, 600);
  assert.strictEqual(validKeyForm('', '60').ok, false);
  assert.strictEqual(validKeyForm('a'.repeat(61), '60').ok, false);
  assert.strictEqual(validKeyForm('x', '0').ok, false);
  assert.strictEqual(validKeyForm('x', '601').ok, false);
  assert.strictEqual(validKeyForm('x', '1.5').ok, false);
  const keys = Array.from({ length: MAX_ACTIVE_KEYS }, (_, i) => ({ id: i, revoked_at: null }));
  assert.strictEqual(atKeyLimit(keys), true);
  keys[0].revoked_at = '2026-12-01';
  assert.strictEqual(atKeyLimit(keys), false);
});

test('revoke needs the exact key name', () => {
  assert.strictEqual(revokeConfirmed({ name: 'Shop backend' }, 'Shop backend'), true);
  assert.strictEqual(revokeConfirmed({ name: 'Shop backend' }, 'shop backend'), false);
  assert.strictEqual(revokeConfirmed(null, ''), false);
});

test('delivery log query, pages and CSV', () => {
  assert.strictEqual(logQuery({}, 1), '?page=1&limit=50');
  assert.strictEqual(
    logQuery({ phone: '+91 98765', type: 'otp', status: 'all', api_key_id: '3', from: '2026-12-01', to: '2026-12-13' }, 2),
    '?page=2&limit=50&phone=9198765&type=otp&api_key_id=3&from=2026-12-01&to=2026-12-13',
  );
  assert.strictEqual(pageCount(0), 1);
  assert.strictEqual(pageCount(101), 3);
  const csv = logCsv([{ time: '2026-12-13T10:00:00Z', phone: '********3210', type: 'otp', template: 'otp_code', status: 'failed', reason_text: 'Said "no"', detail: '=cmd', api_key: 'Shop' }]);
  const [head, row] = csv.split('\r\n');
  assert.match(head, /^"Time","Number"/);
  assert.ok(row.includes('"********3210"') && row.includes('"OTP"') && row.includes('"Failed"'));
  assert.ok(row.includes('"Said ""no"""'), 'quotes escaped');
  assert.ok(row.includes(`"'=cmd"`), 'formula neutralised');
});

test('usage bar: amber from 80 percent, red from 100', () => {
  const plan = { messages_month: 10000 };
  assert.strictEqual(usageBar({ plan: null, used: { total: 5 } }), null);
  assert.deepStrictEqual(usageBar({ plan, used: { total: 5000 } }), { percent: 50, tone: 'ok', label: '5,000 of 10,000 messages used' });
  assert.strictEqual(usageBar({ plan, used: { total: 8000 } }).tone, 'warn');
  assert.strictEqual(usageBar({ plan, used: { total: 10000 } }).tone, 'error');
  assert.strictEqual(usageBar({ plan, used: { total: 15000 } }).percent, 100);
  assert.strictEqual(monthLabel('2026-12'), 'December 2026');
  assert.strictEqual(monthLabel('bad'), '');
});

test('usage alert settings: defaults, cleaning and change detection', async () => {
  const { ALERT_DEFAULTS, cleanAlerts, alertsChanged } = await import('./developerPolicy.js');
  assert.deepStrictEqual(cleanAlerts(null), { ...ALERT_DEFAULTS });
  assert.deepStrictEqual(cleanAlerts({ email: false, threshold_80: 'x', extra: true }), { threshold_80: true, threshold_100: true, email: false, whatsapp: true });
  assert.strictEqual(alertsChanged(ALERT_DEFAULTS, { ...ALERT_DEFAULTS }), false);
  assert.strictEqual(alertsChanged(ALERT_DEFAULTS, { ...ALERT_DEFAULTS, whatsapp: false }), true);
});

test('dashboard usage card numbers', async () => {
  const { dashboardUsage } = await import('./developerPolicy.js');
  assert.strictEqual(dashboardUsage(null), null);
  const card = dashboardUsage({ used: { total: 8500, otp: 100 }, plan: { name: 'Starter', messages_month: 10000 }, messages_left: 1500, included_otps: 500, included_otps_left: 400 });
  assert.deepStrictEqual({ ...card, bar: card.bar.tone }, { sent: 8500, planName: 'Starter', planLeft: 1500, bar: 'warn', freeOtpsLeft: 400 });
  const none = dashboardUsage({ used: { total: 3 }, plan: null, messages_left: null, included_otps: 0, included_otps_left: 0 });
  assert.strictEqual(none.planLeft, null);
  assert.strictEqual(none.bar, null);
  assert.strictEqual(none.freeOtpsLeft, null);
});
