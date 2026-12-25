import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiCreditCard, FiPackage, FiZap, FiUsers, FiSmartphone, FiPlus, FiRefreshCw, FiAlertTriangle, FiCheck, FiExternalLink, FiInfo, FiLock,
} from 'react-icons/fi';
import { api } from '../../services/api.js';
import {
  formatInr, formatRupees, canManageBilling, allowanceBar, aiStatusLine, planAction, validTopup, ledgerLabel,
  paymentsOpen, PAYMENTS_SOON_NOTICE, isTrial, trialLine, planLines, availableFrom, cancelledLine,
} from '../settings/billingPolicy.js';
import { Callout, FormRow } from '../settings/SettingsKit.jsx';
import { SECTIONS as SECTION_LABELS } from '../settings/teamPolicy.js';
import { usePlanAccess } from '../../components/plan/PlanAccessContext.js';
import { willLock } from '../../utils/planAccess.js';
import { BILLING_CHANGED } from '../../utils/renewals.js';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { useBillingChanged } from '../../hooks/useBillingChanged.js';
import { InvoiceDetails, InvoicesCard } from './InvoiceCards.jsx';
import { payOrder } from './razorpayCheckout.js';

const when = (value) => new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

const BAR_COLORS = { error: 'bg-red-500', warn: 'bg-amber-500', ok: 'bg-green-600' };
const Bar = ({ percent, tone }) => (
  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
    <div className={cn('h-full rounded-full', BAR_COLORS[tone] || BAR_COLORS.ok)} style={{ width: `${Math.min(percent, 100)}%` }} />
  </div>
);

const UsageRow = ({ icon: Icon, label, value, hint }) => (
  <div className="flex items-center gap-3 py-2.5">
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-4" /></span>
    <div className="min-w-0 flex-1">
      <div className="text-sm font-medium">{label}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
    <div className="text-sm font-bold tabular-nums">{value}</div>
  </div>
);

