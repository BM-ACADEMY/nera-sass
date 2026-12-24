import { useState } from 'react';
import toast from 'react-hot-toast';
import { FiExternalLink, FiFileText, FiRefreshCw } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { formatInr } from '../settings/billingPolicy.js';
import { FormRow } from '../settings/SettingsKit.jsx';
import { openInvoice } from './openInvoice.js';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';

// Shared by Billing and, for API-only workspaces, Developer > Usage & Plan.
// In all three cards: undefined = loading, null = could not be loaded.

export const LoadingRows = ({ rows = 3 }) => (
  <div className="flex flex-col gap-3" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-10 rounded-lg" />)}
  </div>
);

export const CouldNotLoad = ({ children, onRetry }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <p className="text-sm text-muted-foreground">{children}</p>
    {onRetry && <Button size="sm" variant="outline" onClick={onRetry}><FiRefreshCw /> Try again</Button>}
  </div>
);

/** GST invoices (GET /api/billing/invoices), each opening its printable page. */
export function InvoicesCard({ invoices, onRetry }) {
  return (
    <Card className="min-w-0 gap-3 rounded-2xl shadow-xs">
      <CardHeader className="block">
        <CardTitle>Invoices</CardTitle>
        <CardDescription className="mt-1">GST tax invoices for plan payments. Open one to print or save it as a PDF.</CardDescription>
      </CardHeader>
      <CardContent>
        {invoices === undefined ? (
          <LoadingRows />
        ) : invoices === null ? (
          <CouldNotLoad onRetry={onRetry}>Invoices could not be loaded right now.</CouldNotLoad>
        ) : invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground">No invoices yet. One is issued for every plan payment.</p>
        ) : (
          <div className="divide-y divide-border">
            {invoices.map((inv) => (
              <div key={inv.id} className="flex items-center gap-3 py-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><FiFileText className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{inv.invoice_number}</div>
                  <div className="truncate text-xs text-muted-foreground">{new Date(inv.issued_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}{inv.description ? ` · ${inv.description}` : ''}</div>
                </div>
                <span className="text-sm font-bold tabular-nums">{formatInr(inv.total_paise)}</span>
                <Button size="sm" variant="ghost" onClick={() => openInvoice(inv.id)}><FiExternalLink /> Open</Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// The business details printed on invoices (GET/PUT /api/billing/invoice-details).
// Remounted (key) after each load so it shows what the server sent.
export function InvoiceDetails({ details, manage, onSaved, onRetry }) {
  const saved = details?.profile || {};
  const start = { legal_name: saved.legal_name || details?.workspace_name || '', gstin: saved.gstin || '', address: saved.address || '', state_code: saved.state_code || '' };
  const [values, setValues] = useState(start);
  const [saving, setSaving] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.put('/billing/invoice-details', values);
      toast.success('Invoice details saved. They apply to new invoices.');
      onSaved?.();
    } catch (err) {
      toast.error(err.message || 'Could not save the invoice details. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const field = (key, label, props = {}) => (
    <FormRow label={label} htmlFor={`inv-${key}`}>
      <Input id={`inv-${key}`} value={values[key]} readOnly={!manage} onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))} {...props} />
    </FormRow>
  );

  return (
    <Card className="min-w-0 gap-3 rounded-2xl shadow-xs">
      <CardHeader className="block">
        <CardTitle>Invoice details</CardTitle>
        <CardDescription className="mt-1">The business name and GSTIN printed on your invoices.</CardDescription>
      </CardHeader>
      <CardContent>
        {details === undefined ? (
          <LoadingRows />
        ) : !details ? (
          <CouldNotLoad onRetry={onRetry}>Invoice details could not be loaded right now.</CouldNotLoad>
        ) : (
          <form onSubmit={save} className="flex flex-col gap-3.5">
            {field('legal_name', 'Business name', { maxLength: 120 })}
            {field('gstin', 'GSTIN (optional)', { maxLength: 15, placeholder: '34ABGCA7083D1ZS' })}
            {field('address', 'Address', { maxLength: 300 })}
            {field('state_code', 'GST state code', { maxLength: 2, inputMode: 'numeric', placeholder: '34' })}
            {manage && <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving && <Spinner />} Save details</Button></div>}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
