import { useState } from 'react';
import { api } from '../../services/api.js';
import { FormRow } from '../settings/SettingsKit.jsx';
import { TYPE_LABELS } from './supportPolicy.js';
import { FilePicker } from './SupportKit.jsx';
import { TicketPhone } from './TicketPhone.jsx';
import { useTicketPhone } from './useTicketPhone.js';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

// Mounted only while open, so it always starts empty.
export default function NewTicketDialog({ onClose, onCreated }) {
  const [form, setForm] = useState({ subject: '', type: '', description: '' });
  const [files, setFiles] = useState([]);
  const phone = useTicketPhone();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (field) => (value) => setForm((f) => ({ ...f, [field]: value?.target ? value.target.value : value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.subject.trim()) return setError('Enter a subject.');
    if (!form.type) return setError('Choose what the ticket is about.');
    if (!form.description.trim()) return setError('Describe the problem.');
    setBusy(true);
    setError('');
    try {
      await phone.save();
      onCreated((await api.createSupportTicket(form, files)).ticket);
    } catch (err) {
      setError(err.message || 'Could not create the ticket. Try again.');
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New ticket</DialogTitle>
            <DialogDescription>Tell us what is wrong. We reply within 24 hours, here and by email.</DialogDescription>
          </DialogHeader>
          <FormRow label="Subject" htmlFor="ticket-subject">
            <Input id="ticket-subject" value={form.subject} maxLength={200} onChange={set('subject')} disabled={busy} autoFocus />
          </FormRow>
          <FormRow label="Type" htmlFor="ticket-type">
            <Select value={form.type} onValueChange={set('type')} disabled={busy}>
              <SelectTrigger id="ticket-type" className="w-full"><SelectValue placeholder="What is it about?" /></SelectTrigger>
              <SelectContent>
                {Object.entries(TYPE_LABELS).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormRow>
          <FormRow label="Description" htmlFor="ticket-description">
            <Textarea id="ticket-description" rows={6} value={form.description} maxLength={10000} onChange={set('description')} disabled={busy} placeholder="What happened, and what did you expect?" />
          </FormRow>
          <TicketPhone field={phone} disabled={busy} />
          <FilePicker files={files} onChange={setFiles} disabled={busy} />
          {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Create ticket'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
