import { useCallback, useEffect, useState } from 'react';
import { api } from '../../services/api.js';
import { InvoiceDetails, InvoicesCard } from './InvoiceCards.jsx';
import PaymentHistoryCard from './PaymentHistoryCard.jsx';

const missing = () => null;

/** Payments, invoices and invoice details. `refreshKey` changes after a payment. */
export default function PaymentsSection({ manage, refreshKey }) {
  const [data, setData] = useState({});
  const [retries, setRetries] = useState(0);
  const reload = useCallback(() => setRetries((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    const put = (key) => (value) => { if (active) setData((d) => ({ ...d, [key]: value })); };
    api.get('/billing/orders').then((d) => d.orders || []).catch(missing).then(put('orders'));
    api.get('/billing/invoices').then((d) => d.invoices || []).catch(missing).then(put('invoices'));
    api.get('/billing/invoice-details').catch(missing).then(put('details'));
    return () => { active = false; };
  }, [refreshKey, retries]);

  return (
    <>
      <PaymentHistoryCard orders={data.orders} onRetry={reload} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <InvoicesCard invoices={data.invoices} onRetry={reload} />
        <InvoiceDetails key={JSON.stringify(data.details)} details={data.details} manage={manage} onSaved={reload} onRetry={reload} />
      </div>
    </>
  );
}
