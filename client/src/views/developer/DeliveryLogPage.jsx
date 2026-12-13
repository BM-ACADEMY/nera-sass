import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FiChevronLeft, FiChevronRight, FiDownload, FiList, FiRefreshCw, FiSearch } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { FormRow } from '../settings/SettingsKit.jsx';
import { when, logCsv, logQuery, pageCount, LOG_PAGE_SIZE, STATUS_BADGE, STATUS_LABELS, TYPE_LABELS } from './developerPolicy.js';
import { CopyButton, LoadError, PageHeader } from './DeveloperKit.jsx';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const EMPTY = { phone: '', type: 'all', status: 'all', api_key_id: 'all', from: '', to: '' };

// Developer > Delivery Log: GET /api/api-keys/messages (numbers masked by the
// server; the log never holds codes or message text).
export default function DeliveryLogPage() {
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [keys, setKeys] = useState([]);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [open, setOpen] = useState(null);
  const [doneKey, setDoneKey] = useState('');
  // Loading while the answer for the current filters, page and refresh is out.
  const requestKey = `${logQuery(filters, page)}|${reloadKey}`;
  const loading = doneKey !== requestKey;
  const load = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => { api.getApiKeys().then((d) => setKeys(d.keys || [])).catch(() => {}); }, []);

  useEffect(() => {
    let active = true;
    const request = requestKey;
    api.getApiMessages(logQuery(filters, page))
      .then((d) => { if (active) { setData({ ...d, request }); setError(''); } })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Please check your connection and try again.');
        if (data) toast.error(err.message || 'Could not load the delivery log.');
      })
      .finally(() => { if (active) setDoneKey(request); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  if (error && !data) return <LoadError title="The delivery log could not be loaded" error={error} onRetry={load} />;

  const apply = (event) => { event.preventDefault(); setPage(1); setFilters(draft); };
  const clear = () => { setDraft(EMPTY); setPage(1); setFilters(EMPTY); };
  const set = (field) => (value) => setDraft((d) => ({ ...d, [field]: value?.target ? value.target.value : value }));
  const rows = data?.messages || [];
  const pages = pageCount(data?.total);

  // The rows on this page, as the filters show them.
  const exportCsv = () => {
    const blob = new Blob(['\uFEFF', logCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `getnera-delivery-log-page-${page}.csv` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex max-w-6xl flex-col gap-5 p-4 md:p-8">
      <PageHeader icon={FiList} title="Delivery Log" text="Every OTP and notification sent through your API keys, newest first. Numbers are masked; codes are never shown.">
        <Button variant="outline" disabled={!rows.length} onClick={exportCsv}><FiDownload /> Export CSV</Button>
      </PageHeader>

      <Card className="px-5 py-4">
        <form onSubmit={apply} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FormRow label="Number" htmlFor="log-phone">
            <Input id="log-phone" value={draft.phone} inputMode="numeric" placeholder="Last digits, e.g. 3210" onChange={set('phone')} />
          </FormRow>
          <FormRow label="Type">
            <Select value={draft.type} onValueChange={set('type')}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="otp">OTP</SelectItem>
                <SelectItem value="notification">Notification</SelectItem>
              </SelectContent>
            </Select>
          </FormRow>
          <FormRow label="Status">
            <Select value={draft.status} onValueChange={set('status')}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="sent">Sent</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
                <SelectItem value="refused">Refused</SelectItem>
              </SelectContent>
            </Select>
          </FormRow>
          <FormRow label="API key">
            <Select value={draft.api_key_id} onValueChange={set('api_key_id')}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All keys</SelectItem>
                {keys.map((k) => <SelectItem key={k.id} value={String(k.id)}>{k.name}{k.revoked_at ? ' (revoked)' : ''}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormRow>
          <FormRow label="From" htmlFor="log-from"><Input id="log-from" type="date" value={draft.from} onChange={set('from')} /></FormRow>
          <FormRow label="To" htmlFor="log-to"><Input id="log-to" type="date" value={draft.to} onChange={set('to')} /></FormRow>
          <div className="flex gap-2 lg:col-span-2">
            <Button type="submit"><FiSearch /> Apply</Button>
            <Button type="button" variant="outline" onClick={clear}>Clear</Button>
            <Button type="button" variant="ghost" onClick={load} aria-label="Refresh"><FiRefreshCw /></Button>
          </div>
        </form>
      </Card>

      <Card className="gap-0 py-0">
        {!data ? (
          <div className="flex flex-col gap-2 p-5"><Skeleton className="h-8 rounded-md" /><Skeleton className="h-8 rounded-md" /><Skeleton className="h-8 rounded-md" /></div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">No messages match these filters.</p>
        ) : (
          <Table className={loading ? 'opacity-60' : undefined}>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Number</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Template</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>API key</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} className="cursor-pointer align-top" onClick={() => setOpen(row)}>
                  <TableCell className="whitespace-nowrap">{when(row.time)}</TableCell>
                  <TableCell className="font-mono text-xs">{row.phone}</TableCell>
                  <TableCell>{TYPE_LABELS[row.type] || row.type}</TableCell>
                  <TableCell className="max-w-56 whitespace-normal">
                    <span className="break-all">{row.template || '—'}</span>
                  </TableCell>
                  <TableCell className="max-w-72 whitespace-normal">
                    <Badge variant={STATUS_BADGE[row.status] || 'muted'}>{STATUS_LABELS[row.status] || row.status}</Badge>
                    {row.status !== 'sent' && row.reason_text && <div className="mt-1 text-xs text-muted-foreground">{row.reason_text}</div>}
                  </TableCell>
                  <TableCell>{row.api_key || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {data && (
        <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>{(data.total ?? 0).toLocaleString('en-IN')} messages · {LOG_PAGE_SIZE} a page</span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}><FiChevronLeft /> Previous</Button>
            <span className="tabular-nums">Page {page} of {pages}</span>
            <Button size="sm" variant="outline" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}>Next <FiChevronRight /></Button>
          </div>
        </div>
      )}

      <Sheet open={Boolean(open)} onOpenChange={(next) => { if (!next) setOpen(null); }}>
        <SheetContent className="overflow-y-auto">
          {open && <MessageDetail row={open} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function MessageDetail({ row }) {
  const items = [
    ['Time', when(row.time)],
    ['Number', <span className="font-mono">{row.phone}</span>],
    ['Type', TYPE_LABELS[row.type] || row.type],
    ['Template', row.template || '—'],
    ['Status', <Badge variant={STATUS_BADGE[row.status] || 'muted'}>{STATUS_LABELS[row.status] || row.status}</Badge>],
    ['API key', row.api_key || '—'],
    ['Message id', <span className="font-mono">{row.id}</span>],
  ];
  const devText = [row.reason && `code: ${row.reason}`, row.detail && `detail: ${row.detail}`].filter(Boolean).join('\n');
  return (
    <>
      <SheetHeader>
        <SheetTitle>Message details</SheetTitle>
        <SheetDescription>{row.status === 'sent' ? 'Sent to WhatsApp.' : (row.reason_text || 'This message did not go out.')}</SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4 pb-6">
        <dl className="divide-y divide-border text-sm">
          {items.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right break-all">{value}</dd>
            </div>
          ))}
        </dl>
        {devText && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold">For developers</span>
              <CopyButton text={devText} />
            </div>
            <pre className="rounded-md border bg-muted px-3 py-2.5 font-mono text-xs whitespace-pre-wrap break-all">{devText}</pre>
          </div>
        )}
      </div>
    </>
  );
}
