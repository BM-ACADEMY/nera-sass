import React, { useState } from 'react';
import { FiLock } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import PasswordInput from '@/components/security/PasswordInput';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';

// The page's password lock. `onUnlocked({ token, expires_in })`; Cancel, Esc
// and the close button go back to the previous page.
const UnlockDialog = ({ reason, onUnlocked, onCancel }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!password) { setError('Enter your password.'); return; }
    setBusy(true);
    setError('');
    try {
      const { data } = await axiosClient.post('/admin/appearance/unlock', { password });
      await onUnlocked(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not check your password. Try again.');
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md" onInteractOutside={(event) => event.preventDefault()}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <span className="mb-1 flex size-11 items-center justify-center rounded-xl bg-muted text-foreground"><FiLock size={20} /></span>
            <DialogTitle>Enter your password</DialogTitle>
            <DialogDescription>{reason || 'Customization changes how the panels look for everyone. Confirm it is you with your login password.'}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="appearance-password" className="text-[12.5px] font-semibold">Your login password</Label>
            <PasswordInput
              id="appearance-password"
              autoFocus
              autoComplete="current-password"
              value={password}
              onChange={(event) => { setPassword(event.target.value); setError(''); }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'appearance-password-error' : undefined}
            />
            {error && <p id="appearance-password-error" role="alert" className="text-xs text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy && <Spinner />} Unlock</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default UnlockDialog;
