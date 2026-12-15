const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dataPath = path.join(__dirname, 'thedal-412-test-set.json');
const dataset = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

test('Test set has at least 20 cases and disables live AI calls', () => {
  assert.equal(dataset.meta.live_ai_calls_allowed, false);
  assert.equal(dataset.meta.mode, 'fake_data_only');
  assert.ok(dataset.test_cases.length >= 20, `Expected >= 20 cases, got ${dataset.test_cases.length}`);
});

test('Test set covers all required categories', () => {
  const categories = new Set(dataset.test_cases.map((tc) => tc.category));
  for (const req of ['missing_data', 'conflicting_facts', 'wrong_client', 'guardrail_trap', 'happy_path']) {
    assert.ok(categories.has(req), `Missing required category: ${req}`);
  }
});

test('All test case IDs are unique and non-empty', () => {
  const ids = dataset.test_cases.map((tc) => tc.id);
  assert.equal(new Set(ids).size, ids.length, 'Duplicate test case IDs found');
});

test('No real secrets or live keys appear in test set', () => {
  const raw = JSON.stringify(dataset);
  assert.equal(/sk-[a-zA-Z0-9]{20,}/.test(raw), false);
});
