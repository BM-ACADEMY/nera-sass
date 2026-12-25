import { useCallback, useEffect, useRef, useState } from 'react';
import { FiAlertTriangle, FiCheck, FiMail } from 'react-icons/fi';
import { api } from '../../services/api.js';
import {
  BILLING_CHANGED, byUrgency, dateLabel, daysLeftLabel, headline, markSeen, newEndDate, parseSeen, ringFraction, ringMax, seenKey, shouldShow, toneOf,
} from '../../utils/renewals.js';
import { formatInr } from '../settings/billingPolicy.js';
import { payOrder } from './razorpayCheckout.js';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import './renewal.css';
import { Loader } from '@/components/ui/loader';

const CONTACT = 'mailto:support@getnera.in?subject=Renew%20my%20Getnera%20plan';

// Private browsing can refuse storage: the reminder then shows on every load.
const readSeen = (key) => { try { return parseSeen(localStorage.getItem(key)); } catch { return null; } };
const writeSeen = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* see above */ } };

const circle = { cx: 50, cy: 50, r: 45, pathLength: 100 };

function CountdownRing({ item }) {
  const fraction = ringFraction(item);
  const expired = item.stage === 'expired';
  return (
    <div className="relative grid size-28 shrink-0 place-items-center" aria-hidden="true">
      <svg viewBox="0 0 100 100" className="rn-ring absolute inset-0 -rotate-90">
        <circle {...circle} className="rn-track" />
        <circle {...circle} className="rn-value" data-empty={fraction === 0} style={{ '--rn-off': 100 - fraction * 100 }} />
      </svg>
      {expired ? (
        <FiAlertTriangle className="rn-shake size-10 text-[color:var(--rn)]" />
      ) : (
        <div className="text-center text-[color:var(--rn-text)]">
          <div className="rn-count text-4xl leading-none font-extrabold tabular-nums" style={{ '--rn-days': item.days_left, '--rn-max': ringMax(item) }} />
          <div className="mt-1 text-xs font-medium">{item.days_left === 1 ? 'day left' : 'days left'}</div>
        </div>
      )}
    </div>
  );
}

const PaidRing = () => (
  <div className="grid size-28 shrink-0 place-items-center" aria-hidden="true">
    <svg viewBox="0 0 100 100" className="rn-ring size-full">
      <g transform="rotate(-90 50 50)">
        <circle {...circle} className="rn-track" />
        <circle {...circle} className="rn-value" style={{ '--rn-off': 0 }} />
      </g>
      <path className="rn-tick" pathLength="1" d="M31 52 L45 65 L70 37" />
    </svg>
  </div>
);

