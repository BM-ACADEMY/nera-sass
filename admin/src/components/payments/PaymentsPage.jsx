import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FiCreditCard, FiX } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { Empty, ErrorCard, Figures, PageHeader, SearchBox, TableSkeleton } from '../layout/PageKit';
import { Amount, InvoiceLink, None, PaymentId, StatusBadge, VIA, When, errorText, rupees, whatFor } from './paymentCells';

const PAGE_SIZE = 50;
const FILTER_KEYS = ['q', 'status', 'purpose', 'workspace_type', 'from', 'to', 'tenant_id'];
const CHOICES = [
  { key: 'status', label: 'Status', all: 'Any status', options: { paid: 'Paid', pending: 'Waiting for Razorpay', unpaid: 'Unpaid', failed: 'Failed' } },
  { key: 'purpose', label: 'Type', all: 'All types', options: { subscription: 'Plans', api_plan: 'API plans', wallet_topup: 'Wallet' } },
  { key: 'workspace_type', label: 'Workspace type', all: 'All workspaces', options: { full: 'Full app', api_only: 'API only' } },
];

const Workspace = ({ payment }) => (
  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
    <Link to={`/dashboard/workspaces/${payment.tenant_id}`} className="font-medium text-[color:var(--brand-text,var(--color-teal-700))] hover:underline">{payment.workspace_name || `Workspace ${payment.tenant_id}`}</Link>
    {payment.workspace_type && <Badge variant={payment.workspace_type === 'api_only' ? 'info' : 'muted'}>{payment.workspace_type === 'api_only' ? 'API only' : 'Full app'}</Badge>}
  </span>
);

