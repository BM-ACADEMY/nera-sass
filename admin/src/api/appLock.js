import { useEffect, useSyncExternalStore } from 'react';
import axiosClient from './axiosClient';
import { getLocked, reportWait, setLocked, stillFresh, subscribeLocked } from './lockState';

// App lock of this login on this device. Tabs tell each other over a
// BroadcastChannel; the password only ever goes to the server.

const HINT = 'getnera_app_lock'; // '1': on. A refresh then asks the server before it shows anything.
const USE_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel'];

let state = null; // the server's last answer, null before the first
let deadline = null; // this computer's time at which it locks
const listeners = new Set();
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('getnera_app_lock') : null;

export const lockExpected = () => { try { return localStorage.getItem(HINT) === '1'; } catch { return false; } };

function apply(next, { tell = true } = {}) {
  state = next;
  deadline = next?.enabled && next.locks_in_ms !== null ? Date.now() + next.locks_in_ms : null;
  try { if (next?.enabled) localStorage.setItem(HINT, '1'); else localStorage.removeItem(HINT); } catch { /* storage refused: a refresh shows the page until the server answers 423 */ }
  setLocked(Boolean(next?.locked));
  listeners.forEach((listener) => listener());
  if (tell) channel?.postMessage({ token: localStorage.getItem('adminToken'), state: next });
  return next;
}
if (channel) {
  channel.onmessage = ({ data }) => { if (data?.token && data.token === localStorage.getItem('adminToken')) apply(data.state, { tell: false }); };
}

const send = async (path, body = {}) => apply((await axiosClient.post(`/app-lock/${path}`, body)).data);
export const loadLock = async (options) => apply((await axiosClient.get('/app-lock')).data, options);
export const enableLock = (password) => send('enable', { password });
export const changeLockPassword = (current, password) => send('password', { current_password: current, password });
export const disableLock = (current) => send('disable', { current_password: current });
export const setLockTimeout = (minutes) => send('timeout', { timeout_minutes: minutes });
export const lockNow = () => send('lock');
export const unlock = (password) => send('unlock', { password });

const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const useLockState = () => useSyncExternalStore(subscribe, () => state);
export const useLocked = () => useSyncExternalStore(subscribeLocked, getLocked);

/** While app lock is on: reports real use and locks when the time is up. */
export function useLockTimer() {
  const enabled = Boolean(useLockState()?.enabled);
  const locked = useLocked();
  useEffect(() => {
    if (!enabled || locked) return undefined;
    let last = 0;
    let usedAt = 0;
    let timer = null;
    const report = () => {
      timer = null;
      if (!stillFresh(usedAt, Date.now())) return;
      last = Date.now();
      // 423 locks through axiosClient; anything else leaves the server's time as it is.
      send('activity').catch(() => {});
    };
    const check = () => {
      if (deadline === null || Date.now() < deadline) return;
      // Hide everything first; LockGate then asks the server.
      deadline = null;
      setLocked(true);
    };
    const onUse = (event) => {
      if (!event.isTrusted) return;
      check(); // the first movement after sleep finds the time already up
      if (getLocked()) return;
      usedAt = Date.now();
      if (!timer) timer = setTimeout(report, reportWait(last, usedAt));
    };
    const onVisible = () => { if (!document.hidden) { check(); if (!getLocked()) loadLock({ tell: false }).catch(() => {}); } };
    const clock = setInterval(check, 1000);
    USE_EVENTS.forEach((name) => window.addEventListener(name, onUse, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(clock);
      clearTimeout(timer);
      USE_EVENTS.forEach((name) => window.removeEventListener(name, onUse, { capture: true }));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, locked]);
}
