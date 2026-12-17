import test from 'node:test';
import assert from 'node:assert';
import { filesProblem, fileSize, ticketForm } from './supportPolicy.js';

const file = (name, type, size = 10) => ({ name, type, size });

test('attachments: images and PDF, 5 files, 5 MB each', () => {
  assert.strictEqual(filesProblem([]), '');
  assert.strictEqual(filesProblem([file('a.png', 'image/png', 5 * 1024 * 1024), file('b.pdf', 'application/pdf')]), '');
  assert.match(filesProblem([file('a.exe', 'application/x-msdownload')]), /only images/);
  assert.match(filesProblem([file('a.png', 'image/png', 5 * 1024 * 1024 + 1)]), /larger than 5 MB/);
  assert.match(filesProblem(Array.from({ length: 6 }, () => file('a.png', 'image/png'))), /at most 5/);
});

test('file size in plain units', () => {
  assert.deepStrictEqual([fileSize(10), fileSize(2048), fileSize(1.5 * 1024 * 1024)], ['1 KB', '2 KB', '1.5 MB']);
});

test('form carries the fields and every file', () => {
  const form = ticketForm({ body: 'hi' }, [new Blob(['a']), new Blob(['b'])]);
  assert.strictEqual(form.get('body'), 'hi');
  assert.strictEqual(form.getAll('attachments').length, 2);
});
