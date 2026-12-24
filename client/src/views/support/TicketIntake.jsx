import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FiEdit2, FiImage, FiPaperclip, FiX } from 'react-icons/fi';
import { FILE_TYPES, TYPE_LABELS, filesProblem } from './supportPolicy.js';
import { TicketPhone } from './TicketPhone.jsx';
import { useTicketPhone } from './useTicketPhone.js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const chip = 'max-w-full cursor-pointer truncate rounded-full border border-slate-300 bg-card px-3 py-1.5 text-[13px] font-medium hover:border-[color:var(--brand-300,var(--color-teal-400))] hover:bg-[color:var(--brand-50,var(--color-teal-50))] disabled:opacity-60';

// Quick answers under the bot's question. onStep({ action, ... }, files) sends one step.
export function IntakeQuestion({ intake, busy, onStep }) {
  const picker = useRef(null);
  const attach = (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    const problem = filesProblem([...intake.files, ...files]);
    if (problem) toast.error(problem);
    else if (files.length) onStep({ action: 'answer' }, files);
  };
  const pick = (text, index) => onStep(intake.stage === 'fix' ? { action: 'fixed', value: index === 0 ? 'yes' : 'no' } : { action: 'answer', body: text });
  return (
    <div className="flex flex-wrap gap-2">
      {intake.picks.map((text, index) => <button key={text} type="button" title={text} disabled={busy} onClick={() => pick(text, index)} className={chip}>{text}</button>)}
      {intake.upload && (
        <>
          <input ref={picker} type="file" multiple hidden accept={FILE_TYPES.join(',')} onChange={attach} aria-label="Add a screenshot" />
          <button type="button" disabled={busy} onClick={() => picker.current.click()} className={`${chip} flex items-center gap-1.5`}><FiImage /> Add screenshot</button>
        </>
      )}
      {intake.stage === 'ask' && <button type="button" disabled={busy} onClick={() => onStep({ action: 'skip' })} className="cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-medium text-muted-foreground hover:bg-muted">Skip</button>}
    </div>
  );
}

const Row = ({ label, children }) => (
  <div className="flex flex-col gap-1">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    {children}
  </div>
);

// The summary. The ticket is made only by its "Raise ticket" button.
export function IntakeSummary({ intake, busy, onStep }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(intake.draft);
  const phone = useTicketPhone();
  const [phoneError, setPhoneError] = useState('');
  const [saving, setSaving] = useState(false);
  const raise = async (event) => {
    event.preventDefault();
    setPhoneError('');
    setSaving(true);
    try {
      await phone.save();
      await onStep({ action: 'raise', ...draft });
    } catch (error) {
      setPhoneError(error.message || 'Could not save the number. Try again, or leave it empty.');
    } finally {
      setSaving(false);
    }
  };
  const set = (key) => (event) => setDraft({ ...draft, [key]: event.target.value });
  return (
    <form className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 text-sm shadow-sm" onSubmit={raise}>
      <Row label="Type">
        {editing
          ? <select className="h-9 rounded-md border border-border bg-card px-2 text-sm" value={draft.type} onChange={set('type')} aria-label="Type">{Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          : <span>{TYPE_LABELS[draft.type]}</span>}
      </Row>
      <Row label="Subject">
        {editing ? <Input required maxLength={200} value={draft.subject} onChange={set('subject')} aria-label="Subject" /> : <span className="font-semibold break-words">{draft.subject}</span>}
      </Row>
      <Row label="Details">
        {editing ? <Textarea required rows={6} maxLength={10000} value={draft.details} onChange={set('details')} aria-label="Details" /> : <span className="break-words whitespace-pre-wrap">{draft.details}</span>}
      </Row>
      <Row label="Attachments">
        {intake.files.length === 0 && <span className="text-muted-foreground">None</span>}
        {intake.files.map((file) => (
          <span key={file.id} className="flex items-center gap-1.5">
            <FiPaperclip className="shrink-0" /> <span className="truncate">{file.name}</span>
            <button type="button" disabled={busy} aria-label={`Remove ${file.name}`} onClick={() => onStep({ action: 'remove_file', file_id: file.id })} className="cursor-pointer text-muted-foreground hover:text-foreground"><FiX /></button>
          </span>
        ))}
      </Row>
      <TicketPhone field={phone} disabled={busy || saving} />
      {phoneError && <p role="alert" className="text-[13px] text-red-700">{phoneError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || saving || !draft.subject.trim() || !draft.details.trim()}>Raise ticket</Button>
        {!editing && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setEditing(true)}><FiEdit2 /> Edit</Button>}
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onStep({ action: 'cancel' })}>Cancel</Button>
      </div>
    </form>
  );
}
