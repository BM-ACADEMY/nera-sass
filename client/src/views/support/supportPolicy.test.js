import test from 'node:test';
import assert from 'node:assert';
import { chatRows, filesProblem, fileSize, supportChannels, ticketForm } from './supportPolicy.js';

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

test('chat: one list with the ticket line between the bot talk and the team replies', () => {
  const session = {
    ticket: null,
    messages: [{ id: 1, from: 'user', body: 'Q' }, { id: 2, from: 'bot', kind: 'answer', body: 'A', rating: 'up' }, { id: 3, from: 'bot', kind: 'off_topic', body: 'B' }],
    replies: [],
  };
  assert.deepStrictEqual(chatRows(null), []);
  assert.deepStrictEqual(chatRows(session).map((r) => [r.mine, r.rateable]), [[true, false], [false, true], [false, false]]);
  assert.ok(!chatRows({ ...session, intake: { stage: 'ask' } }).some((r) => r.rateable), 'not during the questions before a ticket');
  const handedOff = { ...session, ticket: { ticket_no: 'GN-1' }, replies: [{ id: 1, from: 'admin', author_name: 'Getnera Support', body: 'Hi', attachments: [{}] }, { id: 2, from: 'customer', author_name: 'Asha', body: 'Ok', attachments: [] }] };
  const rows = chatRows(handedOff);
  assert.deepStrictEqual(rows.map((r) => r.key), ['chat-1', 'chat-2', 'chat-3', 'ticket', 'ticket-1', 'ticket-2']);
  assert.ok(!rows.some((r) => r.rateable));
  assert.deepStrictEqual([rows[4].author, rows[4].files, rows[5].mine], ['Getnera Support', 1, true]);
});

test('the chatbot card is ready only when the server switched the chat on', () => {
  const ready = (on) => supportChannels(on).find((c) => c.id === 'chatbot').ready;
  assert.deepStrictEqual([ready(() => {}), ready(null), ready(undefined)], [true, false, false]);
});
