import { useCallback, useContext, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiChevronLeft, FiChevronRight, FiLifeBuoy, FiMail, FiMessageSquare, FiPlus } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { Empty, LoadError, Page, PageHeader, Panel, TableSkeleton } from '../../components/layout/PageKit.jsx';
import { when } from '../developer/developerPolicy.js';
import { TYPE_LABELS, supportChannels } from './supportPolicy.js';
import { SupportChatContext } from './SupportChatContext.js';
import { StatusBadge } from './SupportKit.jsx';
import { useSupportUpdates } from './useSupportUpdates.js';
import NewTicketDialog from './NewTicketDialog.jsx';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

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
    <Page>
      <PageHeader title="Help & Support" text="Ask the Getnera team for help and follow the answers.">
        <Button onClick={() => setCreating(true)}><FiPlus /> New ticket</Button>
      </PageHeader>

      <Panel className="overflow-hidden">
        <div className="grid divide-y divide-border @min-[44rem]:grid-cols-2 @min-[44rem]:divide-x @min-[44rem]:divide-y-0">
          {supportChannels(openChat).map(({ id, title, text, ready }) => {
            const Icon = CHANNEL_ICONS[id];
            return (
              <div key={id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5 sm:px-6">
                <Icon className={`size-5 shrink-0 ${ready ? 'text-teal-700' : 'text-slate-400'}`} />
                <div className="min-w-0 flex-1 basis-48">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">{title}{!ready && <Badge variant="muted">Coming soon</Badge>}</div>
                  <p className="mt-0.5! text-[13px] text-muted-foreground">{text}</p>
                </div>
                {id === 'chatbot' && ready && <Button size="sm" variant="outline" onClick={openChat}>Start chat</Button>}
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel title="My tickets" text={data?.total ? `${data.total} in total` : undefined} className="overflow-hidden">
        {!data ? <TableSkeleton rows={4} /> : data.tickets.length === 0 ? (
          <Empty icon={FiLifeBuoy} title="No tickets yet" text="Raise a ticket when something is not working. We reply within 24 hours.">
            <Button variant="outline" onClick={() => setCreating(true)}><FiPlus /> New ticket</Button>
          </Empty>
        ) : (
          <ul className="mt-4 divide-y divide-border border-t border-border">
            {data.tickets.map((t) => (
              <li key={t.id}>
                <Link to={`/support/tickets/${t.ticket_no}`} className="group flex items-center gap-4 px-5 py-4 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-6">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-900 group-hover:text-[color:var(--brand-text,var(--color-teal-800))]">{t.subject}</span>
                    <span className="mt-1 flex flex-wrap gap-x-3 text-[13px] text-muted-foreground"><span className="font-medium text-slate-600">{t.ticket_no}</span><span>{TYPE_LABELS[t.type] || t.type}</span><span className="sm:hidden">{when(t.last_activity_at)}</span></span>
                  </span>
                  <span className="hidden text-right text-[13px] text-muted-foreground sm:block">{when(t.last_activity_at)}</span>
                  <span className="flex shrink-0 justify-end sm:w-24"><StatusBadge status={t.status} /></span>
                  <FiChevronRight className="hidden shrink-0 text-slate-400 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 sm:block" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}><FiChevronLeft /> Previous</Button>
          <span className="tabular-nums">Page {page} of {pages}</span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next <FiChevronRight /></Button>
        </div>
      )}

      {creating && <NewTicketDialog onClose={() => setCreating(false)} onCreated={created} />}
    </Page>
  );
}
