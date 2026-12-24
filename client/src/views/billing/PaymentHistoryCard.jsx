import { FiExternalLink } from 'react-icons/fi';
import { formatInr } from '../settings/billingPolicy.js';
import { ORDER_STATUS, orderTitle } from '../../utils/orders.js';
import { CopyButton } from '../developer/DeveloperKit.jsx';
import { CouldNotLoad, LoadingRows } from './InvoiceCards.jsx';
import { openInvoice } from './openInvoice.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const when = (value) => new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

const Status = ({ order }) => {
  const status = ORDER_STATUS[order.status] || ORDER_STATUS.created;
  return <Badge variant={status.badge} title={status.hint}>{status.label}</Badge>;
};

const PaymentId = ({ order }) => (order.razorpay_payment_id ? (
  <span className="inline-flex min-w-0 items-center gap-1">
    <code className="truncate text-xs">{order.razorpay_payment_id}</code>
    <CopyButton text={order.razorpay_payment_id} label={<span className="sr-only">Copy payment id</span>} variant="ghost" />
  </span>
) : <span className="text-muted-foreground">—</span>);

const InvoiceButton = ({ order }) => (order.invoice_id ? (
  <Button size="sm" variant="outline" title={order.invoice_number} onClick={() => openInvoice(order.invoice_id)}><FiExternalLink /> Invoice</Button>
) : <span className="text-muted-foreground">—</span>);

/** Payments of the workspace (GET /api/billing/orders): a table, or cards on a phone. */
export default function PaymentHistoryCard({ orders, onRetry }) {
  return (
    <Card className="min-w-0 gap-3 rounded-2xl shadow-xs">
      <CardHeader className="block">
        <CardTitle>Payment history</CardTitle>
        <CardDescription className="mt-1">Your latest payments. Amounts include GST.</CardDescription>
      </CardHeader>
      <CardContent>
        {orders === undefined ? (
          <LoadingRows />
        ) : orders === null ? (
          <CouldNotLoad onRetry={onRetry}>Payments could not be loaded right now.</CouldNotLoad>
        ) : orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments yet. They show here after you pay for a plan.</p>
        ) : (
          <>
            <table className="hidden w-full text-sm md:table">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  {['Date', 'Plan', 'Amount', 'Status', 'Payment id', 'Invoice'].map((name) => <th key={name} className="py-2 pr-3 font-medium">{name}</th>)}
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">{when(order.created_at)}</td>
                    <td className="py-2 pr-3 font-medium">{orderTitle(order)}</td>
                    <td className="py-2 pr-3 font-semibold tabular-nums">{formatInr(order.amount_paise)}</td>
                    <td className="py-2 pr-3"><Status order={order} /></td>
                    <td className="py-2 pr-3"><PaymentId order={order} /></td>
                    <td className="py-2"><InvoiceButton order={order} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="flex flex-col gap-3 md:hidden">
              {orders.map((order) => (
                <li key={order.id} className="flex flex-col gap-2 rounded-xl border border-border p-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold">{orderTitle(order)}</div>
                      <div className="text-xs text-muted-foreground">{when(order.created_at)}</div>
                    </div>
                    <Status order={order} />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-base font-bold tabular-nums">{formatInr(order.amount_paise)}</span>
                    {order.invoice_id && <InvoiceButton order={order} />}
                  </div>
                  {order.razorpay_payment_id && <PaymentId order={order} />}
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
