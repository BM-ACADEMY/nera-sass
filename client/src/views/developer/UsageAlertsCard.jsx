import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../services/api.js';
import { ALERT_OPTIONS, alertsChanged, cleanAlerts } from './developerPolicy.js';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const GROUPS = [
  { key: 'when', title: 'When' },
  { key: 'how', title: 'How' },
];

// Usage & Plan > Alerts: GET/PUT /api/api-keys/alerts. One alert per level
// per month (India time), only while an API plan is active.
export default function UsageAlertsCard() {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [whatsappAvailable, setWhatsappAvailable] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api.getApiAlerts()
      .then((d) => {
        if (!active) return;
        const value = cleanAlerts(d.alerts);
        setSaved(value); setDraft(value); setWhatsappAvailable(Boolean(d.whatsapp_available)); setError('');
      })
      .catch((err) => { if (active) setError(err.message || 'Alert settings could not be loaded.'); });
    return () => { active = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const d = await api.saveApiAlerts(draft);
      const value = cleanAlerts(d.alerts);
      setSaved(value); setDraft(value);
      toast.success('Alert settings saved');
    } catch (err) {
      toast.error(err.message || 'Could not save the alert settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="gap-4 rounded-2xl shadow-xs">
      <CardHeader className="block">
        <CardTitle className="text-slate-900">Alerts</CardTitle>
        <CardDescription className="mt-1">We tell the workspace owner once a month when messages reach these levels of the API plan.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && !draft && <p className="text-[13px] text-red-700">{error}</p>}
        {!draft && !error && <Skeleton className="h-24 rounded-lg" />}
        {draft && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {GROUPS.map((group) => (
                <fieldset key={group.key} className="flex flex-col gap-2">
                  <legend className="mb-1 text-[13px] font-medium text-muted-foreground">{group.title}</legend>
                  {ALERT_OPTIONS.filter((o) => o.group === group.key).map((o) => (
                    <label key={o.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 py-2.5 text-[13px] transition-colors hover:bg-muted/60">
                      <input
                        type="checkbox"
                        className="size-4 accent-brand-600"
                        checked={draft[o.key]}
                        disabled={saving}
                        onChange={(e) => setDraft((d) => ({ ...d, [o.key]: e.target.checked }))}
                      />
                      {o.label}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            {draft.whatsapp && !whatsappAvailable && (
              <p className="text-xs text-muted-foreground">WhatsApp alerts start once our alert message is approved by WhatsApp. Until then, alerts go by email.</p>
            )}
            <div>
              <Button onClick={save} disabled={saving || !alertsChanged(saved, draft)}>{saving ? 'Saving…' : 'Save'}</Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