// Razorpay payments of every workspace. Read only. The filters live in the
// address, so a filtered list can be bookmarked, shared and refreshed.
const PaymentsPage = ({ tenants = [], refreshKey = 0 }) => {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const get = (key) => params.get(key) || '';
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
  const filtered = FILTER_KEYS.some((key) => params.get(key));

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(get('q'));
  const latest = useRef(0);
  const sentSearch = useRef(get('q')); // the search this page last put in the address

  const change = useCallback((next) => setParams((current) => {
    const updated = new URLSearchParams(current);
    for (const [key, value] of Object.entries({ page: '', ...next })) {
      if (value) updated.set(key, value); else updated.delete(key);
    }
    return updated;
  }, { replace: true }), [setParams]);

  const load = useCallback(async () => {
    const request = ++latest.current; // an older, slower answer must not win
    setLoading(true);
    const current = new URLSearchParams(query);
    const wanted = Object.fromEntries(FILTER_KEYS.filter((key) => current.get(key)).map((key) => [key, current.get(key)]));
    try {
      const res = await axiosClient.get('/admin/billing/payments', { params: { ...wanted, page, limit: PAGE_SIZE } });
      if (request !== latest.current) return;
      const last = Math.max(1, Math.ceil(res.data.total / PAGE_SIZE));
      if (page > last) { change({ page: last > 1 ? String(last) : '' }); return; }
      setData(res.data);
      setError('');
    } catch (err) {
      if (request !== latest.current) return;
      setError(errorText(err, 'Check your connection and try again.'));
    }
    setLoading(false);
  }, [query, page, change]);
  useEffect(() => { load(); }, [load, refreshKey]);

  // Typing searches after a short pause; Back, a link or "Clear" refills the box.
  const urlSearch = get('q');
  useEffect(() => {
    if (urlSearch === sentSearch.current) return;
    sentSearch.current = urlSearch;
    setSearch(urlSearch);
  }, [urlSearch]);
  useEffect(() => {
    const value = search.trim();
    if (value === sentSearch.current) return undefined;
    const timer = setTimeout(() => { sentSearch.current = value; change({ q: value }); }, 350);
    return () => clearTimeout(timer);
  }, [search, change]);

  const clear = () => { sentSearch.current = ''; setSearch(''); setParams({}, { replace: true }); };

  const payments = data?.payments || [];
  const total = data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const tenantId = get('tenant_id');
  const tenantName = tenantId && (tenants.find((t) => String(t.id) === tenantId)?.name || `Workspace ${tenantId}`);

  return (
    <>
      <PageHeader title="Payments" text="Razorpay payments of every workspace, newest first. Plans given by staff are not listed." />

      <Figures loading={!data && loading} className="lg:grid-cols-3" rows={[
        { label: 'Paid', value: data ? rupees(data.totals.paid_paise) : '-', hint: 'Total received, GST included' },
        { label: 'GST', value: data ? rupees(data.totals.gst_paise) : '-', hint: 'Part of the paid total' },
        { label: 'Payments', value: data ? data.totals.count_paid.toLocaleString('en-IN') : '-', hint: 'Paid only' },
      ]} />

      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={search} onChange={setSearch} label="Search payment, order or workspace" className="sm:w-80" />
        {CHOICES.map(({ key, label, all, options }) => (
          <Select key={key} value={options[get(key)] ? get(key) : 'all'} onValueChange={(value) => change({ [key]: value === 'all' ? '' : value })}>
            <SelectTrigger aria-label={label} className="w-full bg-card sm:w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{all}</SelectItem>
              {Object.entries(options).map(([value, name]) => <SelectItem key={value} value={value}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
        ))}
        <div className="flex w-full items-center gap-2 text-sm text-muted-foreground sm:w-auto">
          <Input type="date" aria-label="From date" value={get('from')} max={get('to') || undefined} onChange={(e) => change({ from: e.target.value })} className="h-9 min-w-0 bg-card sm:w-38" />
          to
          <Input type="date" aria-label="To date" value={get('to')} min={get('from') || undefined} onChange={(e) => change({ to: e.target.value })} className="h-9 min-w-0 bg-card sm:w-38" />
        </div>
        {tenantName && (
          <Button size="sm" variant="outline" className="max-w-full rounded-full" aria-label={`Show every workspace, not only ${tenantName}`} onClick={() => change({ tenant_id: '' })}><span className="truncate">{tenantName}</span> <FiX /></Button>
        )}
        {filtered && <Button size="sm" variant="ghost" onClick={clear}>Clear filters</Button>}
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        {error && !data && <ErrorCard title="Could not load the payments" error={error} onRetry={load} className="rounded-none border-0" />}
        {error && data && <div role="alert" className="flex flex-wrap items-center gap-3 border-b bg-red-50 px-5 py-3 text-sm text-red-700">{error}<Button size="sm" variant="outline" onClick={load}>Try again</Button></div>}
        {!data && !error && <TableSkeleton />}
        {data && !payments.length && (filtered
          ? <Empty icon={FiCreditCard} title="No payments match these filters." />
          : <Empty icon={FiCreditCard} title="No online payments yet." />)}

        {payments.length > 0 && (
          <ul className={cn('divide-y divide-border lg:hidden', loading && 'opacity-60')}>
            {payments.map((p) => (
              <li key={p.id} className="flex flex-col gap-2 px-5 py-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <Workspace payment={p} />
                  <div className="shrink-0 text-right"><Amount payment={p} /></div>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">{whatFor(p)} <StatusBadge status={p.status} /></div>
                <div className="text-[13px] text-muted-foreground"><When payment={p} />{VIA[p.fulfilled_by] && <div className="text-xs">Via {VIA[p.fulfilled_by].toLowerCase()}</div>}</div>
                {(p.razorpay_payment_id || p.invoice_id != null) && (
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    {p.razorpay_payment_id && <PaymentId id={p.razorpay_payment_id} />}
                    {p.invoice_id != null && <InvoiceLink payment={p} />}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {payments.length > 0 && (
          <Table className={cn('max-lg:hidden [&_td]:px-3 [&_th]:px-3 [&_td:first-child]:pl-5 [&_th:first-child]:pl-5', loading && 'opacity-60')}>
            <TableHeader>
              <TableRow>
                {['Date & time', 'Workspace', 'What', 'Amount', 'Status', 'Via', 'Razorpay payment id', 'Invoice'].map((name) => <TableHead key={name}>{name}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="whitespace-nowrap"><When payment={p} /></TableCell>
                  <TableCell className="min-w-32 whitespace-normal"><Workspace payment={p} /></TableCell>
                  <TableCell className="min-w-28 whitespace-normal">{whatFor(p)}</TableCell>
                  <TableCell className="whitespace-nowrap"><Amount payment={p} /></TableCell>
                  <TableCell><StatusBadge status={p.status} /></TableCell>
                  <TableCell>{VIA[p.fulfilled_by] || <None />}</TableCell>
                  <TableCell><PaymentId id={p.razorpay_payment_id} /></TableCell>
                  <TableCell><InvoiceLink payment={p} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {payments.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm text-muted-foreground">
            <span>{((page - 1) * PAGE_SIZE + 1).toLocaleString('en-IN')} to {((page - 1) * PAGE_SIZE + payments.length).toLocaleString('en-IN')} of {total.toLocaleString('en-IN')}</span>
            {pages > 1 && (
              <nav aria-label="Pages" className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={loading || page <= 1} onClick={() => change({ page: page > 2 ? String(page - 1) : '' })}>Previous</Button>
                <span>Page {page} of {pages}</span>
                <Button size="sm" variant="outline" disabled={loading || page >= pages} onClick={() => change({ page: String(page + 1) })}>Next</Button>
              </nav>
            )}
          </div>
        )}
      </Card>
    </>
  );
};

export default PaymentsPage;
