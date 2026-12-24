import { useCallback, useEffect, useRef, useState } from 'react';
import axiosClient from './axiosClient';
import { useLiveEvent } from './realtime';

const EMPTY = { counts: {}, dots: {} };

/**
 * The numbers and dots of the sidebar: one request for all of them, again on
 * every live event and when the tab comes back. `page` is the open one: its dot
 * is cleared on the server, for all of this person's devices. When the request
 * fails the last numbers stay; the menu works without them.
 */
export function useNavCounts(page, enabled) {
  const [data, setData] = useState(EMPTY);
  const timer = useRef(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const res = await axiosClient.get('/admin/nav/counts');
      if (request === latest.current) setData({ counts: res.data.counts || {}, dots: res.data.dots || {} });
    } catch { /* see above */ }
  }, []);
  // Many events close together make one request.
  const refresh = useCallback(() => {
    if (!enabled || timer.current) return;
    timer.current = setTimeout(() => { timer.current = null; load(); }, 500);
  }, [enabled, load]);

  useEffect(() => {
    if (!enabled) return undefined;
    load();
    const onVisible = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { document.removeEventListener('visibilitychange', onVisible); clearTimeout(timer.current); timer.current = null; latest.current += 1; };
  }, [enabled, load, refresh]);
  useLiveEvent('platform_inbox:changed', refresh);
  useLiveEvent('support:changed', refresh);
  useLiveEvent('nav:changed', refresh);

  const isNew = Boolean(data.dots[page]);
  useEffect(() => {
    if (!isNew || document.hidden) return;
    setData((now) => ({ ...now, dots: { ...now.dots, [page]: false } }));
    axiosClient.post('/admin/nav/seen', { page }).catch(() => {});
  }, [isNew, page, data]);
  return data;
}
