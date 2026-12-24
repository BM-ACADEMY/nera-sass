import test from 'node:test';
import assert from 'node:assert';
import { defaultCategory, isLocked } from './templateCategories.js';

const API_ONLY = ['AUTHENTICATION', 'UTILITY'];

test('only the categories the server sends are open', () => {
  assert.deepStrictEqual(['MARKETING', 'UTILITY', 'AUTHENTICATION'].map((c) => isLocked(c, API_ONLY)), [true, false, false]);
  assert.strictEqual(isLocked('marketing', API_ONLY), true);
  assert.strictEqual(isLocked('MARKETING', null), false, 'a full workspace has no locked category');
  assert.strictEqual(isLocked('MARKETING', undefined), false);
});

test('an API-only workspace starts on Authentication, a full one as before', () => {
  assert.strictEqual(defaultCategory(API_ONLY, 'MARKETING'), 'AUTHENTICATION');
  assert.strictEqual(defaultCategory(null, 'MARKETING'), 'MARKETING');
});
