import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiArrowLeft, FiLock, FiSend } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { LoadError } from '../developer/DeveloperKit.jsx';
import { when } from '../developer/developerPolicy.js';
import { TYPE_LABELS } from './supportPolicy.js';
import { Attachments, FilePicker, StatusBadge } from './SupportKit.jsx';
import { useSupportUpdates } from './useSupportUpdates.js';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';

// /support/tickets/:ticketNo (GN-1001), also the link in mails and WhatsApp messages: the messages of one ticket and the reply box.
export default function TicketPage() {
  const { ticketNo } = useParams();
  const navigate = useNavigate();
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

  const back = <Button variant="ghost" size="sm" className="self-start" onClick={() => navigate('/support')}><FiArrowLeft /> My Tickets</Button>;
  if (error && !data) return <><div className="px-4 pt-4 md:px-8">{back}</div><LoadError title="This ticket could not be opened" error={error} onRetry={load} /></>;
  if (!data) return <div className="flex max-w-4xl flex-col gap-3 p-4 md:p-8"><Skeleton className="h-10 rounded-md" /><Skeleton className="h-40 rounded-md" /></div>;

  const { ticket, messages } = data;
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
    <div className="flex max-w-4xl flex-col gap-5 p-4 md:p-8">
      {back}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="min-w-0 text-lg font-extrabold tracking-tight break-words">{ticket.subject}</h2>
          <StatusBadge status={ticket.status} />
        </div>
        <p className="text-[13px] text-muted-foreground">{ticket.ticket_no} · {TYPE_LABELS[ticket.type] || ticket.type} · Opened {when(ticket.created_at)}</p>
      </div>

      <div className="flex flex-col gap-3">
        {messages.map((m) => (
          <div key={m.id} className={`max-w-[85%] rounded-xl border px-4 py-3 ${m.from === 'customer' ? 'self-end border-blue-100 bg-blue-50' : 'self-start border-border bg-card'}`}>
            <div className="mb-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground"><span className="font-semibold text-foreground">{m.author_name}</span>{when(m.created_at)}</div>
            <p className="text-sm break-words whitespace-pre-wrap">{m.body}</p>
            <Attachments ticketId={ticket.id} files={m.attachments} />
          </div>
        ))}
      </div>

      {ticket.status === 'closed' ? (
        <Card className="flex-row items-center gap-2.5 bg-muted/50 px-5 py-4 text-sm text-muted-foreground shadow-none"><FiLock className="shrink-0" /> This ticket is closed. Open a new ticket if you still need help.</Card>
      ) : (
        <Card className="px-5 py-4">
          <form onSubmit={send} className="flex flex-col gap-3">
            {ticket.status === 'resolved' && <p className="text-sm text-muted-foreground">Is your issue solved? If not, reply here to reopen the ticket.</p>}
            <Textarea rows={4} value={body} maxLength={10000} onChange={(e) => setBody(e.target.value)} disabled={busy} placeholder="Write your reply" aria-label="Your reply" />
            <div className="flex flex-wrap items-end justify-between gap-3">
              <FilePicker files={files} onChange={setFiles} disabled={busy} />
              <Button type="submit" className="ml-auto" disabled={busy || !body.trim()}><FiSend /> {busy ? 'Sending…' : 'Send reply'}</Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
