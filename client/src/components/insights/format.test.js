import test from 'node:test';
import assert from 'node:assert/strict';
import { change, funnelRows, lastDays, shortRupees, sourceRows } from './format.js';

test('change has nothing to say without an earlier number', () => {
  assert.equal(change(5, 0), null);
  assert.deepEqual(change(15, 10), { percent: 50, up: true, flat: false });
  assert.deepEqual(change(5, 10), { percent: 50, up: false, flat: false });
  assert.equal(change(10, 10).flat, true);
});

test('lastDays counts today and crosses months', () => {
  assert.deepEqual(lastDays(7, new Date(2026, 2, 3)), { from: '2026-02-25', to: '2026-03-03' });
});

test('shortRupees', () => {
  assert.deepEqual([0, 950, 1500, 250000, 12000000].map(shortRupees), ['₹0', '₹950', '₹1.5K', '₹2.5L', '₹1.2Cr']);
});

test('funnel and sources handle empty workspaces', () => {
  assert.deepEqual(funnelRows({ total: 0 }).map((r) => r.percent), [0, 0, 0, 0, 0]);
  assert.equal(funnelRows({ total: 10, converted: 2 }).at(-1).percent, 20);
  assert.deepEqual(sourceRows(null), []);
  assert.deepEqual(sourceRows([{ source: null, count: '3' }, { source: 'whatsapp', count: 1 }]), [
    { label: 'Other', value: 3, percent: 75 }, { label: 'WhatsApp', value: 1, percent: 25 },
  ]);
});
