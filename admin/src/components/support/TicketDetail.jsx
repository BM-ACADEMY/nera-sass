import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FiArrowLeft, FiDownload, FiLock, FiPaperclip, FiSend, FiStar, FiX } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { useLiveEvent } from '../../api/realtime';
import { fullDateTime } from '../../utils/time';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { ErrorCard } from '../layout/PageKit';
import { CHANNELS, PRIORITIES, STATUSES, StatusDot, TYPES, downloadFile, errorText } from './supportFormat';

const MAX_FILES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'];

const bubble = (m) => {
  if (m.internal) return 'self-end border-yellow-300 bg-yellow-50';
  return m.from === 'admin' ? 'self-end border-blue-100 bg-blue-50' : 'self-start border-border bg-card';
};

const Message = ({ ticketId, message: m }) => (
  <div className={cn('max-w-[88%] rounded-2xl border px-4 py-3', bubble(m))}>
    <div className="mb-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
      <span className="font-semibold text-foreground">{m.author_name}</span>
      {m.internal && <span className="inline-flex items-center gap-1 font-semibold text-yellow-800"><FiLock /> Internal note</span>}
      {fullDateTime(m.created_at)}
    </div>
    <p className="text-sm break-words whitespace-pre-wrap">{m.body}</p>
    {m.attachments.length > 0 && (
      <div className="mt-2 flex flex-wrap gap-2">
        {m.attachments.map((file) => (
          <button key={file.id} type="button" onClick={() => downloadFile(ticketId, file)} title={`Download ${file.name}`} className="flex max-w-64 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-xs hover:bg-muted">
            <FiDownload className="shrink-0" /><span className="truncate">{file.name}</span>
          </button>
        ))}
      </div>
    )}
  </div>
);

