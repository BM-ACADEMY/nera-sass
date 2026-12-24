import test from 'node:test';
import assert from 'node:assert';
import { cookiesFor } from './signedInCookie.js';

const NOW = 1_800_000_000_000;
const token = (exp) => `h.${Buffer.from(JSON.stringify({ id: 1, exp })).toString('base64url')}.s`;
const session = { token: token(NOW / 1000 + 600), user: { id: 1, name: 'Érica Devi', email: 'e@shop.test' } };

test('signed in: both cookies for getnera.in, for as long as the session', () => {
  assert.deepStrictEqual(cookiesFor(session, 'app.getnera.in', NOW), [
    'gn_signed_in=1; Domain=.getnera.in; Path=/; Secure; SameSite=Lax; Max-Age=600',
    'gn_name=%C3%89rica; Domain=.getnera.in; Path=/; Secure; SameSite=Lax; Max-Age=600',
  ]);
});

test('no Domain on localhost or a look-alike host', () => {
  for (const host of ['localhost', 'evilgetnera.in']) assert.ok(cookiesFor(session, host, NOW).every((c) => !c.includes('Domain')));
});

test('signed out, expired or unreadable token: both are deleted', () => {
  for (const s of [null, { ...session, token: token(NOW / 1000 - 5) }, { ...session, token: 'nonsense' }]) {
    assert.ok(cookiesFor(s, 'app.getnera.in', NOW).every((c) => /^gn_\w+=; Domain=\.getnera\.in; .*Max-Age=0$/.test(c)));
  }
});

test('no name: no name cookie', () => {
  assert.match(cookiesFor({ ...session, user: { id: 1 } }, 'app.getnera.in', NOW)[1], /Max-Age=0$/);
});
