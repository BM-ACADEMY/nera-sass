// Tells getnera.in (which cannot read this site's storage) that someone is
// signed in, so its header shows "Go to dashboard" instead of "Login":
// gn_signed_in=1 and gn_name=<first name>. Never a token, never used for auth.
import { readStoredSession } from './session.js';

const COOKIES = ['gn_signed_in', 'gn_name'];

// Shared with getnera.in in production; on localhost the cookie stays host-only.
const scopeFor = (hostname) => (/(^|\.)getnera\.in$/.test(hostname) ? '; Domain=.getnera.in' : '');

// Seconds until the sign-in token ends (0: ended or unreadable).
function secondsLeft(token, now) {
  try {
    const { exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return Math.max(0, Math.floor(exp - now / 1000)) || 0;
  } catch {
    return 0;
  }
}

// The Set-Cookie style strings for a session, or the ones that delete both.
export function cookiesFor(session, hostname, now = Date.now()) {
  const maxAge = session ? secondsLeft(session.token, now) : 0;
  const name = maxAge ? String(session.user.name || '').trim().split(/\s+/)[0].slice(0, 40) : '';
  const values = { gn_signed_in: maxAge ? '1' : '', gn_name: encodeURIComponent(name) };
  return COOKIES.map((key) => `${key}=${values[key]}${scopeFor(hostname)}; Path=/; Secure; SameSite=Lax; Max-Age=${values[key] ? maxAge : 0}`);
}

const write = (session) => cookiesFor(session, window.location.hostname).forEach((cookie) => { document.cookie = cookie; });

export const syncSignedInCookie = () => write(readStoredSession(localStorage));
export const clearSignedInCookie = () => write(null);
