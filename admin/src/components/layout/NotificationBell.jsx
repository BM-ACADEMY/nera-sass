import React, { useEffect, useRef, useState } from 'react';
import { FiAlertCircle, FiAlertTriangle, FiBell, FiBellOff, FiCheckCircle, FiInfo, FiLifeBuoy, FiRefreshCw } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { useLiveEvent, useLiveRefresh } from '../../api/realtime';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { relativeTime, fullDateTime } from '../../utils/time';
import './NotificationBell.css';

const LOOK = {
  critical: [FiAlertCircle, 'bg-rose-50 text-rose-700'],
  warning: [FiAlertTriangle, 'bg-amber-50 text-amber-700'],
  info: [FiInfo, 'bg-teal-50 text-teal-700'],
  ticket: [FiLifeBuoy, 'bg-teal-50 text-teal-700'],
};

// Read marks are kept in this browser, per admin: the server's own mark
// belongs to the customer's bell.
const readIds = (key) => {
  try {
    const ids = JSON.parse(localStorage.getItem(key));
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
};

const fromAlert = (a) => ({ id: `a${a.id}`, kind: a.severity, title: `${a.workspace}: ${a.label}`, text: a.message || a.title, at: a.created_at, path: `/dashboard/workspaces/${a.tenant_id}` });
const fromTicket = (t) => ({ id: `t${t.id}`, kind: 'ticket', title: `Open ticket ${t.ticket_no}`, text: [t.customer, t.subject].filter(Boolean).join(': '), at: t.created_at || t.last_activity_at, path: `/dashboard/support-tickets/${t.id}` });

/** Open problems in customer workspaces and open support tickets, newest first. */
export default function NotificationBell({ userId, canSupport, onOpen }) {
  const key = `adminReadNotices:${userId}`;
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [read, setRead] = useState(() => readIds(key));
  const latest = useRef(0);

  const load = async () => {
    const request = ++latest.current; // an older, slower answer must not win
    try {
      const [alerts, tickets] = await Promise.all([
        axiosClient.get('/admin/attention'),
        canSupport ? axiosClient.get('/admin/support/tickets', { params: { status: 'open', range: 'all', limit: 20 } }) : null,
      ]);
      if (request !== latest.current) return;
      setItems([...(alerts.data.items || []).map(fromAlert), ...(tickets?.data.tickets || []).map(fromTicket)]
        .sort((a, b) => new Date(b.at) - new Date(a.at)));
      setFailed(false);
    } catch {
      if (request === latest.current) setFailed(true);
    }
  };
  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => { latest.current += 1; clearInterval(timer); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLiveRefresh(load);
  useLiveEvent('support:changed', load);

  const markRead = (ids) => {
    const next = [...new Set([...readIds(key), ...ids])].slice(-500);
    localStorage.setItem(key, JSON.stringify(next));
    setRead(next);
  };
  const rows = items || [];
  const unread = rows.filter((n) => !read.includes(n.id)).length;

  return (
    <DropdownMenu modal={false} onOpenChange={(shown) => { if (shown) load(); }}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          className="notice-bell relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-background text-slate-600 transition-colors duration-200 outline-none hover:border-slate-300 hover:bg-card hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-[color:var(--brand-600,var(--color-teal-600))] data-[state=open]:border-[color:var(--brand-200,var(--color-teal-200))] data-[state=open]:bg-[color:var(--brand-50,var(--color-teal-50))] data-[state=open]:text-[color:var(--brand-text,var(--color-teal-800))]">
          <FiBell className="size-[18px]" />
          {unread > 0 && (
            <span key={unread} className="notice-count absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-rose-600 px-1 text-[10px] leading-4 font-bold text-white ring-2 ring-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} collisionPadding={12} aria-label="Notifications"
        className="notice-panel flex max-h-[min(32rem,var(--radix-dropdown-menu-content-available-height))] w-[min(24rem,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl p-0 shadow-xl shadow-slate-900/10">
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-1 border-b border-border px-4 py-2">
          <span className="text-base font-semibold">Notifications</span>
          {unread > 0 && (
            <DropdownMenuItem className="gap-1 px-1 text-xs font-medium text-[color:var(--brand-text,var(--color-teal-800))]" onSelect={(e) => { e.preventDefault(); markRead(rows.map((n) => n.id)); }}>
              <FiCheckCircle /> Mark all as read
            </DropdownMenuItem>
          )}
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {!items && !failed && (
            <div role="status" aria-label="Loading notifications" className="divide-y divide-border">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex gap-3 px-4 py-4">
                  <Skeleton className="size-9 rounded-full" />
                  <div className="flex flex-1 flex-col gap-2 pt-1"><Skeleton className="h-3.5 w-1/2" /><Skeleton className="h-3 w-full" /></div>
                </div>
              ))}
            </div>
          )}
          {failed && (
            <DropdownMenuItem className="justify-center gap-2 py-5 text-sm" onSelect={(e) => { e.preventDefault(); load(); }}>
              <FiRefreshCw /> Couldn’t refresh notifications. Retry
            </DropdownMenuItem>
          )}
          {items && !failed && !rows.length && (
            <div role="status" className="flex flex-col items-center gap-2 px-5 py-10 text-center">
              <FiBellOff className="mb-1 size-6 text-slate-400" />
              <strong className="text-sm font-semibold">You’re all caught up</strong>
              <span className="text-xs text-muted-foreground">Workspace problems and open tickets appear here.</span>
            </div>
          )}
          {rows.map((n, index) => {
            const [Icon, color] = LOOK[n.kind] || LOOK.info;
            const seen = read.includes(n.id);
            return (
              <DropdownMenuItem key={n.id} onSelect={() => { markRead([n.id]); onOpen(n.path); }} style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }}
                className={cn('notice-row items-start gap-3 rounded-none border-b border-border px-4 py-4 last:border-0 focus:bg-slate-100', !seen && 'bg-teal-50/40')}>
                <span className={cn('grid size-9 shrink-0 place-items-center rounded-full', color)}><Icon className="size-4 text-current" /></span>
                <span className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
                  <span className={seen ? 'font-medium' : 'font-semibold'}>{n.title}</span>
                  <span className="text-[13px] leading-5 text-slate-600">{n.text}</span>
                  {n.at && <time className="text-xs text-muted-foreground" dateTime={n.at} title={fullDateTime(n.at)}>{relativeTime(n.at)}</time>}
                </span>
                {!seen && <span aria-label="Unread" className="mt-1.5 size-2 shrink-0 rounded-full bg-teal-600" />}
              </DropdownMenuItem>
            );
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
