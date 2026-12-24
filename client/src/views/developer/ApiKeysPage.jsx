import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FiKey, FiMoreVertical, FiPlus, FiShield, FiTrash2 } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { Callout, FormRow } from '../settings/SettingsKit.jsx';
import {
  when, NAME_MAX, MIN_RATE_LIMIT, MAX_RATE_LIMIT, DEFAULT_RATE_LIMIT, MAX_ACTIVE_KEYS, activeKeys, atKeyLimit, validKeyForm, revokeConfirmed,
} from './developerPolicy.js';
import { Empty, LoadError, Page, PageHeader, Panel, TableSkeleton } from '../../components/layout/PageKit.jsx';
import { CopyButton } from './DeveloperKit.jsx';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

// Developer > API Keys: GET/POST/DELETE /api/api-keys. The full key is in the
// create answer only; it is kept in this page's memory until Done, never stored.
export default function ApiKeysPage() {
  const [keys, setKeys] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [revoking, setRevoking] = useState(null);
  const load = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let active = true;
    api.getApiKeys()
      .then((data) => { if (active) { setKeys(data.keys || []); setError(''); } })
      .catch((err) => { if (active) setError(err.message || 'Please check your connection and try again.'); });
    return () => { active = false; };
  }, [reloadKey]);

  if (error && !keys) return <LoadError title="API keys could not be loaded" error={error} onRetry={load} />;

  const full = atKeyLimit(keys);

  return (
    <Page>
      <PageHeader title="API Keys" text="Keys let your own systems send OTPs and notifications through the Getnera Messaging API.">
        <Button disabled={!keys || full} onClick={() => setCreateOpen(true)}><FiPlus /> Create key</Button>
      </PageHeader>

      <Panel title="Your keys" className="overflow-hidden"
        text={keys ? `${activeKeys(keys).length} of ${MAX_ACTIVE_KEYS} active${full ? '. Revoke one to create another.' : ''}` : 'Loading your keys'}>
        <div className="mx-5 mt-4 mb-5 flex items-start gap-2.5 rounded-lg bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900 sm:mx-6">
          <FiShield className="mt-0.5 shrink-0" /> Use keys only on your own server. Never put one in app or website code, where anyone can read it.
        </div>
        <div className="border-t border-border">
        {!keys ? <TableSkeleton rows={3} /> : keys.length === 0 ? (
          <Empty icon={FiKey} title="No API keys yet" text="Create one for each system that will send messages.">
            <Button onClick={() => setCreateOpen(true)}><FiPlus /> Create key</Button>
          </Empty>
        ) : (
          <>
          <ul className="divide-y divide-border @min-[52rem]:hidden">
            {keys.map((key) => (
              <li key={key.id} className={cn('flex items-start gap-3 px-5 py-4', key.revoked_at && 'text-muted-foreground')}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="min-w-0 text-sm font-semibold break-words">{key.name}</span><KeyType apiKey={key} /><KeyStatus apiKey={key} /></div>
                  <code className="mt-1.5 block text-xs break-all text-slate-600">{key.key_prefix}…</code>
                  <p className="mt-1.5! text-xs text-muted-foreground">{key.rate_limit_per_minute} requests a minute. {key.last_used_at ? `Last used ${when(key.last_used_at)}` : 'Never used'}</p>
                </div>
                <KeyMenu apiKey={key} onRevoke={setRevoking} />
              </li>
            ))}
          </ul>
          <div className="hidden @min-[52rem]:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="sm:pl-6">Name</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Rate limit</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.map((key) => (
                <TableRow key={key.id} className={cn(key.revoked_at && 'text-muted-foreground')}>
                  <TableCell className="font-medium sm:pl-6">{key.name}</TableCell>
                  <TableCell><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{key.key_prefix}…</code></TableCell>
                  <TableCell><KeyType apiKey={key} /></TableCell>
                  <TableCell className="tabular-nums">{key.rate_limit_per_minute} / min</TableCell>
                  <TableCell className="whitespace-nowrap">{key.last_used_at ? when(key.last_used_at) : 'Never'}</TableCell>
                  <TableCell className="whitespace-nowrap">{when(key.created_at)}</TableCell>
                  <TableCell><KeyStatus apiKey={key} /></TableCell>
                  <TableCell><KeyMenu apiKey={key} onRevoke={setRevoking} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
          </>
        )}
        </div>
      </Panel>

      <CreateKeyDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={load} />
      <RevokeDialog apiKey={revoking} onClose={() => setRevoking(null)} onRevoked={load} />
    </Page>
  );
}

const KeyType = ({ apiKey }) => (apiKey.type === 'test' ? <Badge variant="muted">Test</Badge> : <Badge variant="info">Live</Badge>);

const KeyStatus = ({ apiKey }) => (apiKey.revoked_at
  ? <Badge variant="muted" title={`Revoked ${when(apiKey.revoked_at)}`}>Revoked</Badge>
  : <Badge variant="success">Active</Badge>);

