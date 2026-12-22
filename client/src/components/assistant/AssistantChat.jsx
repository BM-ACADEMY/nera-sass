import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiArrowRight, FiPlus, FiSend, FiX } from 'react-icons/fi';
import { LuSparkles } from 'react-icons/lu';
import { blocksOf, isPagePath, partsOf } from './assistantText.js';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import './assistant.css';

// Getnera AI: the floating button and its panel. The same files are in
// client/src/components/assistant and admin/src/components/assistant.

const SENT = 8; // the server reads only the last messages (services/assistant.js)
const CLOSE_MS = 200; // assistant.css
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const Inline = ({ text, onPage }) => partsOf(text).map((part, i) => {
  const shown = part.path ? <button type="button" onClick={() => onPage(part.path)} className="cursor-pointer font-medium text-[#086561] underline underline-offset-2 hover:text-[#064b4d]">{part.text}</button> : part.text;
  return part.bold ? <strong key={i}>{shown}</strong> : <span key={i}>{shown}</span>;
});

const Answer = ({ text, onPage }) => blocksOf(text).map((block, i) => {
  if (block.type === 'text') return <p key={i} className="whitespace-pre-wrap"><Inline text={block.text} onPage={onPage} /></p>;
  const List = block.type;
  return <List key={i} className={cn('flex flex-col gap-1 pl-4.5', List === 'ol' ? 'list-decimal' : 'list-disc')}>{block.items.map((item, n) => <li key={n}><Inline text={item} onPage={onPage} /></li>)}</List>;
});

const Typing = () => (
  <div role="status" aria-label="Getnera AI is typing" className="flex gap-1 self-start rounded-2xl rounded-bl-sm bg-slate-100 px-3.5 py-3">
    {[0, 150, 300].map((delay) => <span key={delay} className="size-1.5 animate-bounce rounded-full bg-slate-400 motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }} />)}
  </div>
);

/**
 * ask(messages) resolves to { reply, link? }; link ({ label, path }) becomes an
 * "Open <page>" button. `bottom` is a class that places the button above
 * whatever else sits in the corner.
 */
export default function AssistantChat({ ask, suggestions, open, onOpenChange, bottom = 'bottom-4' }) {
  const [shown, setShown] = useState(open); // stays true while the closing animation runs
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const talk = useRef(0); // an answer to a talk that was cleared is dropped
  const end = useRef(null);
  const last = useRef(null);
  const input = useRef(null);
  const button = useRef(null);

  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open) {
      input.current?.focus();
      return undefined;
    }
    const timer = setTimeout(() => setShown(false), still() ? 0 : CLOSE_MS);
    return () => clearTimeout(timer);
  }, [open]);
  // A new answer is read from its first line; anything else scrolls to the end.
  useEffect(() => {
    if (!open) return;
    if (!busy && !error && messages.at(-1)?.role === 'assistant') last.current?.scrollIntoView({ block: 'start' });
    else end.current?.scrollIntoView({ block: 'end' });
  }, [open, messages, busy, error]);

  const close = () => {
    onOpenChange(false);
    button.current?.focus();
  };

  // On a phone the panel covers the page, so it closes.
  const openPage = (path) => {
    if (window.matchMedia('(max-width: 639px)').matches) onOpenChange(false);
    navigate(path);
  };

  const send = async (text) => {
    const question = text.trim();
    if (!question || busy) return;
    const now = talk.current;
    const next = [...messages, { role: 'user', content: question }];
    setMessages(next);
    setDraft('');
    setError('');
    setBusy(true);
    try {
      const { reply, link } = await ask(next.slice(-SENT).map(({ role, content }) => ({ role, content })));
      if (talk.current === now) setMessages([...next, { role: 'assistant', content: reply, link: isPagePath(link?.path) ? link : null }]);
    } catch (err) {
      if (talk.current !== now) return;
      setError(err.message || 'Getnera AI could not answer. Please try again.');
      setMessages(messages);
      setDraft(question);
    } finally {
      if (talk.current === now) setBusy(false);
      input.current?.focus();
    }
  };

  const newChat = () => {
    talk.current += 1;
    setMessages([]);
    setDraft('');
    setError('');
    setBusy(false);
    input.current?.focus();
  };

  return (
    <>
      <button ref={button} type="button" aria-label="Ask Getnera AI" title="Ask Getnera AI" aria-expanded={open} onClick={() => onOpenChange(true)}
        className={cn('assistant-button fixed right-4 z-40 flex size-11 cursor-pointer items-center justify-center rounded-full bg-[#086561] text-white shadow-lg hover:bg-[#064b4d] focus-visible:ring-4 focus-visible:ring-teal-300 focus-visible:outline-none', bottom, shown && 'pointer-events-none')} data-state={open ? 'open' : 'closed'}>
        <LuSparkles className="size-5" />
      </button>

      {shown && (
        <section role="dialog" aria-label="Getnera AI" data-state={open ? 'open' : 'closed'} onKeyDown={(e) => e.key === 'Escape' && close()}
          className="assistant-panel fixed right-4 bottom-4 z-50 flex h-[min(34rem,calc(100svh-2rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
          <header className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
            <LuSparkles className="size-4.5 text-[#086561]" />
            <h2 className="flex-1 text-sm font-bold">Getnera AI</h2>
            {messages.length > 0 && <Button size="sm" variant="ghost" onClick={newChat}><FiPlus /> New chat</Button>}
            <Button size="icon" variant="ghost" aria-label="Close Getnera AI" onClick={close}><FiX /></Button>
          </header>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 text-sm" aria-live="polite">
            {!messages.length && (
              <div className="my-auto flex flex-col items-start gap-2">
                <p className="mb-1! text-base font-semibold">What do you want to know?</p>
                {suggestions.map((text) => (
                  <button key={text} type="button" disabled={busy} onClick={() => send(text)}
                    className="cursor-pointer rounded-full border border-slate-200 px-3.5 py-2 text-left text-[13px] font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50">{text}</button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} ref={i === messages.length - 1 ? last : null} className={cn('flex max-w-[85%] scroll-mt-4 flex-col gap-1.5 rounded-2xl px-3.5 py-2 break-words', m.role === 'user' ? 'self-end rounded-br-sm bg-[#086561] text-white' : 'self-start rounded-bl-sm bg-slate-100')}>
                {m.role === 'user' ? <span className="whitespace-pre-wrap">{m.content}</span> : <Answer text={m.content} onPage={openPage} />}
                {m.link && <Button size="sm" variant="outline" className="mt-1 mb-1 self-start bg-white" onClick={() => openPage(m.link.path)}>Open {m.link.label} <FiArrowRight /></Button>}
              </div>
            ))}
            {busy && <Typing />}
            {error && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">{error}</p>}
            <div ref={end} />
          </div>

          <form className="flex items-end gap-2 border-t border-slate-200 p-3" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
            <Textarea ref={input} rows={1} value={draft} maxLength={500} placeholder="Ask about Getnera or your data" aria-label="Your question" className="max-h-32 min-h-9 resize-none"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
            <Button type="submit" size="icon" aria-label="Send" className="bg-[#086561] hover:bg-[#064b4d]" disabled={busy || !draft.trim()}><FiSend /></Button>
          </form>
        </section>
      )}
    </>
  );
}
