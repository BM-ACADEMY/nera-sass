import React, { useState } from 'react';
import { toast } from 'sonner';
import { FiCheck, FiCheckCircle, FiCode, FiEyeOff, FiGrid, FiLayers, FiLock } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import PasswordInput from '../security/PasswordInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';

// Workspace type: Full (the whole app) or API only (Messaging API customers:
// Dashboard, WhatsApp Number, Templates, Team and Developer only). Founder
// only on the server (platform.messaging_api.manage); every change asks for
// the staff member's own password.
export const TYPES = {
  full: {
    label: 'Full',
    title: 'Full app',
    icon: FiGrid,
    description: 'WhatsApp automation: leads, chat, campaigns, AI Brain, plugins and reports.',
  },
  api_only: {
    label: 'API only',
    title: 'API only',
    icon: FiCode,
    description: 'OTP and notification API customers: Dashboard, WhatsApp Number, Templates, Team and Developer pages only.',
  },
};

// What the customer sees in the sidebar for each type (shown in the dialog).
const SHOWN = ['Dashboard', 'WhatsApp Number', 'Templates', 'Team', 'Developer (when the Messaging API is on)'];
const HIDDEN = ['Leads', 'Sales tasks', 'WhatsApp chat', 'Campaigns', 'AI Brain', 'Plugins', 'Reports'];

const PageList = ({ icon: Icon, tone, title, items }) => (
  <div className="rounded-lg bg-muted/40 p-3">
    <div className={`mb-2 flex items-center gap-1.5 text-xs font-semibold ${tone}`}><Icon /> {title}</div>
    <ul className="flex flex-col gap-1 text-[13px]">
      {items.map((item) => <li key={item}>{item}</li>)}
    </ul>
  </div>
);

const WorkspaceTypeCard = ({ tenantId, type, onChanged }) => {
  const current = type === 'api_only' ? 'api_only' : 'full';
  const [next, setNext] = useState(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // 'review' (what changes) → 'password' → 'done' (success message)
  const [step, setStep] = useState('review');

  const open = (key) => { setNext(key); setStep('review'); setPassword(''); setError(''); };
  const close = () => {
    if (busy) return;
    if (step === 'done') onChanged?.();
    setNext(null);
    setPassword('');
    setError('');
    setStep('review');
  };

  const save = async () => {
    if (!password) return setError('Enter your password to continue.');
    setBusy(true);
    setError('');
    try {
      await axiosClient.put(`/admin/tenants/${tenantId}/workspace-type`, { workspace_type: next, password });
      toast.success(`Workspace type set to ${TYPES[next].label}`);
      setPassword('');
      setStep('done');
    } catch (err) {
      setError(err.response?.data?.error || 'Could not change the workspace type');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="gap-4">
      <CardHeader className="px-4 sm:px-6">
        <CardTitle className="flex items-center gap-2 text-[15px]">
          <FiLayers className="text-primary" /> Workspace type
          <Badge variant={current === 'api_only' ? 'info' : 'outline'}>{TYPES[current].label}</Badge>
        </CardTitle>
        <CardDescription className="mt-1 text-xs">What the customer sees in the app. Changing it asks for your password.</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-3 px-4 sm:grid-cols-2 sm:px-6">
        {Object.entries(TYPES).map(([key, t]) => {
          const Icon = t.icon;
          const active = key === current;
          return (
            <button
              key={key}
              type="button"
              disabled={active}
              onClick={() => open(key)}
              className={`flex items-start gap-3 rounded-xl p-4 text-left ring-1 transition ${active
                ? 'cursor-default bg-primary/5 ring-2 ring-primary'
                : 'cursor-pointer ring-border hover:bg-muted/50 hover:ring-primary/50'}`}
            >
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                <Icon />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  {t.title}
                  {active && <span className="inline-flex items-center gap-1 text-xs font-medium text-primary"><FiCheck /> Current</span>}
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{t.description}</span>
                {!active && <span className="mt-2 block text-xs font-semibold text-primary">Switch to {t.label} →</span>}
              </span>
            </button>
          );
        })}
      </CardContent>

      <Dialog open={Boolean(next)} onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent className="sm:max-w-lg">
          {step === 'review' && next && (
            <>
              <DialogHeader>
                <DialogTitle>Switch to {TYPES[next].title}?</DialogTitle>
                <DialogDescription className="leading-relaxed">
                  This is what the customer will see in the app after the switch. No data is deleted.
                </DialogDescription>
              </DialogHeader>
              {next === 'api_only' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <PageList icon={FiCheck} tone="text-green-700" title="Customer will see" items={SHOWN} />
                  <PageList icon={FiEyeOff} tone="text-red-600" title="Hidden and blocked" items={HIDDEN} />
                </div>
              ) : (
                <PageList icon={FiCheck} tone="text-green-700" title="Every page comes back" items={[...HIDDEN, ...SHOWN.slice(0, 4), 'Developer (when the Messaging API is on)']} />
              )}
              <p className="text-xs text-muted-foreground">The customer sees the change after they refresh the page.</p>
              <DialogFooter>
                <Button variant="outline" onClick={close}>Cancel</Button>
                <Button onClick={() => setStep('password')}>Confirm</Button>
              </DialogFooter>
            </>
          )}

          {step === 'password' && next && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2"><FiLock className="text-primary" /> Enter your password</DialogTitle>
                <DialogDescription className="leading-relaxed">
                  To switch this workspace to {TYPES[next].title}, confirm it is you.
                </DialogDescription>
              </DialogHeader>
              <form id="workspace-type-form" onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-1.5">
                <label htmlFor="workspace-type-password" className="text-[12.5px] font-semibold">Your password</label>
                <PasswordInput
                  id="workspace-type-password"
                  autoFocus
                  autoComplete="current-password"
                  placeholder="Your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                />
                {error && <p className="text-xs text-red-600">{error}</p>}
              </form>
              <DialogFooter>
                <Button variant="outline" onClick={() => { setStep('review'); setError(''); }} disabled={busy}>Back</Button>
                <Button type="submit" form="workspace-type-form" disabled={busy || !password}>
                  {busy ? 'Saving…' : `Switch to ${TYPES[next].label}`}
                </Button>
              </DialogFooter>
            </>
          )}

          {step === 'done' && next && (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <FiCheckCircle className="size-12 text-green-600" />
              <DialogTitle>Workspace switched to {TYPES[next].title}</DialogTitle>
              <DialogDescription className="leading-relaxed">
                {next === 'api_only'
                  ? 'The customer now sees only Dashboard, WhatsApp Number, Templates, Team and Developer. Ask them to refresh the page.'
                  : 'The customer now sees every page of the app again. Ask them to refresh the page.'}
              </DialogDescription>
              <Button className="mt-2" onClick={close}>Done</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default WorkspaceTypeCard;
