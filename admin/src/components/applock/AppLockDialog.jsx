import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { changeLockPassword, disableLock, enableLock, loadLock, setLockTimeout, useLockState } from '../../api/appLock';
import { Switch } from '../customization/controls';
import { FormField } from '../FormField';
import PasswordInput from '../security/PasswordInput';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';

const TIMEOUTS = [[1, 'After 1 minute'], [15, 'After 15 minutes'], [60, 'After 1 hour'], [480, 'After 8 hours']];
const VIEWS = {
  set: { title: 'Set password', text: 'You need this password to open Getnera Admin again on this device. It is not your login password.', ok: 'OK', done: 'App lock is on', run: (v) => enableLock(v.next) },
  change: { title: 'Change password', text: 'Enter the app lock password you use now, then the new one.', ok: 'Change password', done: 'App lock password changed', run: (v) => changeLockPassword(v.current, v.next) },
  off: { title: 'Turn off app lock?', text: 'Enter your app lock password to turn it off.', ok: 'Turn off', done: 'App lock is off', run: (v) => disableLock(v.current) },
};
const EMPTY = { current: '', next: '', again: '' };
const errorOf = (err) => err.response?.data?.error || 'That did not work. Please try again.';

// Set, change or turn off: the step that asks for passwords.
const PasswordStep = ({ view, onDone, onBack }) => {
  const { title, text, ok, done, run } = VIEWS[view];
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const length = Array.from(values.next).length;
  const needsNew = view !== 'off';
  const mismatch = needsNew && values.again !== '' && values.again !== values.next;
  const valid = (view === 'set' || values.current) && (!needsNew || (length >= 6 && length <= 128 && values.again === values.next));

  const submit = async (event) => {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await run(values);
      toast.success(done);
      onDone();
    } catch (err) {
      setError(errorOf(err));
      setBusy(false);
    }
  };
  const field = (key, label, extra = {}) => (
    <FormField label={label} htmlFor={`lock-${key}`} hint={extra.hint} error={extra.error}>
      <PasswordInput id={`lock-${key}`} autoFocus={extra.first} autoComplete="new-password" value={values[key]} disabled={busy} aria-invalid={Boolean(extra.error)}
        onChange={(event) => { setValues((v) => ({ ...v, [key]: event.target.value })); setError(''); }} />
    </FormField>
  );
  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{text}</DialogDescription></DialogHeader>
      {view !== 'set' && field('current', 'Current app lock password', { first: true })}
      {needsNew && field('next', view === 'set' ? 'Enter password' : 'New password', { first: view === 'set', hint: '6 to 128 characters.' })}
      {needsNew && field('again', 'Re-enter password', { error: mismatch ? 'The two passwords do not match.' : '' })}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>Cancel</Button>
        <Button type="submit" variant={view === 'off' ? 'destructive' : 'default'} disabled={!valid || busy}>{busy && <Spinner />} {ok}</Button>
      </DialogFooter>
    </form>
  );
};

// App lock settings, opened from the profile menu.
const AppLockDialog = ({ onClose }) => {
  const state = useLockState();
  const [view, setView] = useState('settings');
  const [failed, setFailed] = useState('');
  const [saving, setSaving] = useState(false);

  const load = () => { setFailed(''); loadLock().catch((err) => setFailed(errorOf(err))); };
  useEffect(load, []);

  const choose = async (minutes) => {
    setSaving(true);
    try { await setLockTimeout(minutes); } catch (err) { toast.error(errorOf(err)); } finally { setSaving(false); }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {view !== 'settings' ? <PasswordStep key={view} view={view} onBack={() => setView('settings')} onDone={() => setView('settings')} /> : (
          <div className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>App lock</DialogTitle>
              <DialogDescription>Asks for a separate password when you leave Getnera Admin unused. It belongs to this login on this device and goes away when you log out.</DialogDescription>
            </DialogHeader>
            {failed ? (
              <div role="alert" className="flex items-center justify-between gap-3 text-sm text-destructive">{failed}<Button size="sm" variant="outline" onClick={load}>Try again</Button></div>
            ) : !state ? (
              <div className="grid place-items-center py-6" role="status" aria-label="Loading"><Spinner className="size-6" /></div>
            ) : !state.available ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">This login is from before app lock existed. Log out and sign in again to turn it on.</p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                  <span className="text-sm font-semibold">App lock</span>
                  <Switch label="App lock" checked={state.enabled} onChange={() => setView(state.enabled ? 'off' : 'set')} />
                </div>
                {state.enabled && (
                  <>
                    <fieldset disabled={saving} className="flex flex-col gap-1">
                      <legend className="mb-2 text-sm font-semibold">Lock when I do not use it</legend>
                      {TIMEOUTS.map(([minutes, label]) => (
                        <label key={minutes} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50">
                          <input type="radio" name="lock-timeout" className="size-4 accent-primary outline-none" checked={state.timeout_minutes === minutes} onChange={() => choose(minutes)} />
                          {label}
                        </label>
                      ))}
                    </fieldset>
                    <Button variant="outline" className="w-fit" onClick={() => setView('change')}>Change password</Button>
                  </>
                )}
                <p className="text-[13px] text-muted-foreground">When it locks, all open tabs close their pages. Text you typed but did not save is lost.</p>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default AppLockDialog;
