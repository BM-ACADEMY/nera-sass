import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiLock } from 'react-icons/fi';
import getneraLogo from '@/assets/getnera-logo.png';
import { unlock, useLockState } from '../../api/appLock';
import { signOut } from '../../api/signOut';
import { getLogo, getLogoLook, subscribeTheme } from '../../theme/runtime';
import SidebarLogo from '../../theme/SidebarLogo';
import PasswordInput from '../security/PasswordInput';
import UserAvatar from '../UserAvatar';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';

const LockScreen = () => {
  const navigate = useNavigate();
  const state = useLockState();
  const logo = useSyncExternalStore(subscribeTheme, getLogo);
  const look = useSyncExternalStore(subscribeTheme, getLogoLook);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef(null);
  // The colours of the panel's own pages (layout/panel.css).
  useLayoutEffect(() => {
    document.documentElement.dataset.panel = 'teal';
    return () => { delete document.documentElement.dataset.panel; };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      await unlock(password); // this screen goes away
    } catch (err) {
      setPassword('');
      setBusy(false);
      setError(err.response?.data?.error || 'Could not unlock. Please try again.');
      form.current?.querySelector('input')?.focus();
    }
  };
  const logOut = () => { signOut(); navigate('/login', { replace: true }); };

  return (
    <main className="flex min-h-svh flex-col bg-background">
      <header className="flex items-center gap-2.5 bg-sidebar px-5 py-3 text-sidebar-accent-foreground">
        <SidebarLogo src={logo} fallback={getneraLogo} look={{ ...look, size: 'small' }} className="rounded-lg" />
        <span className="text-[15px] font-bold tracking-tight">Getnera Admin</span>
      </header>
      <div className="flex flex-1 items-center justify-center p-4">
        <form ref={form} onSubmit={submit} className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
          <div className="relative">
            <UserAvatar name={state?.name} role={state?.staff_role} size={88} />
            <span className="absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground"><FiLock className="size-3.5" aria-hidden="true" /></span>
          </div>
          <div>
            <h1 className="text-xl font-bold break-words text-slate-900">{state?.name || 'Locked'}</h1>
            <p className="mt-2 text-sm text-muted-foreground">App lock is on. Enter your password to use Getnera Admin.</p>
          </div>
          <div className="flex w-full flex-col gap-2 text-left">
            <Label htmlFor="app-lock-password" className="text-[12.5px] font-semibold">App lock password</Label>
            <PasswordInput id="app-lock-password" autoFocus autoComplete="off" value={password} disabled={busy} aria-invalid={Boolean(error)} aria-describedby={error ? 'app-lock-error' : undefined}
              onChange={(event) => { setPassword(event.target.value); setError(''); }} />
            {error && <p id="app-lock-error" role="alert" className="text-xs text-destructive">{error}</p>}
          </div>
          <Button type="submit" className="h-10 w-full" disabled={busy || !password}>{busy && <Spinner />} {busy ? 'Unlocking…' : 'Unlock'}</Button>
          <p className="text-[13px] text-muted-foreground">
            Forgot password? Log out and sign in again.{' '}
            <button type="button" onClick={logOut} className="cursor-pointer rounded font-semibold text-primary underline underline-offset-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">Log out</button>
          </p>
        </form>
      </div>
    </main>
  );
};

export default LockScreen;
