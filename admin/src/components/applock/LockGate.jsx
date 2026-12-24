import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { loadLock, lockExpected, useLocked, useLockTimer } from '../../api/appLock';
import { disconnectRealtime } from '../../api/realtime';
import { Spinner } from '@/components/ui/spinner';
import LockScreen from './LockScreen';

/**
 * Around the signed-in pages. Locked: the pages are not in the document at all,
 * only the lock screen is, and the address stays, so unlocking opens the same
 * page. If the lock's state cannot be loaded the app opens normally; the server
 * still refuses every request of a locked session.
 */
const LockGate = ({ children }) => {
  const locked = useLocked();
  // Only a login that has the lock on waits for the answer.
  const [ready, setReady] = useState(() => !lockExpected());
  useLockTimer();
  useEffect(() => {
    let active = true;
    loadLock({ tell: false }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!locked) return;
    disconnectRealtime();
    toast.dismiss(); // messages may name customers
    loadLock().catch(() => {}); // the server decides: it may still be open through another tab
  }, [locked]);

  if (locked) return <LockScreen />;
  if (!ready) return <div className="grid h-svh place-items-center" role="status" aria-label="Loading"><Spinner className="size-7 text-muted-foreground" /></div>;
  return children;
};

export default LockGate;
