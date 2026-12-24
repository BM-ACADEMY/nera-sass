import { Bell, BellOff, CheckCheck, CircleAlert, Info, RefreshCw, TriangleAlert } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useNotices } from '../../hooks/useNotices.js';
import './NotificationBell.css';

const severityStyle = {
  critical: [CircleAlert, 'bg-rose-50 text-rose-700'],
  warning: [TriangleAlert, 'bg-amber-50 text-amber-700'],
  info: [Info, 'bg-teal-50 text-teal-700'],
};

export default function NotificationBell() {
  const { notices, unread, loading, failed, reload, open, markAllRead } = useNotices();
  return (
    <DropdownMenu modal={false} onOpenChange={shown => { if (shown) reload(); }}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          className="notice-bell relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-background text-slate-600 transition-colors duration-200 outline-none hover:border-slate-300 hover:bg-card hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-[color:var(--brand-text,var(--color-teal-600))] data-[state=open]:border-teal-200 data-[state=open]:bg-[color:var(--brand-50,var(--color-teal-50))] data-[state=open]:text-[color:var(--brand-text,var(--color-teal-800))]">
          <Bell size={18} />
          {unread > 0 && (
            <span key={unread} className="notice-count absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-rose-600 px-1 text-[10px] leading-4 font-bold text-white ring-2 ring-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} collisionPadding={12} aria-label="Notifications"
        className="notice-panel flex max-h-[min(32rem,var(--radix-dropdown-menu-content-available-height))] w-[min(24rem,calc(100vw-24px))] flex-col rounded-2xl p-0 shadow-xl shadow-slate-900/10">
        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-border px-4 py-3">
          <DropdownMenuLabel className="p-0 text-base">Notifications</DropdownMenuLabel>
          {unread > 0 && (
            <DropdownMenuItem className="gap-1 px-1 text-xs font-medium text-[color:var(--brand-text,var(--color-teal-800))]" onSelect={event => {
              event.preventDefault();
              markAllRead();
            }}>
              <CheckCheck /> Mark all as read
            </DropdownMenuItem>
          )}
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {loading && (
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
            <DropdownMenuItem className="justify-center gap-2 py-5 text-sm" onSelect={event => {
              event.preventDefault();
              reload();
            }}>
              <RefreshCw /> Couldn’t refresh notifications. Retry
            </DropdownMenuItem>
          )}
          {!loading && !failed && !notices.length && (
            <div role="status" className="flex flex-col items-center gap-2 px-5 py-10 text-center">
              <span className="mb-1 grid size-12 place-items-center rounded-full bg-teal-50 text-teal-700"><BellOff size={22} /></span>
              <strong className="text-sm font-semibold">You’re all caught up</strong>
              <span className="text-xs text-muted-foreground">New workspace alerts will appear here.</span>
            </div>
          )}
          {notices.map((notice, index) => {
            const [Icon, color] = severityStyle[notice.severity] || severityStyle.info;
            return (
              <DropdownMenuItem key={notice.id} onSelect={event => {
                if (!notice.action_path) event.preventDefault();
                open(notice);
              }} style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }}
                className={`notice-row items-start gap-3 rounded-none border-b border-border px-4 py-4 last:border-0 focus:bg-slate-100 ${notice.read ? '' : 'bg-teal-50/40'}`}>
                <span className={`grid size-9 shrink-0 place-items-center rounded-full ${color}`}><Icon /></span>
                <span className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
                  <span className={notice.read ? 'font-medium' : 'font-semibold'}>{notice.title}</span>
                  <span className="text-[13px] leading-5 text-slate-600">{notice.message}</span>
                  {notice.advice && <span className="text-xs leading-5 text-slate-600">{notice.advice}</span>}
                  {notice.created_at && <time className="mt-1 text-xs text-muted-foreground" dateTime={notice.created_at}>
                    {new Date(notice.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  </time>}
                </span>
                {!notice.read && <span aria-label="Unread" className="mt-1.5 size-2 shrink-0 rounded-full bg-teal-600" />}
              </DropdownMenuItem>
            );
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
