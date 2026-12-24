import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CreditCard, MessageSquare } from 'lucide-react';
import { api } from '../../services/api.js';
import { useLead } from '../../hooks/useLeads.js';
import { FormRow } from '../settings/SettingsKit.jsx';
import { CopyButton } from '../developer/DeveloperKit.jsx';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';

const STATUSES = ['new', 'warm', 'hot', 'cold', 'converted', 'lost'];
const title = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// Dashboard: one lead at a glance, with the quick changes, opened from a
// payment or a hot lead.
export default function LeadActionsDrawer({ leadId, onClose, onUpdate, navigate }) {
  const { lead, conversations, loading, refetch } = useLead(leadId);
  const [notesText, setNotesText] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [selectedScore, setSelectedScore] = useState(0);
  const [savingNotes, setSavingNotes] = useState(false);

  // Payment Link generator state
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDesc, setPaymentDesc] = useState('');
  const [generatedLink, setGeneratedLink] = useState('');
  const [generatingLink, setGeneratingLink] = useState(false);

  useEffect(() => {
    if (lead) {
      setNotesText(lead.notes || '');
      setSelectedStatus(lead.status || '');
      setSelectedScore(lead.score || 0);
      setGeneratedLink('');
    }
  }, [lead]);

  // Handle Note Save
  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      await api.updateLead(leadId, { notes: notesText });
      toast.success('Notes saved successfully');
      refetch();
      onUpdate();
    } catch (err) {
      console.error('Failed to save notes:', err);
      toast.error('Failed to save notes');
    } finally {
      setSavingNotes(false);
    }
  };

  // Handle Status Update
  const handleStatusChange = async (newStatus) => {
    if (!newStatus || newStatus === selectedStatus) return;
    setSelectedStatus(newStatus);
    try {
      await api.updateLead(leadId, { status: newStatus });
      toast.success(`Status updated to ${newStatus}`);
      refetch();
      onUpdate();
    } catch (err) {
      console.error('Failed to change status:', err);
      toast.error('Failed to update status');
    }
  };

  // Handle Score Update
  const handleScoreChange = async (newScore) => {
    setSelectedScore(newScore);
    try {
      await api.updateLead(leadId, { score: parseInt(newScore) });
      toast.success(`Lead score updated: ${newScore}`);
      refetch();
      onUpdate();
    } catch (err) {
      console.error('Failed to update score:', err);
      toast.error('Failed to update score');
    }
  };

  // Create Payment Link
  const handleCreatePayment = async (e) => {
    e.preventDefault();
    if (!paymentAmount || isNaN(paymentAmount)) {
      return toast.error('Please enter a valid amount');
    }
    setGeneratingLink(true);
    try {
      const res = await api.createPaymentLink(leadId, parseFloat(paymentAmount), paymentDesc || 'Service Fee');
      if (res && res.link) {
        setGeneratedLink(res.link);
        toast.success('Payment link generated!');
        onUpdate();
      } else {
        throw new Error('Link missing in API response');
      }
    } catch (err) {
      console.error('Payment generation error:', err);
      toast.error('Failed to generate payment link');
    } finally {
      setGeneratingLink(false);
    }
  };

  const last = conversations?.[conversations.length - 1];
  return (
    <Sheet open onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b border-border px-5 py-4 pr-12">
          <SheetTitle className="truncate text-lg">{lead?.name || (loading ? 'Loading lead' : 'Lead')}</SheetTitle>
          <SheetDescription>{lead?.brand_name || 'Lead details'}</SheetDescription>
        </SheetHeader>
        {loading && !lead ? (
          <div role="status" aria-label="Loading" className="flex flex-col gap-4 p-5"><Skeleton className="h-28" /><Skeleton className="h-9" /><Skeleton className="h-24" /></div>
        ) : !lead ? (
          <p className="p-8 text-center text-sm text-muted-foreground">This lead could not be found.</p>
        ) : (
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
            <dl className="divide-y divide-border text-sm">
              {[['Phone', lead.phone], ['Email', lead.email], ['Interest', lead.interest]].filter(([, value]) => value).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2.5 first:pt-0"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 text-right font-medium break-words">{value}</dd></div>
              ))}
            </dl>
            <Button variant="outline" onClick={() => navigate('/inbox', { state: { leadId } })}><MessageSquare size={16} /> Open WhatsApp chat</Button>

            <FormRow label="Status" htmlFor="drawer-status">
              <Select value={selectedStatus} onValueChange={handleStatusChange}>
                <SelectTrigger id="drawer-status" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{STATUSES.map((status) => <SelectItem key={status} value={status}>{title(status)}</SelectItem>)}</SelectContent>
              </Select>
            </FormRow>
            <FormRow label={`Score: ${selectedScore}`} htmlFor="drawer-score">
              <input id="drawer-score" type="range" min="0" max="100" value={selectedScore} className="w-full cursor-pointer accent-primary"
                onChange={(e) => setSelectedScore(e.target.value)} onPointerUp={(e) => handleScoreChange(e.target.value)}
                onKeyUp={(e) => { if (e.key.startsWith('Arrow')) handleScoreChange(e.target.value); }} />
            </FormRow>
            <FormRow label="Notes" htmlFor="drawer-notes">
              <Textarea id="drawer-notes" rows={4} value={notesText} onChange={(e) => setNotesText(e.target.value)} placeholder="What your team should know about this lead" />
              <Button size="sm" variant="outline" className="self-end" onClick={handleSaveNotes} disabled={savingNotes || notesText === (lead.notes || '')}>{savingNotes && <Spinner />} Save notes</Button>
            </FormRow>

            <div className="flex flex-col gap-3 border-t border-border pt-5">
              <h4 className="text-sm font-semibold">Payment link</h4>
              {generatedLink ? (
                <div className="flex flex-col gap-2">
                  <Input readOnly value={generatedLink} aria-label="Payment link" onFocus={(e) => e.target.select()} />
                  <div className="flex gap-2"><CopyButton text={generatedLink} label="Copy link" /><Button size="sm" variant="ghost" onClick={() => setGeneratedLink('')}>Create another</Button></div>
                </div>
              ) : (
                <form onSubmit={handleCreatePayment} className="flex flex-col gap-3">
                  <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
                    <Input type="number" min="1" step="any" required value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} placeholder="Amount (₹)" aria-label="Amount in rupees" />
                    <Input value={paymentDesc} onChange={(e) => setPaymentDesc(e.target.value)} placeholder="What it is for" aria-label="What it is for" />
                  </div>
                  <Button type="submit" disabled={generatingLink}>{generatingLink ? <Spinner /> : <CreditCard size={16} />} Create link</Button>
                </form>
              )}
            </div>

            {last && (
              <div className="border-t border-border pt-5">
                <h4 className="mb-2 text-sm font-semibold">Last message</h4>
                <p className="text-sm break-words whitespace-pre-wrap text-slate-700">{last.content}</p>
                <p className="mt-1! text-xs text-muted-foreground">{last.direction === 'inbound' ? 'Customer' : 'Your team'}{last.timestamp ? `, ${new Date(last.timestamp).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</p>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
