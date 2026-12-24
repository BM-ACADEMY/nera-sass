import test from 'node:test';
import assert from 'node:assert';
import { ORDER_STATUS, orderTitle } from './orders.js';

test('order statuses read Paid, Failed or Pending', () => {
  assert.deepStrictEqual(['fulfilled', 'paid', 'failed', 'created'].map((s) => ORDER_STATUS[s].label), ['Paid', 'Paid', 'Failed', 'Pending']);
});

test('an order is named after its plan', () => {
  assert.strictEqual(orderTitle({ purpose: 'api_plan', plan_code: 'growth', plan_name: 'Growth API plan' }), 'Growth API plan');
  assert.strictEqual(orderTitle({ purpose: 'subscription', plan_code: 'desk', upgrade: true }), 'desk (upgrade)');
  assert.strictEqual(orderTitle({ purpose: 'wallet_topup' }), 'Wallet top-up');
});
