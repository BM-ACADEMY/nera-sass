import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';

const EMPTY = { counts: {}, dots: {} };

/**
 * The numbers and dots of the sidebar: one request for all of them. The server
 * answers only for pages this person may open. `page` is the open one: its dot
 * is cleared on the server, for all of this person's devices. When the request
 * fails the last numbers stay; the menu works without them. Returns `refresh`
 * for the live events.
 */
export function useNavCounts(page) {
  const [data, setData] = useState(EMPTY);
  const timer = useRef(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const answer = await api.get('/nav/counts');
      if (request === latest.current) setData({ counts: answer.counts || {}, dots: answer.dots || {} });
    } catch { /* see above */ }
  }, []);
  // Many events close together make one request.
  const refresh = useCallback(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => { timer.current = null; load(); }, 500);
  }, [load]);

  useEffect(() => {
    load();
    const onVisible = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { document.removeEventListener('visibilitychange', onVisible); clearTimeout(timer.current); timer.current = null; latest.current += 1; };
  }, [load, refresh]);

  const isNew = Boolean(data.dots[page]);
  useEffect(() => {
    if (!isNew || document.hidden) return;
    setData((now) => ({ ...now, dots: { ...now.dots, [page]: false } }));
    api.post('/nav/seen', { page }).catch(() => {});
  }, [isNew, page, data]);
  return { ...data, refresh };
}
