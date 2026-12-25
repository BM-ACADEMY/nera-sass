import { useCallback, useEffect, useRef, useState } from 'react';
import { api, setPlanLockedHandler } from '../services/api.js';
import { BILLING_CHANGED } from '../utils/renewals.js';

const FOCUS_GAP_MS = 5000;
const LONGEST_TIMER_MS = 12 * 60 * 60 * 1000;

/**
 * GET /api/tenant for the whole app, kept up to date: after a payment, a change
 * by staff (socket event workspace:changed), when the tab gets the focus, when
 * the plan ends, and when a request is refused because of the plan. A failed
 * reload keeps what is on screen. `isPageLocked(data)`: is the open page locked now.
 */
export function useWorkspace(isPageLocked) {
  const [workspace, setWorkspace] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const running = useRef(null);
  const queued = useRef(null);
  const loadedAt = useRef(0);
  const has = useRef(false);

  const run = useCallback(() => {
    loadedAt.current = Date.now();
    running.current = api.getTenant().then((data) => {
      if (!['full', 'api_only'].includes(data?.tenant?.workspace_type)) throw new Error('Missing workspace type');
      if (data.plan_access?.unavailable) throw new Error('Plan could not be read');
      has.current = true;
      setFailed(false);
      setWorkspace((now) => (JSON.stringify(now) === JSON.stringify(data) ? now : data));
      return data;
    }).catch(() => { if (!has.current) setFailed(true); return null; }).finally(() => { running.current = null; });
    return running.current;
  }, []);
  // One request at a time; what changes during one is read by a second one.
  const reload = useCallback(() => {
    if (!running.current) return run();
    queued.current ||= running.current.then(() => { queued.current = null; return run(); });
    return queued.current;
  }, [run]);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    const onFocus = () => { if (!document.hidden && Date.now() - loadedAt.current > FOCUS_GAP_MS) reload(); };
    window.addEventListener(BILLING_CHANGED, reload);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener(BILLING_CHANGED, reload);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [reload]);

  // The end of the plan, or of a section opened for a while.
  const changeAt = workspace?.plan_access?.next_change_at;
  useEffect(() => {
    if (!changeAt) return undefined;
    const left = new Date(changeAt).getTime() - Date.now() + 1000;
    // Past, but still told: this computer's clock is ahead of the server's.
    const timer = setTimeout(() => reload().then(() => setTick((n) => n + 1)), Math.min(left > 0 ? left : 30000, LONGEST_TIMER_MS));
    return () => clearTimeout(timer);
  }, [changeAt, tick, reload]);

  useEffect(() => {
    setPlanLockedHandler(async () => { const data = await reload(); return Boolean(data && isPageLocked(data)); });
    return () => setPlanLockedHandler(null);
  }, [reload, isPageLocked]);

  // `retry` asks again without waiting for a request that got stuck.
  return { workspace, failed, reload, retry: run };
}
