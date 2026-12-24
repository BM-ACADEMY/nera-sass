import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FiSend } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import ConfirmDialog from '../ConfirmDialog';
import { FormField } from '../FormField';
import ApiPlanDialog from './ApiPlanDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { fullDateTime, shortDate } from '../../utils/time';

const apiError = (err, fallback) => err.response?.data?.error || fallback;
// Radix Select items cannot use '' as a value.
const NO_PLAN = 'none';
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const parseNumbers = (text) => text.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);

const Stat = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
    <dd className="mt-1 text-[13.5px] font-medium break-words">{children ?? <span className="text-muted-foreground">None</span>}</dd>
  </div>
);

// The Messaging API add-on (OTP and notifications) of one workspace: on/off,
// API plan, approved sending numbers and this month's usage. Founder only:
// the server answers 403 to everyone else and the card is then not shown.
const MessagingApiCard = ({ tenantId, workspaceType }) => {
  const [data, setData] = useState(null);
  const [hidden, setHidden] = useState(false);
  const [plan, setPlan] = useState('');
  const [numbers, setNumbers] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [planDialog, setPlanDialog] = useState(null); // 'grant' | 'extend' | null

  const load = useCallback(async () => {
    try {
      const res = await axiosClient.get(`/admin/tenants/${tenantId}/messaging-api`);
      setData(res.data);
      setPlan(res.data.messaging_api.api_plan || '');
      const saved = res.data.messaging_api.approved_phone_number_ids || [];
      const connected = (res.data.connected_numbers || []).map((n) => n.phone_number_id);
      // Nothing saved yet: fill in the workspace's connected WhatsApp number.
      setNumbers((saved.length ? saved : connected).join(', '));
      setHidden(false);
    } catch (err) {
      if (err.response?.status === 403) setHidden(true);
      else toast.error(apiError(err, 'Could not load the Messaging API for this workspace'));
    }
  }, [tenantId]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  if (hidden) return null;

  const settings = data?.messaging_api || null;
  const apiOnly = workspaceType === 'api_only';
  // Only API only workspaces get the Messaging API. A Full workspace that
  // still has it on keeps the card, so staff can switch it off.
  if (!apiOnly && (!settings || !settings.enabled)) return null;
  const usage = data?.usage || null;
  const plans = data?.api_plans || [];
  const connected = data?.connected_numbers || [];
  const savedPlan = settings?.api_plan || '';
  const savedNumbers = (settings?.approved_phone_number_ids || []).join(', ');
  const dirty = Boolean(settings) && (plan !== savedPlan || parseNumbers(numbers).join(',') !== parseNumbers(savedNumbers).join(','));
  // When the plan ends, and whether the customer paid for it.
  const until = settings?.api_plan_until || null;
  let planEnd = savedPlan ? 'No end date (staff plan)' : '';
  if (until && savedPlan) planEnd = `${data.api_plan_source === 'paid' ? 'Paid' : 'Granted'} until ${shortDate(until)}`;
  else if (until) planEnd = `Ended ${shortDate(until)}`;
  const unsaved = dirty ? 'Save or cancel your changes first' : undefined;
  const reset = () => { setPlan(savedPlan); setNumbers(savedNumbers); setError(''); };

  const save = async (enabled) => {
    const ids = parseNumbers(numbers);
    if (ids.some((id) => !/^\d{5,30}$/.test(id))) { setError('Sending numbers are WhatsApp phone number ids: digits only, separated by commas.'); return false; }
    if (enabled && ids.length === 0 && connected.length === 0) { setError('Connect a WhatsApp number to this workspace, or add a sending number, before switching on.'); return false; }
    setSaving(true);
    try {
      await axiosClient.put(`/admin/tenants/${tenantId}/messaging-api`, { enabled, approved_phone_number_ids: ids, api_plan: plan || null });
      toast.success(enabled === settings.enabled ? 'Messaging API settings saved' : `Messaging API switched ${enabled ? 'on' : 'off'}`);
      setError('');
      await load();
      return true;
    } catch (err) {
      setError(apiError(err, 'That did not work. Nothing was changed.'));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const toggle = () => {
    if (!settings.enabled) { save(true); return; }
    setConfirm({
      title: 'Switch off the Messaging API?',
      description: 'Every OTP and notification this workspace sends through the API will be refused straight away. The plan and approved numbers are kept.',
      actionLabel: 'Switch off',
      destructive: true,
      run: () => save(false),
    });
  };

  return (
    <Card className="gap-4">
      <CardHeader className="px-4 sm:px-6">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-[15px]">
            <FiSend className="text-slate-500" /> Messaging API
            {settings && <Badge variant={settings.enabled ? 'success' : 'muted'}>{settings.enabled ? 'On' : 'Off'}</Badge>}
          </CardTitle>
          <CardDescription className="mt-1 text-xs">OTP and notification sending through the API. Only approved numbers can send. Every change is audited.</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!settings || saving || dirty || !until} title={unsaved || (until ? undefined : 'There is no API plan with an end date')} onClick={() => setPlanDialog('extend')}>Extend</Button>
          <Button size="sm" variant="outline" disabled={!settings?.enabled || saving || dirty || plans.length === 0} title={unsaved || (settings?.enabled ? undefined : 'Switch the Messaging API on first')} onClick={() => setPlanDialog('grant')}>Grant API plan</Button>
          <Button size="sm" variant={settings?.enabled ? 'outline' : 'default'} disabled={!settings || saving} onClick={toggle}>
            {saving && <Spinner />} {settings?.enabled ? 'Switch off' : 'Switch on'}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 px-4 sm:px-6">
        {!apiOnly && (
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            This workspace is Full but the Messaging API is still on. Switch it off, or change the workspace type to API only.
          </div>
        )}
        {!data ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><Spinner /> Loading</div>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label={`Used in ${usage.month}`}>{`${fmt(usage.used.total)} (${fmt(usage.used.otp)} OTP, ${fmt(usage.used.notification)} notifications)`}</Stat>
              <Stat label="API plan left">
                {usage.plan ? `${fmt(usage.messages_left)} of ${fmt(usage.plan.messages_month)}` : <span className="text-muted-foreground">None</span>}
                {planEnd && <div className="mt-0.5 text-xs font-normal text-muted-foreground">{planEnd}</div>}
              </Stat>
              <Stat label="Included OTPs left">{`${fmt(usage.included_otps_left)} of ${fmt(usage.included_otps)}`}</Stat>
              <Stat label="Last changed">{settings.changed_at ? `${fullDateTime(settings.changed_at)}${settings.changed_by_name ? ` by ${settings.changed_by_name}` : settings.changed_by != null ? ` by user #${settings.changed_by}` : ''}` : 'Never'}</Stat>
            </dl>
            <div className="flex flex-col gap-4">
              <div className="grid items-start gap-4 md:grid-cols-[minmax(240px,320px)_1fr]">
                <FormField label="API plan" htmlFor="mapi-plan" hint="Choosing a plan here gives it free with no end date. To let the customer pay, leave No plan.">
                  <Select value={plan || NO_PLAN} disabled={saving} onValueChange={(v) => setPlan(v === NO_PLAN ? '' : v)}>
                    <SelectTrigger id="mapi-plan" className="h-10 w-full bg-background"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_PLAN}>No plan</SelectItem>
                      {plans.map((p) => (
                        <SelectItem key={p.code} value={p.code}>
                          {p.name} · {fmt(p.messages_month)} msgs · ₹{fmt(p.price_inr)}/mo
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label="Approved sending numbers" htmlFor="mapi-numbers" error={error} hint="WhatsApp phone number ids (not the phone number), separated by commas. Up to 20.">
                  <Input id="mapi-numbers" className="h-10 bg-background font-mono text-sm" value={numbers} disabled={saving} onChange={(e) => { setNumbers(e.target.value); setError(''); }} placeholder="e.g. 123456789012345" />
                  {connected.length > 0 ? (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      Connected WhatsApp:
                      {connected.map((n) => {
                        const added = parseNumbers(numbers).includes(n.phone_number_id);
                        return (
                          <button
                            key={n.phone_number_id}
                            type="button"
                            disabled={saving || added}
                            onClick={() => { setNumbers([...parseNumbers(numbers), n.phone_number_id].join(', ')); setError(''); }}
                            className={`rounded-full px-2 py-0.5 font-medium ring-1 ${added ? 'bg-green-50 text-green-700 ring-green-200' : 'cursor-pointer text-primary ring-primary/30 hover:bg-primary/5'}`}
                            title={n.phone_number_id}
                          >
                            {n.whatsapp_number ? `+${n.whatsapp_number}` : n.phone_number_id}{added ? ' ✓ added' : ' + Add'}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-1 text-xs text-amber-700">No WhatsApp number is connected to this workspace yet.</div>
                  )}
                </FormField>
              </div>
              <div className="flex items-center justify-end gap-3">
                {dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
                <Button variant="outline" disabled={saving || !dirty} onClick={reset}>Cancel</Button>
                <Button disabled={saving || !dirty} onClick={() => save(settings.enabled)}>{saving && <Spinner />} Save changes</Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
      {planDialog && (
        <ApiPlanDialog
          kind={planDialog}
          tenantId={tenantId}
          plans={plans}
          currentPlan={savedPlan}
          until={until}
          onClose={() => setPlanDialog(null)}
          onDone={() => { setPlanDialog(null); load(); }}
        />
      )}
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </Card>
  );
};

export default MessagingApiCard;
