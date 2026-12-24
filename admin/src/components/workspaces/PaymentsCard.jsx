import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiFileText } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Amount, InvoiceLink, None, PaymentId, StatusBadge, VIA, When, errorText, whatFor } from '../payments/paymentCells';

const SHOWN = 10;

// The latest online payments of one workspace. Read only; the Payments page has
// the rest. Staff without billing access do not see the card.
const PaymentsCard = ({ tenantId, refreshKey = 0 }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState(false);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current; // an older, slower answer must not win
    setLoading(true);
    try {
      const res = await axiosClient.get('/admin/billing/payments', { params: { tenant_id: tenantId, limit: SHOWN } });
      if (request !== latest.current) return;
      setData(res.data);
      setError('');
      setHidden(false);
    } catch (err) {
      if (request !== latest.current) return;
      if (err.response?.status === 403) setHidden(true);
      else setError(errorText(err, 'Could not load the payments of this workspace'));
    }
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { load(); }, [load, refreshKey]);

  if (hidden) return null;

  const payments = data?.payments || [];

  return (
    <Card className="gap-4">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4 sm:px-6">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-[15px]"><FiFileText className="text-slate-500" /> Payments</CardTitle>
          <CardDescription className="mt-1 text-xs">
            {data?.total > SHOWN ? `The latest ${SHOWN} of ${data.total} online payments` : 'Online payments'} through Razorpay, newest first. Plans given by staff are not listed.
          </CardDescription>
        </div>
        {payments.length > 0 && <Button asChild size="sm" variant="outline"><Link to={`/dashboard/payments?tenant_id=${tenantId}`}>See all</Link></Button>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-4 sm:px-6">
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
            <Button size="sm" variant="outline" disabled={loading} onClick={load}>Try again</Button>
          </div>
        )}
        {!data && !error && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Spinner /> Loading</div>}
        {data && !payments.length && <p className="text-sm text-muted-foreground">No online payments yet.</p>}
        {payments.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                {['Date & time', 'What', 'Amount', 'Status', 'Via', 'Razorpay payment id', 'Invoice'].map((name) => <TableHead key={name}>{name}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="whitespace-nowrap"><When payment={p} /></TableCell>
                  <TableCell className="font-medium whitespace-nowrap">{whatFor(p)}</TableCell>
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
      </CardContent>
    </Card>
  );
};

export default PaymentsCard;
