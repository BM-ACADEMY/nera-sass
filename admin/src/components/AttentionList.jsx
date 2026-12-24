import React, { useEffect, useState } from 'react';
import { FiCheckCircle, FiChevronRight } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { Panel } from './layout/PageKit';

const DOTS = { critical: 'bg-red-500', warning: 'bg-amber-500', info: 'bg-sky-500' };
const FIRST = 5;

/**
 * "Needs your attention": every open customer notice across workspaces
 * (template rejected, wallet low, number quality drop, setup unfinished,
 * payment failed), worst first. The same problems the customer sees in their
 * Notices box.
 */
const AttentionList = ({ onOpenWorkspace }) => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => axiosClient.get('/admin/attention')
      .then((res) => { if (alive) { setData(res.data); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); });
    load();
    const timer = setInterval(load, 60000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  if (failed && !data) return null;
  const items = data?.items || [];
  const shown = all ? items : items.slice(0, FIRST);
  return (
    <Panel title="Needs your attention" text="Open problems in customer workspaces. They close by themselves when fixed."
      action={items.length > 0 && <Badge variant="danger">{items.length}</Badge>}>
      {!data && <div role="status" aria-label="Loading" className="flex flex-col gap-3 px-5 py-5 sm:px-6"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-4 w-3/5" /></div>}
      {data && !items.length && <div className="flex items-center gap-2 px-5 py-5 text-sm text-muted-foreground sm:px-6"><FiCheckCircle className="text-green-600" /> Nothing needs attention.</div>}
      {items.length > 0 && (
        <ul className="mt-4 divide-y divide-border border-t border-border">
          {shown.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => onOpenWorkspace?.(item.tenant_id)}
                className="group flex w-full cursor-pointer items-start gap-3 px-5 py-3 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-6">
                <span aria-hidden="true" className={cn('mt-1.5 size-2 shrink-0 rounded-full', DOTS[item.severity] || 'bg-slate-400')} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-900">
                    {item.workspace} <Badge variant="muted">{item.label}</Badge>
                    {item.email_problem && <Badge variant="warning">Email not delivered</Badge>}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-muted-foreground">{item.title}. {item.message}</span>
                </span>
                <FiChevronRight className="mt-1 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length > FIRST && (
        <button type="button" onClick={() => setAll(!all)} className="cursor-pointer rounded-b-2xl border-t border-border px-5 py-3 text-sm font-medium text-primary hover:bg-muted/60">
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </Panel>
  );
};

export default AttentionList;
