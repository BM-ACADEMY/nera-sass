import test from 'node:test';
import assert from 'node:assert';
import { failureReason, parseWaText, shorten, templateParts } from './waText.js';

const flat = (nodes) => nodes.map((n) => (n.children ? { [n.type]: flat(n.children) } : n.type === 'text' ? n.text : { [n.type]: n.text }));
const parse = (text) => flat(parseWaText(text));

test('WhatsApp marks become parts', () => {
  assert.deepStrictEqual(parse('Hi *Ravi*, _see_ ~old~ `x*y*`'), ['Hi ', { bold: ['Ravi'] }, ', ', { italic: ['see'] }, ' ', { strike: ['old'] }, ' ', { code: 'x*y*' }]);
  assert.deepStrictEqual(parse('*_both_*'), [{ bold: [{ italic: ['both'] }] }]);
  assert.deepStrictEqual(parse('```a\nb```'), [{ code: 'a\nb' }]);
});

test('Marks inside words, alone or across lines stay as typed', () => {
  for (const text of ['snake_case_name', '2*3*4', '* a *', '*open', '*a\nb*', '']) {
    assert.deepStrictEqual(parse(text), text ? [text] : [], text);
  }
});

test('Links keep their underscores, lose the full stop, and only http(s) counts', () => {
  assert.deepStrictEqual(parse('Go https://a.in/x_y_z.'), ['Go ', { link: 'https://a.in/x_y_z' }, '.']);
  assert.deepStrictEqual(parse('*https://a.in*'), [{ bold: [{ link: 'https://a.in' }] }]);
  assert.deepStrictEqual(parse('javascript:alert(1) <b>x</b>'), ['javascript:alert(1) <b>x</b>']);
});

test('Long text is cut between words', () => {
  assert.strictEqual(shorten('short'), null);
  assert.strictEqual(shorten('one two three four', 15), 'one two three…');
  assert.strictEqual(shorten('x'.repeat(20), 10), `${'x'.repeat(10)}…`);
});

test('Failure reasons', () => {
  const limited = 'Meta limited marketing messages to this person. Try again later.';
  assert.strictEqual(failureReason({ error_code: 131049 }), limited);
  assert.strictEqual(failureReason({ error: 'not delivered to maintain healthy ecosystem engagement.' }, { raw: true }), limited);
  assert.strictEqual(failureReason({ error_code: 131026, error: 'x' }, { known: () => 'Not on WhatsApp.' }), 'Not on WhatsApp.');
  assert.strictEqual(failureReason({ error: 'Some Meta text' }), 'WhatsApp could not deliver this message.');
  assert.strictEqual(failureReason({ error: 'Some Meta text' }, { raw: true }), 'Some Meta text');
});

test('Only a stored snapshot has parts', () => {
  assert.strictEqual(templateParts({ type: 'template', content: 'Title\n\nBody' }), null);
  assert.strictEqual(templateParts({ template_snapshot: { header: '', body: '', footer: 'x', buttons: [] } }), null);
  assert.strictEqual(templateParts({ template_snapshot: { body: 'Hi' } }).body, 'Hi');
});
