import toast from 'react-hot-toast';
import { api } from '../../services/api.js';

// Opens the printable invoice page. The window opens first (so the browser
// does not block it), then shows the page fetched with the login token.
export async function openInvoice(id) {
  const win = window.open('', '_blank');
  try {
    const res = await fetch(`${api.baseUrl}/api/billing/invoices/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${api.token}` } });
    if (!res.ok) throw new Error('not ok');
    const url = URL.createObjectURL(new Blob([await res.text()], { type: 'text/html' }));
    if (win) win.location.href = url; else window.location.href = url;
  } catch {
    win?.close();
    toast.error('Could not open the invoice. Please try again.');
  }
}