// Billing (UI only): GET /api/billing/{summary,plans,wallet/ledger,invoices,
// invoice-details}. Orders are created and verified on the server; the wallet
// is credited only by Razorpay's webhook, so a top-up can take a moment to show.
export default function BillingPage() {
  const [summary, setSummary] = useState(null);
  const [plans, setPlans] = useState([]);
  const [apiPlans, setApiPlans] = useState([]);
  const [includedOtps, setIncludedOtps] = useState({});
  const [ledger, setLedger] = useState([]);
  const [invoices, setInvoices] = useState(null);
  const [details, setDetails] = useState(null);
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [topup, setTopup] = useState('500');
  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((key) => key + 1), []);
  useBillingChanged(load);
  const { access } = usePlanAccess();
  // /billing?plan=whatsapp (from a locked page): that card is marked and in view.
  const [params] = useSearchParams();
  const wanted = params.get('plan');
  const wantedCard = useRef(null);
  const ready = Boolean(summary);
  useEffect(() => { if (ready) wantedCard.current?.scrollIntoView({ block: 'center' }); }, [ready, wanted]);
  const [losing, setLosing] = useState(null); // { plan, sections } to confirm before paying

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getBillingSummary(),
      api.getBillingPlans(),
      api.getWalletLedger(30).catch(() => ({ entries: [] })),
      api.get('/billing/invoices').catch(() => null),
      api.get('/billing/invoice-details').catch(() => null),
      api.getMe().catch(() => null),
    ]).then(([s, p, l, inv, det, profile]) => {
      if (!active) return;
      setSummary(s);
      setPlans(p.plans || []);
      setApiPlans(p.api_plans || []);
      setIncludedOtps(p.included_otps || {});
      setLedger(l.entries || []);
      setInvoices(inv ? inv.invoices || [] : null);
      setDetails(det);
      setMe(profile);
      setError('');
    }).catch((err) => { if (active) setError(err.message || 'Please check your connection and try again.'); });
    return () => { active = false; };
  }, [reloadKey]);

  const manage = canManageBilling(summary);
  // Online payment is open only when the server sends payments_enabled: true
  // (BILLING_PAYMENTS_ENABLED). While it is closed there is no pay, upgrade,
  // top-up or extra seat/number control, and Razorpay Checkout is never loaded.
  // paymentsOn = open and the gateway is configured.
  const open = paymentsOpen(summary);
  const paymentsOn = open && Boolean(summary?.payments?.enabled);
  // Top-ups stay hidden until the server opens them (GST on wallet spending).
  const topupOn = Boolean(summary?.wallet_topup_enabled);

  // Creates the order on the server, pays, then lets the server verify the signature.
  const checkout = async (order, label) => {
    if (!open) return;
    setBusy(label);
    try {
      const verified = await payOrder(order, me);
      toast.success(verified.message || 'Payment confirmed', { duration: 7000 });
      // This page, the menu and the locked pages load again.
      window.dispatchEvent(new Event(BILLING_CHANGED));
      if (verified.wallet_credit_pending) setTimeout(load, 8000);
    } catch (err) {
      if (err.message !== 'Payment cancelled') toast.error(err.message || 'The payment did not go through. Please try again.');
    } finally {
      setBusy('');
    }
  };

  // Buying a plan with fewer sections than are open now asks first.
  const choose = (plan) => {
    const sections = willLock({ plan, plans, subscription: summary?.subscription, access, labels: SECTION_LABELS });
    if (sections.length) setLosing({ plan, sections });
    else checkout({ purpose: 'subscription', plan_code: plan.code }, plan.code);
  };

  const buySeat = async () => {
    if (!open) return;
    if (!window.confirm(`Add one extra seat for ${formatRupees(summary?.plan?.extra_seat_price_inr)} from the wallet, until the end of this period?`)) return;
    setBusy('seat');
    try {
      const result = await api.buyBillingExtra('seat', 1);
      toast.success(`Extra seat added. Wallet: ${formatInr(result.balance_paise)}`);
      load();
    } catch (err) {
      toast.error(err.message || 'Could not add an extra seat. Please try again.');
    } finally {
      setBusy('');
    }
  };

  const startTopup = () => {
    if (!topupOn) return;
    const check = validTopup(topup, summary?.wallet);
    if (!check.ok) return toast.error(check.reason);
    return checkout({ purpose: 'wallet_topup', amount_inr: check.inr }, 'topup');
  };

  if (error && !summary) {
    return (
      <div className="p-4 md:p-8">
        <Card className="max-w-xl items-center gap-3 px-6 py-12 text-center">
          <FiAlertTriangle className="size-7 text-amber-500" />
          <div className="font-semibold">Billing could not be loaded</div>
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" onClick={load}><FiRefreshCw /> Try again</Button>
        </Card>
      </div>
    );
  }
  if (!summary) {
    return (
      <div className="flex max-w-6xl flex-col gap-5 p-4 md:p-8">
        <Skeleton className="h-10 w-48 rounded-lg" />
        <div className="grid gap-4 md:grid-cols-3"><Skeleton className="h-40 rounded-xl" /><Skeleton className="h-40 rounded-xl" /><Skeleton className="h-40 rounded-xl" /></div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  const sub = summary.subscription;
  const active = sub?.status === 'active';
  const trial = isTrial(sub);
  const cancelled = cancelledLine(sub);
  const bar = allowanceBar(summary.ai);
  const alerts = summary.alerts || [];

  return (
    <div className="flex max-w-6xl flex-col gap-5 p-4 md:p-8">
      <div className="flex items-center gap-3.5">
        <span className="flex size-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-4 ring-blue-100"><FiCreditCard size={20} /></span>
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Billing</h1>
          <p className="text-[13px] text-muted-foreground">Your plan, usage, wallet and invoices.</p>
        </div>
      </div>

      {!open && <Callout><FiInfo className="mr-1 inline" /> {PAYMENTS_SOON_NOTICE}</Callout>}
      {open && !manage && <Callout><FiInfo className="mr-1 inline" /> Only the workspace Owner can change the plan or add money.</Callout>}
      {open && !paymentsOn && <Callout tone="warn">Online payments are not available right now. Contact Getnera to pay for a plan.</Callout>}
      {summary.ai && !summary.ai.allowed && summary.ai.allowance !== 0 && <Callout tone="error">{summary.ai.reason}</Callout>}
      {alerts.slice(0, 2).map((alert) => (
        <Callout key={alert.id} tone={alert.kind === 'ai_blocked' ? 'error' : 'info'}>{alert.message}</Callout>
      ))}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Current plan */}
        <Card className="gap-3 px-5 py-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-muted-foreground">Current plan</span>
            {trial ? <Badge variant="info">Free trial</Badge> : cancelled ? <Badge variant="warning">Cancelled</Badge> : active ? <Badge variant="success">Active</Badge> : sub?.status === 'expired' ? <Badge variant="danger">Expired</Badge> : <Badge variant="muted">No plan</Badge>}
          </div>
          <div className="text-2xl font-extrabold">{active ? sub.plan_name : 'None'}</div>
          <p className="text-[13px] text-muted-foreground">
            {trial
              ? trialLine(summary)
              : cancelled ? `${cancelled}.${open ? ' To keep it, renew it below.' : ''}`
              : active
              ? `${formatRupees(sub.price_inr)} a month · ${sub.days_left} days left`
              : sub?.status === 'expired'
                ? (open ? 'Your plan has expired. Renew it below.' : 'Your plan has expired.')
                : (open ? 'Choose a plan below to get started.' : 'No plan yet.')}
          </p>
          {trial && <p className="text-[13px]">Your 7-day trial ends automatically. No card required.</p>}
          {open && (
            <Button variant="outline" className="mt-auto" onClick={() => document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth' })}>
              <FiPackage /> {trial ? 'Choose a plan' : active ? 'Change or renew plan' : 'See plans'}
            </Button>
          )}
        </Card>

        {/* Usage */}
        <Card className="gap-1 px-5 py-5">
          <span className="text-[13px] font-medium text-muted-foreground">Usage this period</span>
          <div className="mt-1 text-sm">{aiStatusLine(summary)}</div>
          {bar && <div className="mt-2 flex flex-col gap-1"><Bar percent={bar.percent} tone={bar.tone} /><span className="text-xs text-muted-foreground">{bar.label}</span></div>}
          <div className="mt-1 divide-y divide-border">
            <UsageRow icon={FiUsers} label="Seats" value={`${summary.seats.used} / ${summary.seats.limit}`} hint={summary.seats.extra ? `${summary.seats.extra} extra this period` : 'Included in the plan'} />
            <UsageRow icon={FiSmartphone} label="WhatsApp numbers" value={`${summary.numbers.used} / ${summary.numbers.limit}`} hint={summary.numbers.extra ? `${summary.numbers.extra} extra this period` : 'Included in the plan'} />
          </div>
          {open && manage && active && !trial && (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={buySeat}>{busy === 'seat' ? <Spinner /> : <FiPlus />} Seat ({formatRupees(summary.plan?.extra_seat_price_inr)})</Button>
            </div>
          )}
        </Card>

        {/* Wallet */}
        <Card className="gap-3 px-5 py-5">
          <span className="text-[13px] font-medium text-muted-foreground">Wallet</span>
          <div className="text-2xl font-extrabold tabular-nums">{formatInr(summary.wallet.balance_paise)}</div>
          <p className="text-[13px] text-muted-foreground">{trial ? 'Trial replies are free. Your wallet will not be charged when you reach the limit.' : 'Pays for extra AI replies and seats.'}</p>
          {open && manage && topupOn && (
            <div className="mt-auto flex items-end gap-2">
              <FormRow label="Top up (₹)" htmlFor="topup">
                <Input id="topup" value={topup} onChange={(e) => setTopup(e.target.value)} inputMode="numeric" className="w-32" />
              </FormRow>
              <Button disabled={!paymentsOn || Boolean(busy)} onClick={startTopup}>{busy === 'topup' ? <Spinner /> : <FiPlus />} Add money</Button>
            </div>
          )}
          {open && topupOn && <p className="text-xs text-muted-foreground">Money added shows here once Razorpay confirms the payment, usually within a minute.</p>}
        </Card>
      </div>

      {/* Plans */}
      <Card id="plans" className="gap-4">
        <CardHeader className="block">
          <CardTitle>Plans</CardTitle>
          <div className="mt-2 space-y-1 text-sm text-muted-foreground">
            {plans.map((plan) => <p key={plan.code}>{plan.name} {formatRupees(plan.price_inr)} plus GST per month.</p>)}
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => {
            const currentPlan = active && sub.plan_code === plan.code;
            const from = availableFrom(plan, sub, summary.plan);
            return (
              <div key={plan.code} ref={plan.code === wanted ? wantedCard : undefined} aria-current={plan.code === wanted || undefined}
                className={cn('flex flex-col gap-2 rounded-xl border p-4 sm:p-5', plan.code === wanted && !currentPlan ? 'border-amber-500 bg-amber-50/50 ring-2 ring-amber-500' : currentPlan ? 'border-brand-500 bg-brand-50/50 ring-1 ring-brand-500' : 'border-border')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-extrabold">{plan.name}</span>
                  {currentPlan && <Badge variant="info">{trial ? 'On free trial' : 'Current plan'}</Badge>}
                </div>
                <div className="text-2xl font-extrabold">{formatRupees(plan.price_inr)}<span className="text-xs font-medium text-muted-foreground"> / month + GST</span></div>
                {plan.description && <p className="text-[13px] text-muted-foreground">{plan.description}</p>}
                <ul className="flex flex-col gap-1.5 text-[13px]">
                  {planLines(plan, { enforced: Boolean(access?.enforced), labels: SECTION_LABELS }).map(({ text, included }) => (
                    <li key={text} className={cn('flex gap-2', !included && 'text-muted-foreground')}>
                      {included ? <FiCheck className="mt-0.5 shrink-0 text-green-600" aria-hidden="true" /> : <FiLock className="mt-0.5 shrink-0" aria-hidden="true" />} {text}{!included && <span className="sr-only"> (not included)</span>}
                    </li>
                  ))}
                </ul>
                {open && manage && (
                  <Button className="mt-auto" variant={currentPlan || from ? 'outline' : 'default'} disabled={!paymentsOn || Boolean(busy) || Boolean(from)} onClick={() => choose(plan)}>
                    {from ? `Available after ${from}` : busy === plan.code ? <><Spinner /> Opening payment…</> : <><FiZap /> {planAction(plan, sub, summary.plan)}</>}
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
        {summary.meta_billing_note && <p className="px-6 text-xs text-muted-foreground">{summary.meta_billing_note}</p>}
      </Card>

      {losing && (
        <Dialog open onOpenChange={(next) => { if (!next) setLosing(null); }}>
          <DialogContent className="max-w-md gap-4 p-5 sm:p-6">
            <DialogTitle>Some pages lock with {losing.plan.name}</DialogTitle>
            <DialogDescription>These are open now and are not included in the {losing.plan.name} plan. Your data is kept and opens again when you upgrade.</DialogDescription>
            <ul className="flex flex-col gap-1.5 text-sm">{losing.sections.map((label) => <li key={label} className="flex items-center gap-2"><FiLock className="shrink-0 text-muted-foreground" aria-hidden="true" /> {label}</li>)}</ul>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setLosing(null)}>Keep looking</Button>
              <Button onClick={() => { const { plan } = losing; setLosing(null); checkout({ purpose: 'subscription', plan_code: plan.code }, plan.code); }}>Continue with {losing.plan.name}</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <InvoicesCard invoices={invoices} />
        <InvoiceDetails key={JSON.stringify(details)} details={details} manage={manage} onSaved={load} />
      </div>

      {/* Messaging API plans */}
      <Card className="gap-4 rounded-2xl shadow-xs">
        <CardHeader className="block">
          <CardTitle>Messaging API plans</CardTitle>
          <CardDescription className="mt-1">Monthly message allowances cover OTPs and notifications. You pay Meta its per-message fees directly, with no Getnera markup.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {apiPlans.map((tier) => (
            <div key={tier.code} className="flex flex-col gap-2 rounded-xl border border-border p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[15px] font-extrabold">{tier.name}</span>
                <Badge variant="secondary">Waitlist</Badge>
              </div>
              <div className="text-2xl font-extrabold">{formatRupees(tier.price_inr)}<span className="text-xs font-medium text-muted-foreground"> / month + GST</span></div>
              <ul className="flex flex-col gap-1.5 text-[13px]">
                {[`${tier.messages_month.toLocaleString('en-IN')} messages per month`, 'OTPs and notifications', 'Meta fees paid directly, no markup']
                  .map((feature) => <li key={feature} className="flex gap-2"><FiCheck className="mt-0.5 shrink-0 text-green-600" /> {feature}</li>)}
              </ul>
              <Button asChild className="mt-auto" variant="outline">
                <a href="https://getnera.in/#otp-pricing" target="_blank" rel="noreferrer"><FiExternalLink /> Join the waitlist</a>
              </Button>
            </div>
          ))}
        </CardContent>
        {plans.length > 0 && <p className="px-6 text-xs text-muted-foreground">Monthly OTPs included with workspace plans: {plans.map((plan) => `${plan.name} ${Number(includedOtps[plan.code] || 0).toLocaleString('en-IN')}`).join(', ')}.</p>}
      </Card>

      {/* Wallet history */}
      <Card className="gap-3">
        <CardHeader className="block"><CardTitle>Wallet history</CardTitle></CardHeader>
        <CardContent>
          {ledger.length === 0 ? (
            <p className="text-sm text-muted-foreground">No wallet activity yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">When</th>
                    <th className="py-2 pr-3 font-medium">What</th>
                    <th className="py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => (
                    <tr key={entry.id} className="border-b border-border last:border-0">
                      <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">{when(entry.created_at)}</td>
                      <td className="py-2 pr-3">{ledgerLabel(entry.reason)}{entry.description && entry.reason !== 'ai_overage' ? ` · ${entry.description}` : ''}</td>
                      <td className={cn('py-2 text-right font-semibold tabular-nums', entry.direction === 'credit' && 'text-green-700')}>{entry.direction === 'credit' ? '+' : '−'}{formatInr(entry.amount_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
