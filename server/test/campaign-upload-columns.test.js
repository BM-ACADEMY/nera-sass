const test = require('node:test');
const assert = require('node:assert');
const { parseList } = require('../services/campaignUpload');

const csv = (text) => Buffer.from(text, 'utf8');
const file = csv('phone,name,whatsapp_opt_in,Offer,City\n919876543210,Priya,yes,20% off,Chennai\n919876543211,Ravi,yes,,Madurai\n');

test('the summary lists the file\'s own columns', () => {
  const { summary } = parseList(file, 'list.csv');
  assert.deepStrictEqual(summary.columns, ['Offer', 'City']);
});

test('a variable mapped to a named column reads that column', () => {
  const mappings = { body: { 2: { source: 'excel_parameter', column: 'city' } } };
  const { contacts } = parseList(file, 'list.csv', { mappings });
  assert.strictEqual(contacts.length, 2);
  assert.strictEqual(contacts[0].template_parameters.body['2'], 'Chennai');
  assert.strictEqual(contacts[1].template_parameters.body['2'], 'Madurai');
});

test('an empty value in the chosen column skips the row with the column name', () => {
  const mappings = { body: { 1: { source: 'excel_parameter', column: 'Offer' } } };
  const { contacts, summary } = parseList(file, 'list.csv', { mappings });
  assert.strictEqual(contacts.length, 1);
  assert.match(summary.skipped[0].reason, /Offer is empty/);
});

test('a chosen column that is not in the file is named in the error', () => {
  const mappings = { body: { 1: { source: 'excel_parameter', column: 'Price' } } };
  assert.throws(() => parseList(file, 'list.csv', { mappings }), /Price/);
});

test('the old "Body {{n}}" column still works', () => {
  const old = csv('phone,Body {{1}}\n919876543210,Hello\n');
  const { contacts } = parseList(old, 'list.csv', { mappings: { body: { 1: { source: 'excel_parameter' } } } });
  assert.strictEqual(contacts[0].template_parameters.body['1'], 'Hello');
});
