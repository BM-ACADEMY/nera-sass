import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FiCopy, FiExternalLink, FiFileText } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { fullDateTime } from '../../utils/time';

const FIRST = 20;
const MOST = 100;
const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'subscription', label: 'Plans' },
  { value: 'api_plan', label: 'API plans' },
  { value: 'wallet_topup', label: 'Wallet' },
];
const STATUS = {
  fulfilled: { label: 'Paid', variant: 'success' },
  paid: { label: 'Paid, waiting for Razorpay', variant: 'warning' },
  created: { label: 'Not paid', variant: 'muted' },
  failed: { label: 'Failed', variant: 'danger' },
};
const VIA = { checkout: 'Checkout', webhook: 'Webhook' };

const apiError = (err, fallback) => err.response?.data?.error || fallback;
const rupees = (paise) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const planName = (code) => (code ? code.charAt(0).toUpperCase() + code.slice(1) : 'Unknown');
const whatFor = (order) => {
  if (order.purpose === 'wallet_topup') return 'Wallet top-up';
  if (order.purpose === 'api_plan') return `${planName(order.plan_code)} API plan${order.upgrade ? ' upgrade' : `, ${order.api_plan_days || 30} days`}`;
  return `${planName(order.plan_code)} plan${order.upgrade ? ' upgrade' : ''}`;
};

const copy = async (text) => {
  try { await navigator.clipboard.writeText(text); toast.success('Payment id copied'); } catch { toast.error('Could not copy'); }
};

// Online payments of one workspace (plans, API plans, wallet top-ups), newest
// first. Read only. Staff without billing access do not see the card.
const PaymentsCard = ({ tenantId, refreshKey = 0 }) => {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState(false);
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(FIRST);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    setLoading(true);
    try {
      const res = await axiosClient.get(`/admin/tenants/${tenantId}/billing`, { params: { orders_limit: limit } });
      if (request !== latest.current) return; // a newer request answers instead
      setOrders(res.data.orders || []);
      setError('');
      setHidden(false);
    } catch (err) {
      if (request !== latest.current) return;
      if (err.response?.status === 403) setHidden(true);
      else setError(apiError(err, 'Could not load the payments of this workspace'));
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [tenantId, limit]);

  useEffect(() => { load(); }, [load, refreshKey]);

  // The page needs the staff token, so it is fetched and shown from memory.
  const openInvoice = async (id) => {
    const win = window.open('', '_blank');
    try {
      const res = await axiosClient.get(`/admin/tenants/${tenantId}/billing/invoices/${encodeURIComponent(id)}`, { responseType: 'text' });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'text/html' }));
      if (win) win.location.href = url; else window.location.href = url;
    } catch {
      win?.close();
      toast.error('Could not open the invoice. Please try again.');
    }
  };

  if (hidden) return null;

  const shown = (orders || []).filter((o) => filter === 'all' || o.purpose === filter);
  const none = <span className="text-muted-foreground">-</span>;

  return (
    <Card className="gap-4">
      <CardHeader className="px-4 sm:px-6">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-[15px]"><FiFileText className="text-slate-500" /> Payments</CardTitle>
          <CardDescription className="mt-1 text-xs">Online payments through Razorpay, newest first. Plans given by staff are not listed.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-4 sm:px-6">
        {error && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
            <Button size="sm" variant="outline" disabled={loading} onClick={load}>Try again</Button>
          </div>
        )}
        {!orders ? (
          !error && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Spinner /> Loading</div>
        ) : orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">No online payments yet.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter payments">
              {FILTERS.map((f) => (
                <Button key={f.value} size="sm" className="rounded-full" variant={filter === f.value ? 'default' : 'outline'} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>{f.label}</Button>
              ))}
            </div>
            {shown.length === 0 ? (
              <p className="text-sm text-muted-foreground">None among the latest {orders.length} payments.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>What</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Paid via</TableHead>
                    <TableHead>Payment id</TableHead>
                    <TableHead>Invoice</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((o) => {
                    const status = STATUS[o.status] || { label: o.status, variant: 'muted' };
                    return (
                      <TableRow key={o.id}>
                        <TableCell className="whitespace-nowrap">
                          {fullDateTime(o.created_at)}
                          {o.fulfilled_at && <div className="text-xs text-muted-foreground">Paid {fullDateTime(o.fulfilled_at)}</div>}
                        </TableCell>
                        <TableCell className="font-medium whitespace-nowrap">{whatFor(o)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {rupees(o.amount_paise)}
                          {o.gst_paise > 0 && <div className="text-xs text-muted-foreground">{rupees(o.base_paise)} + {rupees(o.gst_paise)} GST</div>}
                        </TableCell>
                        <TableCell><Badge variant={status.variant}>{status.label}</Badge></TableCell>
                        <TableCell>{VIA[o.fulfilled_by] || none}</TableCell>
                        <TableCell>
                          {o.razorpay_payment_id ? (
                            <span className="flex items-center gap-1 font-mono text-xs">
                              {o.razorpay_payment_id}
                              <Button variant="ghost" size="icon" className="size-7" aria-label="Copy payment id" onClick={() => copy(o.razorpay_payment_id)}><FiCopy /></Button>
                            </span>
                          ) : none}
                        </TableCell>
                        <TableCell>
                          {o.invoice_id != null ? (
                            <Button size="sm" variant="link" className="h-auto px-0 whitespace-nowrap" onClick={() => openInvoice(o.invoice_id)}>{o.invoice_number} <FiExternalLink /></Button>
                          ) : none}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            {(limit === FIRST ? orders.length >= FIRST : loading && orders.length <= FIRST) && (
              <Button size="sm" variant="outline" className="self-center" disabled={loading} onClick={() => setLimit(MOST)}>{loading && <Spinner />} Show more</Button>
            )}
            {orders.length >= MOST && <p className="text-center text-xs text-muted-foreground">Showing the latest {MOST} payments.</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default PaymentsCard;
