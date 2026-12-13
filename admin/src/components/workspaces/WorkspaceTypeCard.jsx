import React, { useState } from 'react';
import { toast } from 'sonner';
import { FiCheck, FiCode, FiGrid, FiLayers } from 'react-icons/fi';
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

const WorkspaceTypeCard = ({ tenantId, type, onChanged }) => {
  const current = type === 'api_only' ? 'api_only' : 'full';
  const [next, setNext] = useState(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (busy) return;
    setNext(null);
    setPassword('');
    setError('');
  };

  const save = async () => {
    if (!password) return setError('Enter your password to continue.');
    setBusy(true);
    setError('');
    try {
      await axiosClient.put(`/admin/tenants/${tenantId}/workspace-type`, { workspace_type: next, password });
      toast.success(`Workspace type set to ${TYPES[next].label}`);
      setNext(null);
      setPassword('');
      onChanged?.();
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
              onClick={() => setNext(key)}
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
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Make this workspace {next ? TYPES[next].label : ''}?</DialogTitle>
            <DialogDescription className="leading-relaxed">
              {next === 'api_only'
                ? 'Leads, chat, campaigns, AI Brain, plugins and reports are hidden and refused. Their data is kept. The customer sees the change after a refresh.'
                : 'Every page of the app comes back for this workspace. The customer sees the change after a refresh.'}
            </DialogDescription>
          </DialogHeader>
          <form id="workspace-type-form" onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-1.5">
            <label htmlFor="workspace-type-password" className="text-[12.5px] font-semibold">Enter your password to confirm</label>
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
            <Button variant="outline" onClick={close} disabled={busy}>Cancel</Button>
            <Button type="submit" form="workspace-type-form" disabled={busy || !password}>
              {next ? `Set to ${TYPES[next].label}` : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default WorkspaceTypeCard;
