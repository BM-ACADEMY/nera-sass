import { useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiChevronLeft, FiChevronRight, FiLifeBuoy, FiMail, FiMessageSquare, FiPlus } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { LoadError, PageHeader } from '../developer/DeveloperKit.jsx';
import { when } from '../developer/developerPolicy.js';
import { TYPE_LABELS, supportChannels } from './supportPolicy.js';
import { SupportChatContext } from './SupportChatContext.js';
import { StatusBadge } from './SupportKit.jsx';
import { useSupportUpdates } from './useSupportUpdates.js';
import NewTicketDialog from './NewTicketDialog.jsx';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const PAGE_SIZE = 20;
const CHANNEL_ICONS = { mail: FiMail, chatbot: FiMessageSquare };

// /support: the workspace's tickets.
export default function SupportPage() {
  const navigate = useNavigate();
  const openChat = useContext(SupportChatContext);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => api.getSupportTickets(page, PAGE_SIZE)
    .then((d) => { setData(d); setError(''); })
    .catch((err) => setError(err.message || 'Please check your connection and try again.')), [page]);
  useEffect(() => { load(); }, [load]);
  useSupportUpdates(load);

  if (error && !data) return <LoadError title="Your tickets could not be loaded" error={error} onRetry={load} />;

  const pages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE));
  const created = (ticket) => {
    toast.success(`Ticket ${ticket.ticket_no} created`);
    navigate(`/support/tickets/${ticket.ticket_no}`);
  };

  return (
    <div className="flex max-w-6xl flex-col gap-5 p-4 md:p-8">
      <PageHeader icon={FiLifeBuoy} title="Support" text="Ask the Getnera team for help and follow the answers.">
        <Button onClick={() => setCreating(true)}><FiPlus /> New Ticket</Button>
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-2">
        {supportChannels(openChat).map(({ id, title, text, ready }) => {
          const Icon = CHANNEL_ICONS[id];
          return (
          <Card key={id} className={`flex-row items-start gap-3 px-4 py-4 ${ready ? '' : 'bg-muted/50 shadow-none'}`}>
            <Icon className={`mt-0.5 size-5 shrink-0 ${ready ? 'text-blue-600' : 'text-slate-400'}`} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">{title}{!ready && <Badge variant="muted">Coming soon</Badge>}</div>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{text}</p>
            </div>
            {id === 'chatbot' && ready && <Button size="sm" variant="outline" className="ml-auto" onClick={openChat}>Start chat</Button>}
          </Card>
          );
        })}
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <h2 className="border-b border-border px-5 py-4 text-sm font-semibold">My Tickets</h2>
        {!data ? (
          <div className="flex flex-col gap-2 p-5"><Skeleton className="h-8 rounded-md" /><Skeleton className="h-8 rounded-md" /><Skeleton className="h-8 rounded-md" /></div>
        ) : data.tickets.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">No tickets yet. Use New Ticket when you need help.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Ticket ID</TableHead><TableHead>Subject</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead>Last update</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {data.tickets.map((t) => (
                <TableRow key={t.id} className="cursor-pointer" onClick={() => navigate(`/support/tickets/${t.ticket_no}`)}>
                  <TableCell className="whitespace-nowrap">
                    <button type="button" className="cursor-pointer font-semibold text-blue-700 hover:underline">{t.ticket_no}</button>
                  </TableCell>
                  <TableCell className="max-w-80 truncate" title={t.subject}>{t.subject}</TableCell>
                  <TableCell>{TYPE_LABELS[t.type] || t.type}</TableCell>
                  <TableCell><StatusBadge status={t.status} /></TableCell>
                  <TableCell className="whitespace-nowrap">{when(t.last_activity_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}><FiChevronLeft /> Previous</Button>
          <span className="tabular-nums">Page {page} of {pages}</span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next <FiChevronRight /></Button>
        </div>
      )}

      {creating && <NewTicketDialog onClose={() => setCreating(false)} onCreated={created} />}
    </div>
  );
}
