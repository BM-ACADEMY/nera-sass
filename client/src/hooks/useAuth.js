import { useState, useEffect } from 'react';
import { api } from '../services/api.js';
import { readStoredSession, mergeProfile, USER_KEY, USER_UPDATED_EVENT } from '../services/session.js';
import { syncSignedInCookie } from '../services/signedInCookie.js';
import { clearWizard } from '../utils/twoStepWizard.js';

const storedUser = () => readStoredSession(localStorage)?.user ?? null;

// Updates the stored user from GET /api/auth/me (name, role…) and tells every
// useAuth instance. Display only: the server checks the role on every request.
// The session just answered, so getnera.in may show "Go to dashboard" too.
export function syncCurrentUser(me) {
  syncSignedInCookie();
  const { user, changed } = mergeProfile(storedUser(), me);
  if (!changed) return;
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event(USER_UPDATED_EVENT));
}

export const useAuth = () => {
  // Read synchronously: a refresh or bookmarked URL keeps a signed-in user on
  // that page instead of redirecting before the session has been read.
  const [user, setUser] = useState(storedUser);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const refresh = () => {
      const current = storedUser();
      // Signed out (here or in another tab): a half-done two-step setup ends.
      if (!current) clearWizard();
      syncSignedInCookie(); // sign-in, sign-out and changes in another tab
      setUser(current);
    };
    if (!storedUser()) { clearWizard(); syncSignedInCookie(); }
    window.addEventListener(USER_UPDATED_EVENT, refresh);
    window.addEventListener('storage', refresh); // sign-in / sign-out in another tab
    return () => {
      window.removeEventListener(USER_UPDATED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  // Stores a completed session (login, MFA verification or MFA enrolment).
  const completeSession = (data) => {
    if (!data?.token || !data?.user) return false;
    setUser(data.user);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    window.dispatchEvent(new Event(USER_UPDATED_EVENT));
    return true;
  };

  // Returns { ok } for a full session, or { mfa: 'verify' | 'setup', mfaToken }
  // when the account still has to pass (or enrol in) two-factor authentication.
  const login = async (email, password) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.login(email, password);
      // methods / email_hint / email tell the second step which codes it can ask for.
      if (data.mfa_required) return { ok: false, mfa: 'verify', mfaToken: data.mfa_token, mfaInfo: data };
      if (data.mfa_setup_required) return { ok: false, mfa: 'setup', mfaToken: data.mfa_token, mfaInfo: data };
      return { ok: completeSession(data) };
    } catch (err) {
      setError(err.message);
      return { ok: false, error: err.message };
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    // Ends this device's session on the server (My sessions); the request
    // carries the token before it is cleared below. Best effort.
    if (api.token) api.post('/auth/logout', {}).catch(() => {});
    setUser(null);
    api.clearToken();
    localStorage.removeItem(USER_KEY);
    window.dispatchEvent(new Event(USER_UPDATED_EVENT));
  };

  return { user, loading, error, login, logout, completeSession };
};