const KeyMenu = ({ apiKey, onRevoke }) => !apiKey.revoked_at && (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button size="icon" variant="ghost" aria-label={`Actions for ${apiKey.name}`}><FiMoreVertical /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem variant="destructive" onSelect={() => onRevoke(apiKey)}><FiTrash2 /> Revoke</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

function CreateKeyDialog({ open, onOpenChange, onCreated }) {
  const [name, setName] = useState('');
  const [rate, setRate] = useState(String(DEFAULT_RATE_LIMIT));
  const [type, setType] = useState('live');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(null);
  const [saved, setSaved] = useState(false);

  const reset = () => { setName(''); setRate(String(DEFAULT_RATE_LIMIT)); setType('live'); setCreated(null); setSaved(false); };
  // While the new key is shown, the dialog closes only through Done.
  const change = (next) => {
    if (!next && created) return;
    if (!next) reset();
    onOpenChange(next);
  };
  const done = () => { reset(); onOpenChange(false); };

  const submit = async (event) => {
    event.preventDefault();
    const check = validKeyForm(name, rate);
    if (!check.ok) return toast.error(check.reason);
    setSaving(true);
    try {
      const result = await api.createApiKey({ name: check.name, rate_limit_per_minute: check.rate, type });
      setCreated(result);
      onCreated?.();
    } catch (err) {
      toast.error(err.message || 'Could not create the key. Please try again.');
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent showCloseButton={!created} onEscapeKeyDown={(e) => created && e.preventDefault()} onPointerDownOutside={(e) => created && e.preventDefault()}>
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>Copy your new key</DialogTitle>
              <DialogDescription>{created.message || 'Copy this key now. It will not be shown again.'}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <code className="block rounded-md border bg-muted px-3 py-2.5 font-mono text-xs break-all select-all">{created.key}</code>
              <div><CopyButton text={created.key} label="Copy key" /></div>
            </div>
            <Callout tone="warn">Store it in your server's settings (for example an environment variable). Getnera keeps only a fingerprint and cannot show it again.</Callout>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
              I have saved this key
            </label>
            <DialogFooter><Button disabled={!saved} onClick={done}>Done</Button></DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Create API key</DialogTitle>
              <DialogDescription>Make one key for each system, so you can revoke one without stopping the others.</DialogDescription>
            </DialogHeader>
            <FormRow label="Name" htmlFor="key-name" hint={`For example "Shop backend". Up to ${NAME_MAX} characters.`}>
              <Input id="key-name" value={name} maxLength={NAME_MAX} autoFocus onChange={(e) => setName(e.target.value)} />
            </FormRow>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">Type</legend>
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" name="key-type" value="live" className="mt-0.5 size-4" checked={type === 'live'} onChange={() => setType('live')} />
                <span><strong>Live</strong>: sends real WhatsApp messages and counts toward your plan.</span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" name="key-type" value="test" className="mt-0.5 size-4" checked={type === 'test'} onChange={() => setType('test')} />
                <span><strong>Test</strong>: runs every check but sends nothing and is not counted. OTP answers include the code.</span>
              </label>
            </fieldset>
            <FormRow label="Rate limit (requests a minute)" htmlFor="key-rate" hint={`${MIN_RATE_LIMIT} to ${MAX_RATE_LIMIT}. Default ${DEFAULT_RATE_LIMIT}.`}>
              <Input id="key-rate" value={rate} inputMode="numeric" className="w-32" onChange={(e) => setRate(e.target.value)} />
            </FormRow>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => change(false)}>Cancel</Button>
              <Button type="submit" disabled={saving || !name.trim()}>{saving && <Spinner />} Create key</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RevokeDialog({ apiKey, onClose, onRevoked }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { setTyped(''); onClose(); };

  const revoke = async (event) => {
    event.preventDefault();
    if (!revokeConfirmed(apiKey, typed)) return;
    setBusy(true);
    try {
      await api.revokeApiKey(apiKey.id);
      toast.success(`Key "${apiKey.name}" revoked. It stopped working at once.`);
      onRevoked?.();
      close();
    } catch (err) {
      toast.error(err.message || 'Could not revoke the key. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(apiKey)} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent>
        <form onSubmit={revoke} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Revoke "{apiKey?.name}"?</DialogTitle>
            <DialogDescription>Every request with this key is refused from now on. This cannot be undone.</DialogDescription>
          </DialogHeader>
          <FormRow label={<>Type <b>{apiKey?.name}</b> to confirm</>} htmlFor="revoke-name">
            <Input id="revoke-name" value={typed} autoComplete="off" autoFocus onChange={(e) => setTyped(e.target.value)} />
          </FormRow>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>Cancel</Button>
            <Button type="submit" variant="destructive" disabled={busy || !revokeConfirmed(apiKey, typed)}>{busy && <Spinner />} Revoke key</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
