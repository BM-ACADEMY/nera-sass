import React from 'react';
import { toast } from 'sonner';
import axiosClient from '../../api/axiosClient';

// Names and colours shared by the support ticket pages.
export const TYPES = { billing: 'Billing', technical: 'Technical', whatsapp: 'WhatsApp', account: 'Account', sales: 'Sales', other: 'Other' };
export const STATUSES = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };
export const PRIORITIES = { low: 'Low', normal: 'Normal', high: 'High' };
export const RANGES = { today: 'Today', week: 'This week', month: 'This month', all: 'All time' };
// `color` is the chart fill; they stay apart for colour-blind readers.
export const CHANNELS = {
  mail: { label: 'Mail', badge: 'info', color: '#3b82f6' },
  chatbot: { label: 'Chatbot', badge: 'purple', color: '#7e22ce' },
  website: { label: 'Website support', badge: 'orange', color: '#f97316' },
};
const DOTS = { open: 'bg-green-500', in_progress: 'bg-blue-500', resolved: 'bg-violet-500', closed: 'bg-slate-400' };

export const StatusDot = ({ status }) => (
  <span className="inline-flex items-center gap-2 whitespace-nowrap">
    <span className={`size-2 shrink-0 rounded-full ${DOTS[status] || 'bg-slate-400'}`} />{STATUSES[status] || status}
  </span>
);

// Today / Yesterday / N days ago, by calendar day.
export function daysAgo(value, now = new Date()) {
  if (!value) return '—';
  const midnight = (d) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(value)) / 86400000);
  if (days <= 0) return 'Today';
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

export const errorText = (err, fallback) => err.response?.data?.error || fallback;

// Attachments need the sign-in, so they are fetched and then saved.
export async function downloadFile(ticketId, file) {
  try {
    const res = await axiosClient.get(`/admin/support/tickets/${ticketId}/files/${file.id}`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    toast.error('Could not download the file');
  }
}
