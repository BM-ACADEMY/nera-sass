import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FiArrowDown, FiArrowUp, FiCheck, FiChevronDown, FiSearch, FiStar } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { useLiveEvent } from '../../api/realtime';
import { fullDateTime } from '../../utils/time';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { Empty, ErrorCard, PageHeader, TableSkeleton } from '../layout/PageKit';
import SupportCharts, { RangeSelect } from './SupportCharts';
import { CHANNELS, STATUSES, StatusDot, TYPES, daysAgo, errorText } from './supportFormat';

const PAGE_SIZE = 10;
const COLUMNS = [
  ['ticket_no', 'Ticket ID'], ['subject', 'Subject'], ['customer', 'Customer'], ['type', 'Type'],
  ['status', 'Status'], ['last_activity_at', 'Last active'], ['channel', 'Channel'],
];
const CHANNEL_NAMES = Object.fromEntries(Object.entries(CHANNELS).map(([key, { label }]) => [key, label]));
const START = { search: '', range: 'week', type: '', status: '', channel: '', starred: false, sort: 'last_activity_at', order: 'desc', page: 1 };

const chip = (active) => cn('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors',
  active ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-border bg-card text-slate-600 hover:bg-muted');

const FilterChip = ({ label, options, value, onChange }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" className={chip(Boolean(value))}>{value ? `${label}: ${options[value]}` : label}<FiChevronDown className="size-3.5" /></button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start">
      {Object.entries({ '': 'All', ...options }).map(([key, name]) => (
        <DropdownMenuItem key={key || 'all'} onSelect={() => onChange(key)}><FiCheck className={value === key ? '' : 'invisible'} /> {name}</DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);

// Up to five page numbers around the current one.
function pageNumbers(page, pages) {
  const first = Math.max(1, Math.min(page - 2, pages - 4));
  return Array.from({ length: Math.min(5, pages) }, (_, i) => first + i);
}

const plural = (n) => `${n} ticket${n === 1 ? '' : 's'}`;

const SupportTicketsView = ({ onOpen }) => {
  const [query, setQuery] = useState(START);
  const [draft, setDraft] = useState({ search: '', range: 'week' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current; // an older, slower answer must not win
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries({ ...query, limit: PAGE_SIZE }).filter(([, v]) => v !== '' && v !== false));
      const res = await axiosClient.get('/admin/support/tickets', { params });
      if (request !== latest.current) return;
      const last = Math.max(1, Math.ceil(res.data.total / PAGE_SIZE));
      if (query.page > last) { // the page emptied meanwhile
        setQuery((q) => ({ ...q, page: last }));
        return;
      }
      setData(res.data);
      setSelected((ids) => ids.filter((id) => res.data.tickets.some((t) => t.id === id)));
      setError('');
    } catch (err) {
      if (request !== latest.current) return;
      setError(errorText(err, 'Could not load the tickets'));
    }
    setLoading(false);
  }, [query]);
  useEffect(() => { load(); }, [load]);
  useLiveEvent('support:changed', load);

  const change = (next) => { setSelected([]); setQuery((q) => ({ ...q, page: 1, ...next })); };
  const sortBy = (key) => change({ sort: key, order: query.sort === key && query.order === 'asc' ? 'desc' : 'asc' });
  const tickets = data?.tickets || [];
  const total = data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selectable = tickets.filter((t) => ['open', 'in_progress'].includes(t.status)).map((t) => t.id);
  const allSelected = selectable.length > 0 && selectable.every((id) => selected.includes(id));

  const toggleStar = async (ticket) => {
    try {
      await axiosClient.patch(`/admin/support/tickets/${ticket.id}`, { starred: !ticket.starred });
      load();
    } catch (err) {
      toast.error(errorText(err, 'Could not change the star'));
    }
  };

  const resolveSelected = async () => {
    setBusy(true);
    const results = await Promise.allSettled(selected.map((id) => axiosClient.patch(`/admin/support/tickets/${id}`, { status: 'resolved' })));
    const failed = selected.filter((_, i) => results[i].status === 'rejected');
    const done = selected.length - failed.length;
    if (done) toast.success(`${plural(done)} marked resolved`);
    if (failed.length) toast.error(`${plural(failed.length)} could not be changed`);
    setSelected(failed);
    setBusy(false);
    load();
  };

  return (
    <>
      {/* "New Ticket" for staff comes in a later phase. */}
      <PageHeader title="Support tickets" text="Customer requests from email, the support chatbot and the website form." />

      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); change({ search: draft.search.trim(), range: draft.range }); }}>
        <div className="relative min-w-0 flex-1 basis-full sm:basis-60">
          <FiSearch className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <Input value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} placeholder="Search ticket ID, subject or customer" aria-label="Search tickets" className="pl-9" />
        </div>
        <RangeSelect value={draft.range} onChange={(range) => setDraft({ ...draft, range })} label="Last active" />
        <Button type="submit"><FiSearch /> Search</Button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <FilterChip label="Type" options={TYPES} value={query.type} onChange={(type) => change({ type })} />
        <FilterChip label="Status" options={STATUSES} value={query.status} onChange={(status) => change({ status })} />
        <FilterChip label="Channel" options={CHANNEL_NAMES} value={query.channel} onChange={(channel) => change({ channel })} />
        <button type="button" aria-pressed={query.starred} className={chip(query.starred)} onClick={() => change({ starred: !query.starred })}><FiStar className="size-3.5" /> Starred</button>
        {selected.length > 0 && (
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-muted-foreground">{selected.length} selected</span>
            <Button size="sm" disabled={busy} onClick={resolveSelected}><FiCheck /> {busy ? 'Saving…' : 'Mark resolved'}</Button>
          </div>
        )}
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        {error && !data && <ErrorCard title="Could not load the tickets" error={error} onRetry={load} className="rounded-none border-0" />}
        {error && data && <div role="alert" className="flex flex-wrap items-center gap-3 border-b bg-red-50 px-5 py-3 text-sm text-red-700">{error}<Button size="sm" variant="outline" onClick={load}>Try again</Button></div>}
        {!data && loading && <TableSkeleton />}
        {data && !tickets.length && <Empty icon={FiSearch} title="No tickets match these filters" text="Try another period, status or search." />}
        {tickets.length > 0 && (
          <ul className={cn('divide-y divide-border md:hidden', loading && 'opacity-60')}>
            {tickets.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => onOpen(t.id)} className="flex w-full cursor-pointer flex-col gap-1.5 px-5 py-4 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted">
                  <span className="flex w-full items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-blue-700">{t.starred && <FiStar aria-label="Starred" className="size-3.5 fill-amber-400 text-amber-500" />}{t.ticket_no}</span>
                    {daysAgo(t.last_activity_at)}
                  </span>
                  <span className="text-sm font-medium break-words text-slate-900">{t.subject}</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground"><StatusDot status={t.status} />{t.customer || 'Unknown customer'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {tickets.length > 0 && (
          <Table className={cn('max-md:hidden', loading && 'opacity-60')}>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <input type="checkbox" className="size-4 cursor-pointer accent-[color:var(--brand-600,var(--color-teal-700))]" aria-label="Select all unresolved tickets on this page" checked={allSelected} disabled={!selectable.length || busy} onChange={() => setSelected(allSelected ? [] : selectable)} />
                </TableHead>
                {COLUMNS.map(([key, label]) => {
                  const active = query.sort === key;
                  const Arrow = query.order === 'asc' ? FiArrowUp : FiArrowDown;
                  return (
                    <TableHead key={key} aria-sort={active ? `${query.order}ending` : 'none'}>
                      <button type="button" onClick={() => sortBy(key)} className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">{label}<Arrow className={cn('size-3', !active && 'opacity-0')} /></button>
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {tickets.map((t) => (
                <TableRow key={t.id} className="cursor-pointer" onClick={() => onOpen(t.id)}>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" className="size-4 cursor-pointer accent-[color:var(--brand-600,var(--color-teal-700))] disabled:cursor-default" aria-label={`Select ${t.ticket_no}`} checked={selected.includes(t.id)} disabled={busy || !selectable.includes(t.id)}
                      onChange={() => setSelected(selected.includes(t.id) ? selected.filter((id) => id !== t.id) : [...selected, t.id])} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <span className="flex items-center gap-2">
                      <button type="button" aria-label={t.starred ? `Remove star from ${t.ticket_no}` : `Star ${t.ticket_no}`} className="cursor-pointer" onClick={(e) => { e.stopPropagation(); toggleStar(t); }}>
                        <FiStar className={cn('size-4', t.starred ? 'fill-amber-400 text-amber-500' : 'text-slate-300 hover:text-slate-500')} />
                      </button>
                      <button type="button" className="cursor-pointer font-semibold text-blue-700 hover:underline">{t.ticket_no}</button>
                    </span>
                  </TableCell>
                  <TableCell className="max-w-72 truncate" title={t.subject}>{t.subject}</TableCell>
                  <TableCell className="max-w-48 truncate" title={t.customer || undefined}>{t.customer || '—'}</TableCell>
                  <TableCell><Badge variant="muted">{TYPES[t.type] || t.type}</Badge></TableCell>
                  <TableCell><StatusDot status={t.status} /></TableCell>
                  <TableCell className="whitespace-nowrap" title={fullDateTime(t.last_activity_at)}>{daysAgo(t.last_activity_at)}</TableCell>
                  <TableCell><Badge variant={CHANNELS[t.channel]?.badge || 'muted'}>{CHANNELS[t.channel]?.label || t.channel}</Badge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {tickets.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm text-muted-foreground">
            <span>Showing {tickets.length} of {plural(total)}</span>
            <nav aria-label="Pages" className="flex flex-wrap items-center gap-1">
              <Button size="sm" variant="ghost" disabled={query.page <= 1} onClick={() => change({ page: 1 })}>First page</Button>
              {pageNumbers(query.page, pages).map((n) => (
                <Button key={n} size="sm" variant={n === query.page ? 'default' : 'ghost'} aria-current={n === query.page ? 'page' : undefined} onClick={() => change({ page: n })}>{n}</Button>
              ))}
              <Button size="sm" variant="ghost" disabled={query.page >= pages} onClick={() => change({ page: pages })}>Last page</Button>
            </nav>
          </div>
        )}
      </Card>

      <SupportCharts />
    </>
  );
};

export default SupportTicketsView;
