import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import axiosClient from '../../api/axiosClient';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { STATUS_META, audienceText, errorText, formatNumber, formatTime, isActive, statusOf } from './helpers';

const POLL_MS = 3000;
const PAGE = 200;

// How far one person's message got.
const stateOf = (r) => {
  if (r.status === 'sent') {
    if (r.replied_at) return ['Replied', 'purple'];
    if (r.read_at) return ['Read', 'info'];
    return r.delivered_at ? ['Delivered', 'success'] : ['Sent', 'secondary'];
  }
  return { failed: ['Failed', 'danger'], skipped: ['Skipped', 'muted'], cancelled: ['Not sent', 'muted'] }[r.status] || ['Waiting', 'warning'];
};
const FILTERS = [
  ['all', 'All', () => true],
  ['sent', 'Sent', (r) => r.status === 'sent'],
  ['failed', 'Failed', (r) => r.status === 'failed'],
  ['skipped', 'Skipped', (r) => ['skipped', 'cancelled'].includes(r.status)],
];

/** Live progress while a campaign sends, and its delivery report afterwards. */
const CampaignReport = ({ campaignId, onClose }) => {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all');
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    if (!campaignId) return undefined;
    let timer = null;
    let stopped = false;
    const load = async () => {
      let again = true;
      try {
        const res = await axiosClient.get(`/admin/campaigns/${campaignId}/report`);
        if (stopped) return;
        setData(res.data);
        again = isActive(res.data.campaign);
      } catch (err) {
        if (stopped) return;
        if (err.response?.status === 404) {
          toast.error(errorText(err, 'This campaign was not found'));
          onClose();
          return;
        }
        // A passing connection problem: the next round tries again.
      }
      if (again) timer = setTimeout(load, POLL_MS);
    };
    setData(null);
    setFilter('all');
    setShown(PAGE);
    load();
    return () => { stopped = true; clearTimeout(timer); };
  }, [campaignId]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = data?.campaign;
  const counts = c?.counts;
  const part = (n) => `${counts?.total ? (n / counts.total) * 100 : 0}%`;
  const meta = c && (STATUS_META[statusOf(c)] || STATUS_META.scheduled);
  const rows = data ? data.recipients.filter(FILTERS.find(([key]) => key === filter)[2]) : [];

  return (
    <Dialog open={Boolean(campaignId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[760px]">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6 leading-snug">{c?.name || 'Campaign'} {meta && <Badge variant={meta.variant}>{meta.label}</Badge>}</DialogTitle>
          <DialogDescription>{c ? `${c.template_name} · ${audienceText(c.audience)} · ${formatTime(c.launched_at || c.scheduled_at || c.created_at)}` : 'Loading…'}</DialogDescription>
        </DialogHeader>
        {!data ? <Skeleton className="h-64 rounded-lg" /> : (
          <>
            {c.error && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-700">{c.error}</p>}
            {isActive(c) && (
              <div>
                <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
                  <span>{formatNumber(counts.total - counts.queued)} of {formatNumber(counts.total)} processed</span>
                  <span>You can close this; sending continues.</span>
                </div>
                <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-200">
                  <div className="bg-green-500 transition-[width] duration-500" style={{ width: part(counts.sent) }} />
                  <div className="bg-red-500 transition-[width] duration-500" style={{ width: part(counts.failed) }} />
                  <div className="bg-slate-400 transition-[width] duration-500" style={{ width: part(counts.skipped) }} />
                </div>
                {c.waiting_until && <p className="mt-2 text-xs text-amber-700">Waiting. The next messages go out from {formatTime(c.waiting_until)}.</p>}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {['sent', 'delivered', 'read', 'replied', 'failed', 'skipped'].map((key) => (
                <div key={key} className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                  <div className={cn('text-lg font-bold tabular-nums', key === 'failed' && counts.failed > 0 && 'text-red-600')}>{formatNumber(counts[key])}</div>
                  <div className="text-xs text-muted-foreground capitalize">{key}</div>
                </div>
              ))}
            </div>
            {data.recipients.length > 0 && (
              <>
                <div className="flex flex-wrap gap-1">
                  {FILTERS.map(([key, label, test]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={filter === key}
                      onClick={() => { setFilter(key); setShown(PAGE); }}
                      className={cn('cursor-pointer rounded-md px-2.5 py-1 text-[13px] font-semibold', filter === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}
                    >
                      {label} ({formatNumber(data.recipients.filter(test).length)})
                    </button>
                  ))}
                </div>
                <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Phone</TableHead><TableHead>Status</TableHead><TableHead>Sent</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {rows.slice(0, shown).map((r) => {
                        const [label, variant] = stateOf(r);
                        return (
                          <TableRow key={r.wa_id}>
                            <TableCell>{r.name || '—'}</TableCell>
                            <TableCell className="tabular-nums">+{r.wa_id}</TableCell>
                            <TableCell className="whitespace-normal"><Badge variant={variant}>{label}</Badge>{r.error && <div className="mt-1 max-w-72 text-xs break-words text-muted-foreground">{r.error}</div>}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{r.sent_at ? formatTime(r.sent_at) : '—'}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {!rows.length && <p className="p-4 text-sm text-muted-foreground">Nobody in this group.</p>}
                  {rows.length > shown && <button type="button" onClick={() => setShown((n) => n + PAGE)} className="w-full cursor-pointer p-3 text-sm font-semibold text-primary hover:bg-muted">Show more ({formatNumber(rows.length - shown)})</button>}
                </div>
              </>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default CampaignReport;
