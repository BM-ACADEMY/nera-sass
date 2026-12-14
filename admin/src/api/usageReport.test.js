import test from 'node:test';
import assert from 'node:assert/strict';
import { periods, formatMoney, csvReport } from './usageReport.js';

const row = {name:'=example,"quoted"',period:'2026-12-14',sent:2,tokens:35,cost:0.01,unknown:0};
const data = {
  from:'2026-12-07T18:30:00Z', now:'2026-12-14T17:00:00Z', usage:{today:0.5}, inrPerUsd:90,
  series:[row], models:[row], workspaces:[{...row,unknown:1}],
};

test('IST daily buckets keep empty days and hourly buckets stop at the current hour', () => {
  const days = periods(data,7);
  assert.equal(days.length,7);
  assert.equal(days[0].period,'2026-12-08');
  assert.equal(days[0].rows.length,0);
  assert.equal(days.at(-1).rows[0].cost,0.01);
  const hours = periods({...data,from:'2026-12-13T18:30:00Z'},1);
  assert.equal(hours.length,23);
  assert.equal(hours.at(-1).period,'2026-12-14 22:00');
});

test('Currency display preserves small amounts and unavailable values', () => {
  assert.equal(formatMoney(0.001,'INR',92.25),'₹0.0923');
  assert.equal(formatMoney(0.001,'USD',92.25),'$0.001');
  assert.equal(formatMoney(null,'INR',90),'—');
});

test('CSV converts spend, protects spreadsheet cells and omits incomplete cost', () => {
  const csv = csvReport(data,7,'INR');
  assert.ok(csv.includes('"Today","45"'));
  assert.ok(csv.includes('"\'=example,""quoted"""'));
  assert.ok(csv.includes('"35","0.9","0.45","0"'));
  assert.ok(csv.includes('"35","","","1"'));
  assert.ok(csvReport(data,7,'USD').includes('"35","0.01","0.005","0"'));
});
