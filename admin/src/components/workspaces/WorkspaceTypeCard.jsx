import React, { useState } from 'react';
import { toast } from 'sonner';
import { FiCheck, FiCheckCircle, FiCode, FiEyeOff, FiGrid, FiLayers, FiLock, FiPlus } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import PasswordInput from '../security/PasswordInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';

// Workspace type: Full (the whole app) or API only (Messaging API customers).
// Founder only on the server (platform.messaging_api.manage); every change
// asks for the staff member's own password. The Messaging API card on the
// workspace page only shows for API only workspaces.

// Sidebar pages each type keeps (the customer app).
const COMMON = ['Dashboard', 'WhatsApp Number', 'Templates', 'Team'];
const FULL_ONLY = ['Leads', 'Sales tasks', 'WhatsApp chat', 'Campaigns', 'AI Brain', 'Plugins', 'Reports'];
const API_ONLY = ['Developer: API keys, delivery log, usage, API docs'];

export const TYPES = {
  full: {
    label: 'Full',
    title: 'Full app',
    icon: FiGrid,
    tagline: 'WhatsApp automation customers',
    pages: [...COMMON, ...FULL_ONLY],
  },
  api_only: {
    label: 'API only',
    title: 'API only',
    icon: FiCode,
    tagline: 'OTP and notification API customers',
    pages: [...COMMON, 'Developer'],
  },
};

const PageList = ({ icon: Icon, tone, title, items }) => (
  <div className="rounded-lg bg-muted/40 p-3">
    <div className={`mb-2 flex items-center gap-1.5 text-xs font-semibold ${tone}`}><Icon /> {title}</div>
    <ul className="flex flex-col gap-1 text-[13px]">
      {items.map((item) => <li key={item}>{item}</li>)}
    </ul>
  </div>
);

// What a switch to `next` changes, for the review step.
const changesFor = (next) => (next === 'api_only'
  ? [
    { icon: FiPlus, tone: 'text-blue-700', title: 'Added', items: [...API_ONLY, 'Messaging API settings for staff'] },
    { icon: FiCheck, tone: 'text-green-700', title: 'Stays the same', items: COMMON },
    { icon: FiEyeOff, tone: 'text-red-600', title: 'Hidden and blocked', items: FULL_ONLY },
  ]
  : [
    { icon: FiPlus, tone: 'text-blue-700', title: 'Comes back', items: FULL_ONLY },
    { icon: FiCheck, tone: 'text-green-700', title: 'Stays the same', items: COMMON },
    { icon: FiEyeOff, tone: 'text-red-600', title: 'Removed', items: ['Developer pages', 'Messaging API settings for staff'] },
  ]);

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
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-[15px]">
            <FiLayers className="text-primary" /> Workspace type
          </CardTitle>
          <CardDescription className="mt-1 text-xs">Decides which pages the customer sees in the app. Changing it asks for your password.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-3 px-4 md:grid-cols-2 sm:px-6">
        {Object.entries(TYPES).map(([key, t]) => {
          const Icon = t.icon;
          const active = key === current;
          return (
            <div
              key={key}
              className={`flex flex-col gap-3 rounded-xl p-4 ring-1 ${active ? 'bg-primary/[0.04] ring-2 ring-primary' : 'ring-border'}`}
            >
              <div className="flex items-center gap-3">
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg text-lg ${active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                  <Icon />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{t.title}</div>
                  <div className="text-xs text-muted-foreground">{t.tagline}</div>
                </div>
                {active ? (
                  <Badge variant="info" className="shrink-0"><FiCheck /> Current</Badge>
                ) : (
                  <Button size="sm" variant="outline" className="shrink-0" onClick={() => open(key)}>Switch to {t.label}</Button>
                )}
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Customer sees</div>
                <div className="flex flex-wrap gap-1.5">
                  {t.pages.map((p) => (
                    <span key={p} className={`rounded-md px-2 py-0.5 text-xs ${active ? 'bg-background text-foreground ring-1 ring-border' : 'bg-muted/60 text-muted-foreground'}`}>{p}</span>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>

      <Dialog open={Boolean(next)} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent className={step === 'review' ? 'sm:max-w-2xl' : 'sm:max-w-sm'}>
          {step === 'review' && next && (
            <>
              <DialogHeader>
                <DialogTitle>Switch to {TYPES[next].title}?</DialogTitle>
                <DialogDescription className="leading-relaxed">
                  This is what changes in the customer&apos;s app. No data is deleted, and you can switch back any time.
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {changesFor(next).map((g) => <PageList key={g.title} {...g} />)}
              </div>
              <p className="text-xs text-muted-foreground">
                {next === 'full'
                  ? 'If the Messaging API is on, switch it off first: its settings card is only shown for API only workspaces.'
                  : 'After the switch, set the plan and switch on the Messaging API in the card below.'}
                {' '}The customer sees the change after they refresh the page.
              </p>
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
                  ? 'The customer now sees Dashboard, WhatsApp Number, Templates, Team and Developer. Next: set the plan and switch on the Messaging API below. Ask the customer to refresh the page.'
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
