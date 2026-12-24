import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiArrowLeft, FiLock, FiSend } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { ErrorCard, HeaderSkeleton, Page, PageHeader, Panel } from '../../components/layout/PageKit.jsx';
import { when } from '../developer/developerPolicy.js';
import { TYPE_LABELS } from './supportPolicy.js';
import { Attachments, FilePicker, StatusBadge } from './SupportKit.jsx';
import { useSupportUpdates } from './useSupportUpdates.js';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

const columns = 'grid items-start gap-5 @min-[56rem]:grid-cols-[minmax(0,1fr)_18rem]';

// /support/tickets/:ticketNo (GN-1001), also the link in mails and WhatsApp messages: the messages of one ticket and the reply box.
export default function TicketPage() {
  const { ticketNo } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.getSupportTicket(ticketNo)
    .then((d) => { setData(d); setError(''); })
    .catch((err) => setError(err.message || 'Please check your connection and try again.')), [ticketNo]);
  useEffect(() => { load(); }, [load]);
  useSupportUpdates((change) => { if (change?.ticket_id === data?.ticket.id) load(); });

  const back = <Link to="/support" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[color:var(--brand-text,var(--color-teal-800))] hover:underline"><FiArrowLeft /> All tickets</Link>;
  if (error && !data) return <Page>{back}<ErrorCard title="This ticket could not be opened" error={error} onRetry={load} /></Page>;
  if (!data) {
    return (
      <Page>
        {back}
        <HeaderSkeleton />
        <div role="status" aria-label="Loading" className={columns}><Skeleton className="h-96 rounded-2xl" /><Skeleton className="h-56 rounded-2xl" /></div>
      </Page>
    );
  }

  const { ticket, messages } = data;
  const details = [
    ['Ticket ID', ticket.ticket_no],
    ['About', TYPE_LABELS[ticket.type] || ticket.type],
    ['Opened', when(ticket.created_at)],
    ['Last message', when(messages.at(-1)?.created_at || ticket.created_at)],
  ];
  const send = async (event) => {
    event.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.replySupportTicket(ticket.id, body, files);
      setBody('');
      setFiles([]);
    } catch (err) {
      toast.error(err.message || 'Could not send your reply. Try again.');
    }
    await load();
    setBusy(false);
  };

  return (
    <Page>
      {back}
      <PageHeader title={ticket.subject} badge={<StatusBadge status={ticket.status} />} />

      <div className={columns}>
        <Panel className="overflow-hidden">
          <ol className="flex flex-col gap-6 p-4 sm:p-6">
            {messages.map((m) => {
              const mine = m.from === 'customer';
              return (
                <li key={m.id} className={cn('flex items-start gap-3', mine && 'flex-row-reverse')}>
                  <span aria-hidden="true" className={cn('hidden size-9 shrink-0 place-items-center rounded-full text-sm font-semibold sm:grid', mine ? 'bg-slate-200 text-slate-700' : 'bg-[#064b4d] text-white')}>{(m.author_name || 'G').trim()[0].toUpperCase()}</span>
                  <div className={cn('flex max-w-[92%] min-w-0 flex-col gap-1.5 sm:max-w-[80%]', mine && 'items-end')}>
                    <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground"><span className="font-semibold text-slate-900">{m.author_name}</span>{when(m.created_at)}</div>
                    <div className={cn('max-w-full rounded-2xl px-4 py-3', mine ? 'rounded-tr-sm bg-teal-100/60' : 'rounded-tl-sm bg-slate-100')}>
                      <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-slate-900">{m.body}</p>
                      <Attachments ticketId={ticket.id} files={m.attachments} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>

          {ticket.status === 'closed' ? (
            <p className="flex items-center gap-2.5 border-t border-border bg-slate-50 px-5 py-4 text-sm text-slate-600 sm:px-6"><FiLock className="shrink-0" /> This ticket is closed. Open a new ticket if you still need help.</p>
          ) : (
            <form onSubmit={send} className="flex flex-col gap-3 border-t border-border bg-slate-50 p-4 sm:p-6">
              {ticket.status === 'resolved' && <p className="text-sm text-slate-600">Is your issue solved? If not, reply here to reopen the ticket.</p>}
              <Textarea rows={4} value={body} maxLength={10000} onChange={(e) => setBody(e.target.value)} disabled={busy} placeholder="Write your reply" aria-label="Your reply" className="bg-card" />
              <div className="flex flex-wrap items-end justify-between gap-3">
                <FilePicker files={files} onChange={setFiles} disabled={busy} />
                <Button type="submit" className="max-sm:w-full sm:ml-auto" disabled={busy || !body.trim()}>{busy ? <Spinner /> : <FiSend />} {busy ? 'Sending' : 'Send reply'}</Button>
              </div>
            </form>
          )}
        </Panel>

        <Panel title="Ticket details" className="@min-[56rem]:sticky @min-[56rem]:top-6">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-5 text-sm sm:px-6 @min-[36rem]:grid-cols-4 @min-[56rem]:grid-cols-1">
            {details.map(([label, value]) => (
              <div key={label}><dt className="text-[13px] text-muted-foreground">{label}</dt><dd className="mt-0.5 font-medium text-slate-900">{value}</dd></div>
            ))}
          </dl>
          <p className="border-t border-border px-5 py-4 text-[13px] text-muted-foreground sm:px-6">Replies also reach your email.</p>
        </Panel>
      </div>
    </Page>
  );
}
