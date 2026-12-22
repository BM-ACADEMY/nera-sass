import { toast } from 'sonner';
import { FiCopy, FiExternalLink } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fullDateTime } from '../../utils/time';

// Parts shared by the Payments page and the payments card of a workspace.

export const STATUS = {
  paid: { label: 'Paid', variant: 'success' },
  pending: { label: 'Paid, waiting for Razorpay', variant: 'warning' },
  unpaid: { label: 'Unpaid', variant: 'muted' },
  failed: { label: 'Failed', variant: 'danger' },
};
export const VIA = { checkout: 'Checkout', webhook: 'Webhook' };

export const rupees = (paise) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const errorText = (err, fallback) => err.response?.data?.error || fallback;

const planName = (code) => (code ? code.charAt(0).toUpperCase() + code.slice(1) : 'Unknown');
export const whatFor = (p) => {
  if (p.purpose === 'wallet_topup') return 'Wallet top-up';
  if (p.purpose === 'api_plan') return `${planName(p.plan_code)} API plan${p.upgrade ? ' upgrade' : ` · ${p.api_plan_days || 30} days`}`;
  return `${planName(p.plan_code)} plan${p.upgrade ? ' upgrade' : ''}`;
};

export const None = () => <span className="text-muted-foreground">-</span>;

export const StatusBadge = ({ status }) => {
  const { label, variant } = STATUS[status] || { label: status, variant: 'muted' };
  return <Badge variant={variant} className="max-w-32 shrink text-center whitespace-normal">{label}</Badge>;
};

export const When = ({ payment }) => (
  <>
    {fullDateTime(payment.created_at)}
    {payment.fulfilled_at && <div className="text-xs text-muted-foreground">Paid {fullDateTime(payment.fulfilled_at)}</div>}
  </>
);

export const Amount = ({ payment }) => (
  <>
    <span className="font-medium tabular-nums">{rupees(payment.amount_paise)}</span>
    {payment.gst_paise > 0 && <div className="text-xs text-muted-foreground tabular-nums">{rupees(payment.base_paise)} + {rupees(payment.gst_paise)} GST</div>}
  </>
);

const copy = async (text) => {
  try { await navigator.clipboard.writeText(text); toast.success('Payment id copied'); } catch { toast.error('Could not copy'); }
};

export const PaymentId = ({ id }) => (id ? (
  <span className="flex items-center gap-1 font-mono text-xs">
    <span className="break-all">{id}</span>
    <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Copy payment id ${id}`} onClick={() => copy(id)}><FiCopy /></Button>
  </span>
) : <None />);

// The page needs the staff token, so it is fetched and shown from memory.
const openInvoice = async (id) => {
  const win = window.open('', '_blank');
  try {
    const res = await axiosClient.get(`/admin/billing/invoices/${encodeURIComponent(id)}`, { responseType: 'text' });
    const url = URL.createObjectURL(new Blob([res.data], { type: 'text/html' }));
    if (win) win.location.href = url; else window.location.href = url;
  } catch {
    win?.close();
    toast.error('Could not open the invoice. Please try again.');
  }
};

export const InvoiceLink = ({ payment }) => (payment.invoice_id != null ? (
  <Button size="sm" variant="link" className="h-auto px-0 whitespace-nowrap" onClick={() => openInvoice(payment.invoice_id)}>{payment.invoice_number} <FiExternalLink /></Button>
) : <None />);
