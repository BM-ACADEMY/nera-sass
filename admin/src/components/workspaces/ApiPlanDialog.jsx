import React, { useState } from 'react';
import { toast } from 'sonner';
import axiosClient from '../../api/axiosClient';
import { FormField } from '../FormField';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { shortDate } from '../../utils/time';

const NOTE_HELP = 'Why you are doing this (3 to 300 characters). It is saved in the audit trail.';
const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

// Grant an API plan for some days, or add days to the current one. Mounted
// only while open, so every opening starts with an empty form.
const ApiPlanDialog = ({ kind, tenantId, plans, currentPlan, until, onClose, onDone }) => {
  const grant = kind === 'grant';
  const [planCode, setPlanCode] = useState(currentPlan || plans[0]?.code || '');
  const [days, setDays] = useState('30');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const running = Boolean(until && new Date(until) > new Date());
  const close = () => { if (!saving) onClose(); };

  const submit = async (e) => {
    e.preventDefault();
    const n = Number(days);
    const trimmed = note.trim();
    if (grant && !planCode) { setError('Choose a plan.'); return; }
    if (!Number.isInteger(n) || n < 1 || n > 366) { setError('Days must be a whole number from 1 to 366.'); return; }
    if (trimmed.length < 3 || trimmed.length > 300) { setError('Write a note of 3 to 300 characters.'); return; }
    setSaving(true);
    try {
      const res = await axiosClient.post(`/admin/tenants/${tenantId}/messaging-api/plan/${kind}`, { ...(grant ? { plan_code: planCode } : {}), days: n, note: trimmed });
      toast.success(`API plan ${grant ? 'granted' : 'extended'} until ${shortDate(res.data.api_plan_until)}`);
      onDone();
    } catch (err) {
      setError(err.response?.data?.error || 'That did not work. Nothing was changed.');
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{grant ? 'Grant an API plan' : 'Extend the API plan'}</DialogTitle>
            <DialogDescription>
              {grant
                ? 'Starts today and ends by itself. No payment is taken and no invoice is issued.'
                : running ? `Adds days after ${shortDate(until)}, the current end date.` : `This plan ended on ${shortDate(until)}. The days count from today.`}
            </DialogDescription>
          </DialogHeader>
          {grant && currentPlan && (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              This replaces the current plan{running ? `, which runs until ${shortDate(until)}` : ''}. The new end date counts from today.{running ? ' To add days instead, use Extend.' : ''}
            </div>
          )}
          {grant && (
            <FormField label="API plan" htmlFor="ap-plan">
              <select id="ap-plan" className={selectClass} value={planCode} onChange={(e) => { setPlanCode(e.target.value); setError(''); }}>
                {plans.map((p) => <option key={p.code} value={p.code}>{p.name} ({Number(p.messages_month).toLocaleString('en-IN')} messages a month)</option>)}
              </select>
            </FormField>
          )}
          <FormField label={grant ? 'Days' : 'Days to add'} htmlFor="ap-days">
            <Input id="ap-days" type="number" min="1" max="366" inputMode="numeric" value={days} onChange={(e) => { setDays(e.target.value); setError(''); }} />
          </FormField>
          <FormField label="Note" htmlFor="ap-note" hint={NOTE_HELP} error={error}>
            <Textarea id="ap-note" rows={3} maxLength={300} value={note} onChange={(e) => { setNote(e.target.value); setError(''); }} placeholder="e.g. Pilot customer, free for the first month" />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={close}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving && <Spinner />} {grant ? 'Grant API plan' : 'Extend'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ApiPlanDialog;