function PlanBlock({ item, canPay, busy, onRenew }) {
  const opening = busy === item.kind;
  return (
    <section className={cn(`rn-${toneOf(item.stage)}`, 'flex flex-col gap-3 rounded-xl border border-border p-4 text-left')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-bold">{item.plan_name}</div>
          <div className="text-[13px] text-muted-foreground">{item.stage === 'expired' ? 'Ended' : 'Ends'} on {dateLabel(item.ends_at)}</div>
        </div>
        <span className="shrink-0 rounded-full bg-[color:var(--rn-soft)] px-2.5 py-1 text-xs font-semibold text-[color:var(--rn-text)]">{daysLeftLabel(item)}</span>
      </div>
      {item.price && (
        <div className="text-sm">
          <span className="font-bold tabular-nums">{formatInr(item.price.base_paise)}</span>
          <span className="text-muted-foreground"> + {formatInr(item.price.gst_paise)} GST = </span>
          <span className="font-bold tabular-nums">{formatInr(item.price.total_paise)}</span>
          <span className="text-muted-foreground"> {item.period_label}</span>
        </div>
      )}
      {item.locks?.length > 0 && (
        <div className="text-[13px]">
          <div className="font-semibold">{item.stage === 'expired' ? 'Pages that are locked' : 'Pages that lock after that'}</div>
          <p className="mt-1! text-muted-foreground">{item.locks.map((row) => row.label).join(', ')}</p>
        </div>
      )}
      {item.stops.length > 0 && (
        <div className="text-[13px]">
          <div className="font-semibold">{item.stage === 'expired' ? 'What has stopped' : 'What stops after that'}</div>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">{item.stops.map((line) => <li key={line}>{line}</li>)}</ul>
        </div>
      )}
      {canPay && item.price ? (
        <Button className="w-full" disabled={Boolean(busy)} onClick={() => onRenew(item)}>
          {opening && <Spinner />} {opening ? 'Opening payment…' : item.trial ? `Continue with ${item.plan_name}` : 'Renew now'}
        </Button>
      ) : (
        <Button asChild className="w-full"><a href={CONTACT}><FiMail /> Contact us</a></Button>
      )}
    </section>
  );
}

/**
 * The reminder that a plan is about to end or has ended. It opens once a day
 * for each stage and never blocks the app: Esc, the X and "Remind me later"
 * all close it. Mounted only for people who may manage billing. `onBusy(true)`
 * while it is open or may still open: other popups wait for it.
 */
export default function RenewalReminder({ tenantId, user, onBusy }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  // '' | the kind being opened | 'checkout' (Razorpay is on screen) | 'verifying'
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [paid, setPaid] = useState(null);
  const today = useRef(null);
  const key = seenKey(tenantId, user?.id);

  const check = useCallback(async () => {
    const answer = await api.get('/billing/renewals').catch(() => null);
    if (!answer) return null;
    today.current = answer.today;
    return answer;
  }, []);

  useEffect(() => {
    let active = true;
    const run = () => check().then((answer) => {
      if (active) setChecked(true);
      if (!active || !answer || !shouldShow(answer.items, readSeen(key), answer.today)) return;
      writeSeen(key, markSeen(answer.items, readSeen(key), answer.today));
      setData(answer);
      setPaid(null);
      setError('');
      setOpen(true);
    });
    run();
    // A tab left open overnight: look again on the next India day.
    const onVisible = () => {
      const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      if (document.visibilityState === 'visible' && today.current && today.current !== day) run();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [check, key]);

  useEffect(() => { onBusy?.(open || !checked); }, [open, checked, onBusy]);

  const renew = async (item) => {
    setBusy(item.kind);
    setError('');
    try {
      const verified = await payOrder({ purpose: item.kind, plan_code: item.plan_code }, user, {
        // The dialog traps focus and clicks, so it steps aside while Razorpay is open.
        onOpen: () => setBusy('checkout'),
        onPaid: () => setBusy('verifying'),
      });
      setPaid({ item, until: newEndDate(item.kind, verified) });
      const answer = await check();
      if (answer) setData(answer);
      window.dispatchEvent(new Event(BILLING_CHANGED));
    } catch (err) {
      if (err.message !== 'Payment cancelled') setError(err.message || 'The payment did not go through. Please try again.');
    } finally {
      setBusy('');
    }
  };

  if (!data) return null;
  const items = byUrgency(data.items);
  const lead = items[0];
  const rest = paid ? items.filter((item) => item.kind !== paid.item.kind) : [];
  if (!paid && !lead) return null;

  return (
    <Dialog open={open && busy !== 'checkout'} onOpenChange={(next) => { if (!next && busy !== 'verifying') setOpen(false); }}>
      <DialogContent className={cn('rn-card z-[51] max-w-md gap-5 p-5 sm:p-6', paid ? 'rn-green' : `rn-${toneOf(lead.stage)}`)}>
        {busy === 'verifying' ? (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <Loader size="section" />
            <DialogTitle>Confirming your payment…</DialogTitle>
            <DialogDescription>Please keep this page open.</DialogDescription>
          </div>
        ) : paid ? (
          <>
            <div className="flex flex-col items-center gap-3 pt-2 text-center" role="status">
              <PaidRing />
              <DialogTitle className="text-xl font-extrabold">Payment successful</DialogTitle>
              <DialogDescription>
                {paid.item.plan_name} is active{paid.until ? <> until <strong className="text-foreground">{dateLabel(paid.until)}</strong></> : ''}.
              </DialogDescription>
            </div>
            <div className="flex flex-col gap-2">
              {rest.length > 0 && <Button variant="outline" onClick={() => setPaid(null)}>{headline(rest[0])}: see details</Button>}
              <Button onClick={() => setOpen(false)}><FiCheck /> Done</Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-col items-center gap-3 pt-2 text-center">
              <CountdownRing item={lead} />
              <DialogTitle className="text-xl leading-tight font-extrabold">{headline(lead)}</DialogTitle>
              <DialogDescription>
                {items.length > 1 ? `${items.length} plans need your attention.` : lead.trial ? 'Choose a plan to keep everything running.' : data.payments_enabled ? 'Renew to keep everything running.' : 'Contact us to renew it.'}
              </DialogDescription>
            </div>
            {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
            {items.map((item) => <PlanBlock key={item.kind} item={item} canPay={data.payments_enabled} busy={busy} onRenew={renew} />)}
            <div className="flex flex-col gap-2 text-center">
              <Button variant="ghost" onClick={() => setOpen(false)}>Remind me later</Button>
              <p className="text-xs text-muted-foreground">Your data is kept. Nothing is deleted.</p>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
