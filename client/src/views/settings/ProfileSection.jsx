import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FiInfo } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { canEditWorkspace, roleLabel, workspaceInfo, languageOptions } from './settingsPolicy.js';
import { SettingsPageHeader, InfoList, FormRow, Callout } from './SettingsKit.jsx';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';

// Updates go to the connected WhatsApp number; a person may choose their own instead.
function SupportPhone() {
  const [target, setTarget] = useState(null); // { phone, own }; null: not loaded
  const [changing, setChanging] = useState(false);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    api.getSupportPhone().then((d) => { if (alive) setTarget(d); })
      .catch(() => { if (alive) setError('Could not load your number. Refresh the page to try again.'); });
    return () => { alive = false; };
  }, []);
  const save = async (value) => {
    setBusy(true);
    setError('');
    try {
      setTarget(await api.saveSupportPhone(value));
      setChanging(false);
      toast.success('WhatsApp number saved');
    } catch (err) {
      setError(err.message || 'Could not save the number. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-5 border-t border-border pt-5">
      {target && !changing && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div>
            <p>{target.phone ? <>Messages go to <strong className="whitespace-nowrap">+{target.phone}</strong></> : 'No WhatsApp number is connected, so updates come by email only.'}</p>
            {target.phone && !target.own && <p className="mt-0.5 text-[13px] text-muted-foreground">The number on your workspace. You do not need to set anything.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {target.own && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => save('')}>Use the default</Button>}
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setPhone(target.own ? `+${target.own}` : ''); setChanging(true); }}>{target.phone ? 'Use another number' : 'Add a number'}</Button>
          </div>
        </div>
      )}
      {changing && (
        <form onSubmit={(event) => { event.preventDefault(); save(phone); }}>
          <FormRow label="Your WhatsApp number" htmlFor="support-phone" hint="Only for tickets you raise.">
            <div className="flex flex-wrap gap-2">
              <Input id="support-phone" type="tel" autoComplete="tel" autoFocus maxLength={20} placeholder="98765 43210" className="w-full sm:w-64" value={phone} disabled={busy} onChange={(e) => setPhone(e.target.value)} />
              <Button type="submit" disabled={busy || !phone.trim()}>{busy && <Spinner />} Save number</Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => { setChanging(false); setError(''); }}>Cancel</Button>
            </div>
          </FormRow>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-[13px] text-red-700">{error}</p>}
    </div>
  );
}

// Profile & workspace: who is signed in and the workspace facts, read-only.
// A customer changes the language and support updates on WhatsApp
// (PATCH /api/tenant/settings, owner/admin); the rest is set by the Getnera team.
export const ProfileSection = ({ tenantInfo, me, onSaved }) => {
  const tenant = tenantInfo?.tenant || {};
  const editable = canEditWorkspace(tenantInfo?.permissions);
  const [language, setLanguage] = useState(tenant.language || 'en');
  const [saving, setSaving] = useState(false);
  const [supportWhatsapp, setSupportWhatsapp] = useState(tenant.support_whatsapp !== false);
  const [switching, setSwitching] = useState(false);
  const dirty = language !== (tenant.language || 'en');

  const save = async (event) => {
    event.preventDefault();
    if (!dirty) return;
    setSaving(true);
    try {
      await api.updateTenantSettings({ language });
      toast.success('Language saved');
      onSaved?.();
    } catch (error) {
      toast.error(error.message || 'Could not save the language. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const switchSupport = async (on) => {
    setSupportWhatsapp(on);
    setSwitching(true);
    try {
      await api.updateTenantSettings({ support_whatsapp: on });
      toast.success(on ? 'Support updates on WhatsApp are on' : 'Support updates on WhatsApp are off');
    } catch (error) {
      setSupportWhatsapp(!on);
      toast.error(error.message || 'Could not save this setting. Please try again.');
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div>
      <SettingsPageHeader section="profile" />
      <div className="flex flex-col gap-5">
        <Card className="rounded-2xl shadow-xs gap-3">
          <CardHeader className="block"><CardTitle>Your account</CardTitle></CardHeader>
          <CardContent>
            <InfoList rows={[['Name', me?.name], ['Email', me?.email], ['Role', roleLabel(me?.role)]].map(([label, value]) => ({ key: label, label, value: value || 'Not set' }))} />
          </CardContent>
        </Card>
        <Card className="rounded-2xl shadow-xs gap-3">
          <CardHeader className="block">
            <CardTitle>Workspace</CardTitle>
            <CardDescription className="mt-1">Set up by the Getnera team. Contact support if anything here needs to change.</CardDescription>
          </CardHeader>
          <CardContent>
            <InfoList rows={workspaceInfo(tenantInfo).map((row) => ({ ...row, locked: true, mono: row.key === 'id' }))} />
          </CardContent>
        </Card>

        <Card className="rounded-2xl shadow-xs gap-3">
          <CardHeader className="block">
            <CardTitle>Language</CardTitle>
            <CardDescription className="mt-1">Used for automatic WhatsApp follow-up messages.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={save} className="flex flex-col gap-4">
              {!editable && <Callout><FiInfo className="mr-1 inline" /> Only the workspace Owner or an Admin can change the language.</Callout>}
              <FormRow label="Language" htmlFor="language">
                <Select value={language} onValueChange={setLanguage} disabled={!editable}>
                  <SelectTrigger id="language" className="sm:max-w-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {languageOptions(tenant.language).map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </FormRow>
              {editable && (
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" disabled={!dirty || saving} onClick={() => setLanguage(tenant.language || 'en')}>Cancel</Button>
                  <Button type="submit" disabled={!dirty || saving}>{saving && <Spinner />} Save changes</Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>

        <Card className="rounded-2xl shadow-xs gap-3">
          <CardHeader className="block">
            <CardTitle>Support updates</CardTitle>
            <CardDescription className="mt-1">We always email you about your support tickets.</CardDescription>
          </CardHeader>
          <CardContent>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={supportWhatsapp} disabled={!editable || switching} onChange={(e) => switchSupport(e.target.checked)} />
              <span>
                <span className="font-semibold">Support updates on WhatsApp</span>
                <span className="mt-0.5 block text-[13px] text-muted-foreground">A WhatsApp message when a ticket is raised and when it is resolved.{!editable && ' Only the workspace Owner or an Admin can change this.'}</span>
              </span>
            </label>
            {supportWhatsapp && <SupportPhone />}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
