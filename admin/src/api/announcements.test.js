import assert from 'node:assert/strict';
import test from 'node:test';
import { bodyOf, draftOf, linkError } from '../components/announcements/announcementRules.js';

test('links: https or a page of the panel', () => {
  for (const link of ['', '/billing', '/billing?a=1', 'https://getnera.in', 'https://getnera.in/x?y=1#z']) assert.equal(linkError(link), '', link);
  for (const link of ['javascript:alert(1)', 'data:x', '//evil.test', '/\\evil.test', 'http://a.test', 'https://a@b.test', 'billing']) assert.ok(linkError(link), link);
});

test('the form sends what the server expects', () => {
  assert.deepEqual(bodyOf({ ...draftOf(null), title: ' Diwali ' }), { title: 'Diwali', alt: '', link: null, starts_on: null, ends_on: null, audience: 'all', frequency: 'login', max_times: 3 });
  assert.ok(!('max_times' in bodyOf({ ...draftOf(null), frequency: 'once', max_times: '' })));
});
