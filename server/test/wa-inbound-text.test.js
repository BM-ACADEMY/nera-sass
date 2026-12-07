/* eslint-env node */
const test = require('node:test');
const assert = require('node:assert/strict');
const { describeInbound, UNSUPPORTED_NOTE } = require('../services/waInboundText');

test('unsupported never shows the bare [unsupported] tag', () => {
  const r = describeInbound({ type: 'unsupported', errors: [{ code: 131051 }] });
  assert.equal(r.text, UNSUPPORTED_NOTE);
  assert.ok(!/^\[/.test(r.text));
  assert.equal(r.msgType, 'unsupported');
});
test('text, image, audio, video, document keep their old text and media id', () => {
  assert.deepEqual(describeInbound({ type: 'text', text: { body: 'hi' } }), { text: 'hi', msgType: 'text', mediaId: null });
  assert.deepEqual(describeInbound({ type: 'image', image: { id: 'm1' } }), { text: '[Image]', msgType: 'image', mediaId: 'm1' });
  assert.equal(describeInbound({ type: 'image', image: { id: 'm1', caption: 'look' } }).text, 'look');
  assert.deepEqual(describeInbound({ type: 'audio', audio: { id: 'a1' } }), { text: '[Voice Message]', msgType: 'audio', mediaId: 'a1' });
  assert.equal(describeInbound({ type: 'video', video: { id: 'v1' } }).text, '[Video]');
  assert.equal(describeInbound({ type: 'document', document: { id: 'd1', filename: 'a.pdf' } }).text, 'a.pdf');
});
test('sticker is stored as an image', () => {
  assert.deepEqual(describeInbound({ type: 'sticker', sticker: { id: 's1' } }), { text: '[Sticker]', msgType: 'image', mediaId: 's1' });
});
test('reaction, location and contacts read as sentences', () => {
  assert.equal(describeInbound({ type: 'reaction', reaction: { emoji: '👍' } }).text, 'Reacted 👍 to a message');
  assert.equal(describeInbound({ type: 'reaction', reaction: {} }).text, 'Removed a reaction');
  const loc = describeInbound({ type: 'location', location: { name: 'Shop', address: 'Anna Nagar', latitude: 13.08, longitude: 80.2 } }).text;
  assert.match(loc, /^Location shared: Shop, Anna Nagar https:\/\/maps\.google\.com\/\?q=13\.08,80\.2$/);
  const c = describeInbound({ type: 'contacts', contacts: [{ name: { formatted_name: 'Ravi K' }, phones: [{ phone: '+91 98765 43210' }] }] }).text;
  assert.equal(c, 'Contact shared: Ravi K +91 98765 43210');
  assert.equal(describeInbound({ type: 'contacts', contacts: [] }).text, 'Contact shared');
});
test('button, interactive and an unknown type', () => {
  assert.equal(describeInbound({ type: 'button', button: { text: 'Yes' } }).text, 'Yes');
  assert.equal(describeInbound({ type: 'interactive', interactive: { list_reply: { title: 'Gold' } } }).text, 'Gold');
  const u = describeInbound({ type: 'something_new' });
  assert.ok(!/^\[/.test(u.text));
  assert.equal(u.msgType, 'something_new');
});
