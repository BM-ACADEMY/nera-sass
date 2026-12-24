import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiCheckCircle, FiMessageCircle, FiPlus, FiSend, FiThumbsDown, FiThumbsUp, FiUsers, FiX } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { chatRows } from './supportPolicy.js';
import { IntakeQuestion, IntakeSummary } from './TicketIntake.jsx';
import { useSupportUpdates } from './useSupportUpdates.js';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

const Bubble = ({ mine, author, children }) => (
  <div className={cn('flex max-w-[85%] flex-col gap-1', mine ? 'items-end self-end' : 'items-start self-start')}>
    {author && <span className="px-1 text-[11px] text-muted-foreground">{author}</span>}
    <div className={cn('rounded-2xl px-3.5 py-2 text-sm break-words whitespace-pre-wrap', mine ? 'rounded-br-sm bg-blue-600 text-white' : 'rounded-bl-sm bg-muted text-foreground')}>{children}</div>
  </div>
);

const Typing = () => (
  <div role="status" aria-label="The assistant is typing" className="flex gap-1 self-start rounded-2xl rounded-bl-sm bg-muted px-3.5 py-3">
    {[0, 150, 300].map((delay) => <span key={delay} className="size-1.5 animate-bounce rounded-full bg-slate-400 motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }} />)}
  </div>
);

const Rate = ({ rating, disabled, onRate }) => (
  <div className="-mt-1.5 flex gap-1 self-start">
    {[['up', 'Helpful', FiThumbsUp], ['down', 'Not helpful, I need the team', FiThumbsDown]].map(([value, label, Icon]) => (
      <button key={value} type="button" title={label} aria-label={label} aria-pressed={rating === value} disabled={disabled} onClick={() => onRate(value)}
        className={cn('cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-muted hover:text-foreground disabled:cursor-default', rating === value && 'text-blue-600')}><Icon className="size-3.5" /></button>
    ))}
  </div>
);

function ChatPanel({ onClose }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // the message being sent
  const [draft, setDraft] = useState('');
  const [toTeam, setToTeam] = useState(false); // the next message goes straight to the team
  const [error, setError] = useState('');
  const end = useRef(null);
  const input = useRef(null);

  const load = useCallback(() => api.getSupportChat()
    .then((d) => { setSession(d.session); setError(''); })
    .catch((err) => setError(err.message))
    .finally(() => setLoading(false)), []);
  useEffect(() => { load(); input.current?.focus(); }, [load]);
  useSupportUpdates((change) => { if (!busy && session?.ticket && change?.ticket_id === session.ticket.id) load(); });

  const rows = chatRows(session);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [rows.length, pending, error, session?.intake?.stage]);

  const run = async (work) => {
    setBusy(true);
    setError('');
    try {
      const { session: next } = await work();
      setSession(next);
      return true;
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handedOff = Boolean(session?.ticket);
  const closed = session?.status === 'closed';
  const intake = session?.intake || null; // the questions before a ticket
  const step = (fields, files) => run(() => api.supportChatIntake(session.id, fields, files));
  const send = async (team) => {
    const body = draft.trim();
    if (!body || busy || loading) return;
    setPending({ body, typing: !handedOff });
    setDraft('');
    if (await (intake ? step({ action: 'answer', body }) : run(() => api.sendSupportChat(session?.id, body, team)))) setToTeam(false);
    else setDraft(body);
    setPending(null);
    input.current?.focus();
  };
  const talkToTeam = () => {
    if (draft.trim()) return send(true);
    if (session) return run(() => api.handOffSupportChat(session.id));
    setToTeam(true);
    return input.current?.focus();
  };
  const newChat = async () => {
    if (session && !handedOff) { if (!await run(() => api.closeSupportChat(session.id))) return; }
    setSession(null);
    setToTeam(false);
    setError('');
    input.current?.focus();
  };

  let placeholder = 'Type your question';
  if (handedOff) placeholder = 'Write to our team';
  else if (intake) placeholder = 'Type your answer';
  else if (toTeam) placeholder = 'What can our team help you with?';

  return (
    <section role="dialog" aria-label="Support chat" onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="fixed right-4 bottom-4 z-50 flex h-[min(36rem,calc(100svh-2rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold">Getnera Support</h2>
          <p className="truncate text-xs text-muted-foreground">{handedOff ? `Our team, ticket ${session.ticket.ticket_no}` : 'Assistant'}</p>
        </div>
        {session && <Button size="sm" variant="ghost" disabled={busy} onClick={newChat}><FiPlus /> New chat</Button>}
        <Button size="icon" variant="ghost" aria-label="Close chat" onClick={onClose}><FiX /></Button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {!handedOff && <Bubble author="Assistant">Hi! Ask me about your plan, WhatsApp number, templates, team or AI Brain. If I cannot help, I raise a ticket for our team.</Bubble>}
        {rows.map((row) => (row.ticket ? (
          <div key={row.key} className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-[13px] text-green-900">
            <FiCheckCircle className="mt-0.5 shrink-0" />
            <span><Link to={`/support/tickets/${row.ticket.ticket_no}`} className="font-semibold underline">Ticket #{row.ticket.ticket_no}</Link> created, our team will reply here.</span>
          </div>
        ) : (
          <div key={row.key} className="contents">
            <Bubble mine={row.mine} author={row.mine ? null : row.author}>
              {row.body}
              {row.files > 0 && <Link to={`/support/tickets/${session.ticket.ticket_no}`} className="mt-1 block underline">{row.files} {row.files === 1 ? 'file' : 'files'}: open the ticket</Link>}
            </Bubble>
            {row.rateable && <Rate rating={row.rating} disabled={busy} onRate={(rating) => run(() => api.rateSupportChat(session.id, row.id, rating))} />}
          </div>
        )))}
        {intake && !pending && (intake.stage === 'review'
          ? <IntakeSummary key={session.id} intake={intake} busy={busy} onStep={step} />
          : <IntakeQuestion intake={intake} busy={busy} onStep={step} />)}
        {pending && <Bubble mine>{pending.body}</Bubble>}
        {pending?.typing && <Typing />}
        {error && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">{error}</p>}
        <div ref={end} />
      </div>

      {intake?.stage !== 'review' && <footer className="flex flex-col gap-2 border-t border-border p-3">
        {closed ? (
          <p className="py-1 text-center text-[13px] text-muted-foreground">This ticket is closed. Start a new chat if you still need help.</p>
        ) : (
          <>
            <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(toTeam); }}>
              <Textarea ref={input} rows={1} value={draft} maxLength={2000} placeholder={placeholder} aria-label="Your message" className="max-h-32 min-h-9 resize-none"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(toTeam); } }} />
              <Button type="submit" size="icon" aria-label="Send" disabled={busy || loading || !draft.trim()}><FiSend /></Button>
            </form>
            {intake && <Button size="sm" variant="ghost" disabled={busy} onClick={() => step({ action: 'cancel' })}>Cancel, no ticket needed</Button>}
            {!handedOff && !intake && <Button size="sm" variant="outline" disabled={busy || loading || toTeam} onClick={talkToTeam}><FiUsers /> Talk to team</Button>}
          </>
        )}
      </footer>}
    </section>
  );
}

/** The floating chat button and its panel. App.jsx leaves it out on the WhatsApp Chat, Number and Templates pages. */
export default function SupportChat({ open, onOpenChange }) {
  if (open) return <ChatPanel onClose={() => onOpenChange(false)} />;
  return (
    <button type="button" aria-label="Need help? Open support chat" onClick={() => onOpenChange(true)}
      className="fixed right-4 bottom-4 z-40 flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[13px] font-semibold text-[color:var(--brand-text,#086561)] shadow-md transition-colors hover:bg-[color:var(--brand-50,var(--color-teal-50))] focus-visible:ring-4 focus-visible:ring-[color:var(--brand-300,var(--color-teal-300))] focus-visible:outline-none">
      <FiMessageCircle className="size-4" /> Need help?
    </button>
  );
}
