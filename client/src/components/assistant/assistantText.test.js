import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { blocksOf, partsOf } from './assistantText.js';

test('paragraphs, bullet and numbered lists', () => {
  assert.deepStrictEqual(blocksOf('Approved: 2\n- welcome\n* offer\n\nDone\nnow\n\n1. One\n2) Two'), [
    { type: 'text', text: 'Approved: 2' }, { type: 'ul', items: ['welcome', 'offer'] }, { type: 'text', text: 'Done\nnow' }, { type: 'ol', items: ['One', 'Two'] },
  ]);
  assert.deepStrictEqual(blocksOf(''), []);
  assert.deepStrictEqual(blocksOf('a\n\nb').length, 2);
});

test('bold; anything else, HTML too, stays text', () => {
  assert.deepStrictEqual(partsOf('You have **12** <b>leads</b>'), [{ text: 'You have ', bold: false }, { text: '12', bold: true }, { text: ' <b>leads</b>', bold: false }]);
});

test('the admin panel has the same files', () => {
  for (const file of ['AssistantChat.jsx', 'assistantText.js', 'assistant.css']) {
    const read = (url) => fs.readFileSync(new URL(url, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.strictEqual(read(`../../../../admin/src/components/assistant/${file}`), read(`./${file}`), file);
  }
});
