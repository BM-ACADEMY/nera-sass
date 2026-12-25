import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FiCheck, FiLock, FiUnlock } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { FormField } from '../FormField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { fullDateTime, shortDate } from '../../utils/time';

const DAY_MS = 86400000;
const MODES = {
  off: 'Plan locks are off (PLAN_ACCESS_MODE=off). Nothing is locked for customers yet; this is what the plan would give.',
  report: 'Plan locks are in report mode. Nothing is locked for customers yet; refusals are only written down.',
};
const STATES = {
  plan: ['success', 'Active'], trial: ['info', 'Free trial'], cancelled: ['warning', 'Cancelled, still paid'],
  none: ['muted', 'No plan'], ended: ['muted', 'Ended'], api_only: ['muted', 'API only'],
};
// The end of the chosen day in India, where the customers are.
const endOfDay = (day) => new Date(`${day}T23:59:59+05:30`);
const indiaDay = (time) => new Date(time).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Opens one more section for this workspace until a date. Founder only on the server. */
const OpenSectionDialog = ({ tenantId, sections, onClose, onSaved }) => {
  const [section, setSection] = useState(sections[0].section);
  const [day, setDay] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (!day) { setError('Choose the last day.'); return; }
    if (reason.trim().length < 3) { setError('Write a reason of 3 to 300 characters.'); return; }
    setSaving(true);
    try {
      const res = await axiosClient.post(`/admin/tenants/${tenantId}/plan-access/extra`, { section, until: endOfDay(day), reason: reason.trim() });
      toast.success(`${sections.find((row) => row.section === section).label} is open until ${shortDate(endOfDay(day))}`);
      onSaved(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'That did not work. Nothing was changed.');
      setSaving(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>Open a section</DialogTitle>
            <DialogDescription>Opens one section for this workspace, next to what its plan has. It locks again by itself after the last day.</DialogDescription>
          </DialogHeader>
          <FormField label="Section" htmlFor="x-section">
            <select id="x-section" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" value={section} onChange={(e) => setSection(e.target.value)}>
              {sections.map((row) => <option key={row.section} value={row.section}>{row.label}</option>)}
            </select>
          </FormField>
          <FormField label="Last day" htmlFor="x-day" hint="At most one year from now.">
            <Input id="x-day" type="date" min={indiaDay(Date.now())} max={indiaDay(Date.now() + 365 * DAY_MS)} value={day} onChange={(e) => { setDay(e.target.value); setError(''); }} />
          </FormField>
          <FormField label="Reason" htmlFor="x-reason" hint="3 to 300 characters. It is saved in the audit trail." error={error && <span role="alert">{error}</span>}>
            <Textarea id="x-reason" rows={3} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving && <Spinner />} Open section</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

// What this workspace's plan opens and locks, why, and the last changes.
const PlanAccessCard = ({ tenantId, refreshKey }) => {
  const [data, setData] = useState(null); // null: loading, false: failed, 'hidden': no billing access
  const [opening, setOpening] = useState(false);

  const load = useCallback(() => axiosClient.get(`/admin/tenants/${tenantId}/plan-access`)
    .then((res) => setData(res.data))
    .catch((err) => setData(err.response?.status === 403 ? 'hidden' : false)), [tenantId]);
  useEffect(() => { load(); }, [load, refreshKey]);

  if (data === 'hidden') return null;
  const access = data?.access;
  const [tone, state] = STATES[access?.state] || ['muted', access?.state];
  // A section opened for a while can be opened for longer.
  const choices = (access?.sections || []).filter((row) => !row.open || row.extra_until);

  return (
    <Card className="gap-4">
      <CardHeader className="px-4 sm:px-6">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-[15px]"><FiUnlock className="text-slate-500" /> Plan access</CardTitle>
          <CardDescription className="mt-1 text-xs">{MODES[access?.mode] || 'Which sections are open for this customer, and why.'}</CardDescription>
        </div>
        {data?.can_open && access.state !== 'api_only' && choices.length > 0 && <Button size="sm" variant="outline" onClick={() => setOpening(true)}>Open a section</Button>}
      </CardHeader>
      <CardContent className="flex flex-col gap-5 px-4 sm:px-6">
        {data === null && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Spinner /> Loading</div>}
        {data === false && <p className="text-sm text-muted-foreground">Plan access could not be loaded. <button type="button" className="text-primary underline" onClick={load}>Try again</button></p>}
        {access && (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <strong>{access.plan?.name || access.last_plan || 'No plan'}</strong>
              <Badge variant={tone}>{state}</Badge>
              {access.until && <span className="text-muted-foreground">{access.state === 'ended' ? 'Ended on' : 'Until'} {shortDate(access.until)}</span>}
            </div>
            <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
              {access.sections.map((row) => (
                <li key={row.section} className="flex gap-2.5 text-[13px]">
                  {row.open ? <FiCheck className="mt-0.5 shrink-0 text-green-600" aria-hidden="true" /> : <FiLock className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                  <div className="min-w-0">
                    <span className="font-medium">{row.label}</span><span className="sr-only">{row.open ? ', open' : ', locked'}</span>
                    <div className="text-xs break-words text-muted-foreground">{row.why}{row.extra_until ? `, until ${shortDate(row.extra_until)}` : ''}</div>
                  </div>
                </li>
              ))}
            </ul>
            <div>
              <h4 className="text-xs font-semibold text-muted-foreground">Last changes</h4>
              {data.history.length === 0 ? <p className="mt-1 text-[13px] text-muted-foreground">No payment, grant or trial yet.</p> : (
                <ul className="mt-1 divide-y divide-border">
                  {data.history.map((row) => (
                    <li key={`${row.at}${row.text}`} className="py-2 text-[13px]">
                      <div className="flex flex-wrap justify-between gap-x-4"><span className="font-medium">{row.text}</span><span className="text-xs text-muted-foreground">{fullDateTime(row.at)}{row.by ? ` by ${row.by}` : ''}</span></div>
                      {row.note && <div className="text-xs break-words text-muted-foreground">{row.note}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </CardContent>
      {opening && <OpenSectionDialog tenantId={tenantId} sections={choices} onClose={() => setOpening(false)} onSaved={(next) => { setData(next); setOpening(false); }} />}
    </Card>
  );
};

export default PlanAccessCard;
