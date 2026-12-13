import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FiSend } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import ConfirmDialog from '../ConfirmDialog';
import { FormField } from '../FormField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { fullDateTime } from '../../utils/time';

const apiError = (err, fallback) => err.response?.data?.error || fallback;
const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const parseNumbers = (text) => text.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);

const Stat = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt>
    <dd className="mt-1 text-[13.5px] font-medium break-words">{children ?? <span className="text-muted-foreground">None</span>}</dd>
  </div>
);

// The Messaging API add-on (OTP and notifications) of one workspace: on/off,
// API plan, approved sending numbers and this month's usage. Founder only:
// the server answers 403 to everyone else and the card is then not shown.
const MessagingApiCard = ({ tenantId }) => {
  const [data, setData] = useState(null);
  const [hidden, setHidden] = useState(false);
  const [plan, setPlan] = useState('');
  const [numbers, setNumbers] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await axiosClient.get(`/admin/tenants/${tenantId}/messaging-api`);
      setData(res.data);
      setPlan(res.data.messaging_api.api_plan || '');
      setNumbers((res.data.messaging_api.approved_phone_number_ids || []).join(', '));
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
  const usage = data?.usage || null;
  const plans = data?.api_plans || [];

  const save = async (enabled) => {
    const ids = parseNumbers(numbers);
    if (ids.some((id) => !/^\d{5,30}$/.test(id))) { setError('Sending numbers are WhatsApp phone number ids: digits only, separated by commas.'); return false; }
    if (enabled && ids.length === 0) { setError('Add at least one approved sending number before switching on.'); return false; }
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
            <FiSend className="text-primary" /> Messaging API
            {settings && <Badge variant={settings.enabled ? 'success' : 'muted'}>{settings.enabled ? 'On' : 'Off'}</Badge>}
          </CardTitle>
          <CardDescription className="mt-1 text-xs">OTP and notification sending through the API. Only approved numbers can send. Every change is audited.</CardDescription>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={settings?.enabled ? 'outline' : 'default'} disabled={!settings || saving} onClick={toggle}>
            {saving && <Spinner />} {settings?.enabled ? 'Switch off' : 'Switch on'}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 px-4 sm:px-6">
        {!data ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><Spinner /> Loading</div>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label={`Used in ${usage.month}`}>{`${fmt(usage.used.total)} (${fmt(usage.used.otp)} OTP, ${fmt(usage.used.notification)} notifications)`}</Stat>
              <Stat label="API plan left">{usage.plan ? `${fmt(usage.messages_left)} of ${fmt(usage.plan.messages_month)}` : null}</Stat>
              <Stat label="Included OTPs left">{`${fmt(usage.included_otps_left)} of ${fmt(usage.included_otps)}`}</Stat>
              <Stat label="Last changed">{settings.changed_at ? `${fullDateTime(settings.changed_at)}${settings.changed_by_name ? ` by ${settings.changed_by_name}` : settings.changed_by != null ? ` by user #${settings.changed_by}` : ''}` : 'Never'}</Stat>
            </dl>
            <div className="grid gap-4 sm:grid-cols-[200px_1fr_auto] sm:items-end">
              <FormField label="API plan" htmlFor="mapi-plan">
                <select id="mapi-plan" className={selectClass} value={plan} disabled={saving} onChange={(e) => setPlan(e.target.value)}>
                  <option value="">None</option>
                  {plans.map((p) => <option key={p.code} value={p.code}>{p.name} ({fmt(p.messages_month)} a month, ₹{p.price_inr})</option>)}
                </select>
              </FormField>
              <FormField label="Approved sending numbers" htmlFor="mapi-numbers" error={error} hint="WhatsApp phone number ids, separated by commas (up to 20).">
                <Input id="mapi-numbers" value={numbers} disabled={saving} onChange={(e) => { setNumbers(e.target.value); setError(''); }} placeholder="e.g. 123456789012345" />
              </FormField>
              <Button size="sm" disabled={saving} onClick={() => save(settings.enabled)}>Save</Button>
            </div>
          </>
        )}
      </CardContent>
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </Card>
  );
};

export default MessagingApiCard;