const Choice = ({ label, value, options, onChange, disabled }) => (
  <div className="flex flex-col gap-1.5">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>{Object.entries(options).map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent>
    </Select>
  </div>
);

const EVENTS = { created: 'Ticket received', in_progress: 'Work started', reply: 'Reply', resolved: 'Resolved' };
const OUTCOMES = {
  sending: { label: 'Sending', dot: 'bg-slate-400' },
  sent: { label: 'Sent', dot: 'bg-green-500' },
  skipped: { label: 'Not sent', dot: 'bg-slate-400' },
  failed: { label: 'Failed', dot: 'bg-red-500' },
};

// Mails and WhatsApp messages the customer got about this ticket, newest first.
const Notifications = ({ rows }) => (
  <div className="border-t border-border pt-5">
    <h3 className="mb-3 text-sm font-semibold">Notifications</h3>
    {rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing sent yet.</p>}
    <ol className="flex max-h-80 flex-col overflow-y-auto">
      {[...rows].reverse().map((n, index) => {
        const outcome = OUTCOMES[n.status] || OUTCOMES.sending;
        return (
          <li key={`${n.at}-${n.channel}-${index}`} className="relative ml-1 border-l border-border pb-4 pl-4 text-sm last:pb-0">
            <span className={cn('absolute top-1.5 -left-1 size-2 rounded-full', outcome.dot)} />
            <div className="font-medium">{EVENTS[n.event] || n.event}</div>
            <div className="text-xs text-muted-foreground">{n.channel === 'whatsapp' ? 'WhatsApp' : 'Email'} · {outcome.label} · {fullDateTime(n.sentAt || n.at)}</div>
            {n.error && <div className={cn('mt-0.5 text-xs break-words', n.status === 'failed' ? 'text-red-700' : 'text-muted-foreground')}>{n.error}</div>}
          </li>
        );
      })}
    </ol>
  </div>
);

const Details = ({ title, rows }) => (
  <div className="border-t border-border pt-5">
    <h3 className="mb-3 text-sm font-semibold">{title}</h3>
    <dl className="flex flex-col gap-3 text-sm">
      {rows.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words">{value || '—'}</dd></div>)}
    </dl>
  </div>
);

const person = (p) => p && `${p.name} (${p.email})`;

const TicketDetail = ({ ticketId, onBack }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await axiosClient.get(`/admin/support/tickets/${encodeURIComponent(ticketId)}`);
      setData(res.data);
      setError('');
    } catch (err) {
      setError(errorText(err, 'Could not load the ticket'));
    }
  }, [ticketId]);
  useEffect(() => { load(); }, [load]);
  useLiveEvent('support:changed', (change) => { if (!change?.ticket_id || String(change.ticket_id) === ticketId) load(); });

  const back = <Button variant="ghost" size="sm" className="-ml-2 self-start" onClick={onBack}><FiArrowLeft /> All tickets</Button>;
  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        {error
          ? <ErrorCard title="Could not load this ticket" error={error} onRetry={load} />
          : <div role="status" aria-label="Loading" className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]"><div className="flex flex-col gap-4"><Skeleton className="h-7 w-2/3" /><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-52 rounded-2xl" /></div><Skeleton className="h-96 rounded-2xl" /></div>}
      </div>
    );
  }

  const { ticket, messages, tenant, staff, notifications } = data;
  const closed = ticket.status === 'closed';
  const asNote = internal || closed; // a closed ticket only takes notes

  const update = async (changes) => {
    setSaving(true);
    try {
      const res = await axiosClient.patch(`/admin/support/tickets/${ticket.id}`, changes);
      setData((d) => ({ ...d, ticket: res.data.ticket }));
    } catch (err) {
      toast.error(errorText(err, 'Could not save the change'));
    } finally {
      setSaving(false);
    }
  };

  const addFiles = (event) => {
    const next = [...files, ...event.target.files];
    event.target.value = '';
    if (next.length > MAX_FILES) toast.error(`Attach at most ${MAX_FILES} files`);
    else if (next.some((f) => !FILE_TYPES.includes(f.type))) toast.error('Only images and PDF files can be attached');
    else if (next.some((f) => f.size > MAX_FILE_BYTES)) toast.error('Each file can be at most 5 MB');
    else setFiles(next);
  };

  const send = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const form = new FormData();
      form.append('body', body);
      form.append('internal', String(asNote));
      files.forEach((file) => form.append('attachments', file));
      await axiosClient.post(`/admin/support/tickets/${ticket.id}/messages`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      setBody('');
      setFiles([]);
      toast.success(asNote ? 'Note added' : 'Reply sent');
    } catch (err) {
      toast.error(errorText(err, 'Could not send the message'));
    }
    await load();
    setBusy(false);
  };

  const assignees = { none: 'Not assigned', ...Object.fromEntries(staff.map((s) => [String(s.id), s.name])) };
  // Someone who has since left still shows as the assignee.
  if (ticket.assigned_to && !assignees[ticket.assigned_to]) assignees[ticket.assigned_to] = ticket.assigned_name || 'Former team member';
  const plan = tenant?.plan ? `${tenant.plan}${tenant.plan_status === 'ended' ? ' (ended)' : ''}` : 'No plan';
  const info = tenant && [['Workspace', tenant.name], ['Plan', plan], ['Phone', tenant.phone], ['Raised by', person(tenant.raised_by)], ['Owner', person(tenant.owner)]];
  // What a visitor typed in the form on getnera.in.
  const { contact } = ticket;
  const form = contact && [['Name', contact.name], ['Email', contact.email], ['Phone', contact.phone], ['Business', contact.business], ['Customer', contact.isCustomer ? 'Yes' : 'No']];
  const sendLabel = asNote ? 'Add note' : 'Send reply';

  return (
    <div className="flex flex-col gap-4">
      {back}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex items-start gap-3">
            <button type="button" aria-pressed={ticket.starred} aria-label={ticket.starred ? 'Remove star' : 'Star this ticket'} disabled={saving} onClick={() => update({ starred: !ticket.starred })} className="mt-1 cursor-pointer">
              <FiStar className={cn('size-5', ticket.starred ? 'fill-amber-400 text-amber-500' : 'text-slate-300 hover:text-slate-500')} />
            </button>
            <div className="min-w-0">
              <h2 className="text-xl font-bold tracking-tight break-words text-slate-900">{ticket.subject}</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-sm text-muted-foreground">
                {ticket.ticket_no}<StatusDot status={ticket.status} />
                <Badge variant="muted">{TYPES[ticket.type] || ticket.type}</Badge>
                <Badge variant={CHANNELS[ticket.channel]?.badge || 'muted'}>{CHANNELS[ticket.channel]?.label || ticket.channel}</Badge>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3">{messages.map((m) => <Message key={m.id} ticketId={ticket.id} message={m} />)}</div>

          <Card className={cn('p-4', asNote && 'border-yellow-300 bg-yellow-50')}>
            <form onSubmit={send} className="flex flex-col gap-3">
              <div className="flex gap-1" role="group" aria-label="Message type">
                <Button type="button" size="sm" variant={asNote ? 'ghost' : 'secondary'} aria-pressed={!asNote} disabled={closed || busy} onClick={() => setInternal(false)}>Reply to customer</Button>
                <Button type="button" size="sm" variant={asNote ? 'secondary' : 'ghost'} aria-pressed={asNote} disabled={busy} onClick={() => setInternal(true)}><FiLock /> Internal note</Button>
              </div>
              {closed && <p className="text-sm text-muted-foreground">This ticket is closed. Change its status to reply to the customer.</p>}
              {contact && !asNote && <p className="text-sm break-words text-muted-foreground">Replies go to <b className="font-semibold text-foreground">{contact.email}</b> by email.</p>}
              <Textarea rows={5} value={body} maxLength={10000} disabled={busy} onChange={(e) => setBody(e.target.value)} className="bg-card" aria-label={asNote ? 'Internal note' : 'Reply'} placeholder={asNote ? 'Only your team sees this note' : contact ? 'The visitor gets this reply by email' : 'The customer gets this reply in the panel and by email'} />
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileInput} type="file" multiple hidden accept={FILE_TYPES.join(',')} onChange={addFiles} aria-label="Attach files" />
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => fileInput.current.click()}><FiPaperclip /> Attach files</Button>
                {files.map((file, index) => (
                  <span key={`${file.name}-${index}`} className="flex max-w-56 items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-xs">
                    <span className="truncate">{file.name}</span>
                    <button type="button" aria-label={`Remove ${file.name}`} disabled={busy} className="cursor-pointer" onClick={() => setFiles(files.filter((_, i) => i !== index))}><FiX /></button>
                  </span>
                ))}
                <Button type="submit" className="ml-auto" disabled={busy || !body.trim()}><FiSend /> {busy ? 'Sending…' : sendLabel}</Button>
              </div>
            </form>
          </Card>
        </div>

        <Card className="gap-5 p-5">
          <Choice label="Status" value={ticket.status} options={STATUSES} disabled={saving} onChange={(status) => update({ status })} />
          <Choice label="Priority" value={ticket.priority} options={PRIORITIES} disabled={saving} onChange={(priority) => update({ priority })} />
          <Choice label="Assigned to" value={ticket.assigned_to ? String(ticket.assigned_to) : 'none'} options={assignees} disabled={saving} onChange={(id) => update({ assigned_to: id === 'none' ? null : Number(id) })} />
          {info && <Details title="Customer" rows={info} />}
          {form && <Details title={tenant ? 'Website form' : 'Website visitor'} rows={form} />}
          <Notifications rows={notifications} />
        </Card>
      </div>
    </div>
  );
};

export default TicketDetail;
