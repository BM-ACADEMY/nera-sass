import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FiActivity, FiCheck, FiInfo } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { formatRupees } from '../settings/billingPolicy.js';
import { Callout } from '../settings/SettingsKit.jsx';
import { API_PLANS, EXTRA_MESSAGE_NOTE, monthLabel, usageBar } from './developerPolicy.js';
import { LoadError, PageHeader } from './DeveloperKit.jsx';
import UsageAlertsCard from './UsageAlertsCard.jsx';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import PaymentsSection from '../billing/PaymentsSection.jsx';
import { payOrder } from '../billing/razorpayCheckout.js';
import { useBillingChanged } from '../../hooks/useBillingChanged.js';
import { isApiOnly } from './workspaceTypePolicy.js';
import { cn } from '@/lib/utils';

const BAR_COLORS = { error: 'bg-red-500', warn: 'bg-amber-500', ok: 'bg-green-600' };
const num = (n) => Number(n || 0).toLocaleString('en-IN');

const Stat = ({ label, value, hint }) => (
  <div className="flex flex-col gap-0.5">
    <span className="text-[13px] text-muted-foreground">{label}</span>
    <span className="text-xl font-extrabold tabular-nums">{value}</span>
    {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
  </div>
);

const dateLabel = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

// Developer > Usage & Plan: GET /api/api-keys/usage. An API plan is paid with
// Razorpay (30 days a payment) when the server says payments are open and the
// user may manage billing; otherwise the cards say to contact us. API-only
// workspaces have no Billing page, so payments and invoices are shown here.
export default function UsagePlanPage({ workspace }) {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState('');
  const [me, setMe] = useState(null);
  const load = useCallback(() => setReloadKey((k) => k + 1), []);
  useBillingChanged(load);

  useEffect(() => {
    let active = true;
    api.getApiUsage()
      .then((d) => { if (active) { setSummary(d); setError(''); } })
      .catch((err) => { if (active) setError(err.message || 'Please check your connection and try again.'); });
    return () => { active = false; };
  }, [reloadKey]);

  useEffect(() => { api.getMe().then(setMe).catch(() => {}); }, []);

  const buy = async (code) => {
    setBusy(code);
    try {
      const verified = await payOrder({ purpose: 'api_plan', plan_code: code }, me);
      toast.success(verified.message || 'Payment confirmed', { duration: 7000 });
      load();
    } catch (err) {
      if (err.message !== 'Payment cancelled') toast.error(err.message || 'The payment did not go through. Please try again.');
    } finally {
      setBusy('');
    }
  };

  if (error && !summary) return <LoadError title="Usage could not be loaded" error={error} onRetry={load} />;
  if (!summary) {
    return (
      <div className="flex max-w-6xl flex-col gap-5 p-4 md:p-8">
        <Skeleton className="h-10 w-48 rounded-lg" />
        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-40 rounded-xl" /><Skeleton className="h-40 rounded-xl" /></div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  const { plan, last_plan: lastPlan, used } = summary;
  const bar = usageBar(summary);
  const canPay = Boolean(summary.enabled && summary.payments?.can_pay);
  const otpShare = used.total ? Math.round((used.otp / used.total) * 100) : 0;

  return (
    <div className="flex max-w-6xl flex-col gap-5 p-4 md:p-8">
      <PageHeader icon={FiActivity} title="Usage & Plan" text={`Messages sent through the Messaging API in ${monthLabel(summary.month) || 'this month'} (India time).`} />

      {!summary.enabled && <Callout tone="warn">The Messaging API is switched off for this workspace. Contact us to switch it on.</Callout>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="gap-3 px-5 py-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-muted-foreground">Current API plan</span>
            {plan ? <Badge variant="success">Active</Badge> : lastPlan ? <Badge variant="danger">Expired</Badge> : <Badge variant="muted">No plan</Badge>}
          </div>
          <div className="text-2xl font-extrabold">{plan ? plan.name : 'None'}</div>
          <p className="text-[13px] text-muted-foreground">
            {plan ? `${formatRupees(plan.price_inr)} a month + GST · ${num(plan.messages_month)} messages a month`
              : lastPlan ? `Your ${lastPlan.name} plan expired on ${dateLabel(summary.last_plan_until)}. ${canPay ? 'Choose a plan below.' : 'Contact us to renew it.'}`
                : (canPay ? 'No API plan yet. Choose one below.' : 'No API plan yet. Contact us to choose one.')}
            {plan && summary.plan_until && <span className="block">Paid until {dateLabel(summary.plan_until)}</span>}
          </p>
          {bar && (
            <div className="mt-1 flex flex-col gap-1">
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div className={cn('h-full rounded-full', BAR_COLORS[bar.tone])} style={{ width: `${bar.percent}%` }} />
              </div>
              <span className={cn('text-xs', bar.tone === 'error' ? 'text-red-700' : bar.tone === 'warn' ? 'text-amber-700' : 'text-muted-foreground')}>
                {bar.label} · {num(summary.messages_left)} left
              </span>
            </div>
          )}
        </Card>

        <Card className="gap-4 px-5 py-5">
          <span className="text-[13px] font-medium text-muted-foreground">This month</span>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Total" value={num(used.total)} />
            <Stat label="OTPs" value={num(used.otp)} hint={used.total ? `${otpShare}%` : null} />
            <Stat label="Notifications" value={num(used.notification)} hint={used.total ? `${100 - otpShare}%` : null} />
          </div>
          {used.total > 0 && (
            <div className="flex h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
              <div className="h-full bg-blue-600" style={{ width: `${otpShare}%` }} />
              <div className="h-full bg-violet-400" style={{ width: `${100 - otpShare}%` }} />
            </div>
          )}
          <div className="border-t pt-3">
            <Stat
              label="Free OTPs with your Getnera plan"
              value={summary.included_otps ? `${num(Math.min(used.otp, summary.included_otps))} used · ${num(summary.included_otps_left)} left` : 'None'}
              hint={summary.included_otps ? `${num(summary.included_otps)} free OTPs a month` : 'The WhatsApp and Complete plans include free OTPs.'}
            />
          </div>
        </Card>
      </div>

      <UsageAlertsCard />

      <Card className="gap-4">
        <CardHeader className="block">
          <CardTitle>API plans</CardTitle>
          <CardDescription className="mt-1">Prices are per month, plus GST. Messages count OTPs and notifications together.{canPay ? ' Pay online with Razorpay; each payment covers 30 days.' : ''}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {API_PLANS.map((p) => {
            const current = plan?.code === p.code;
            return (
              <div key={p.code} className={cn('flex flex-col gap-2 rounded-xl border p-4', current ? 'border-brand-500 bg-brand-50/50 ring-1 ring-brand-500' : 'border-border')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-extrabold">{p.name}</span>
                  {current && <Badge variant="info">Current plan</Badge>}
                </div>
                <div className="text-2xl font-extrabold">{formatRupees(p.price_inr)}<span className="text-xs font-medium text-muted-foreground"> / month + GST</span></div>
                <ul className="flex flex-col gap-1.5 text-[13px]">
                  <li className="flex gap-2"><FiCheck className="mt-0.5 shrink-0 text-green-600" /> {num(p.messages_month)} messages a month</li>
                  <li className="flex gap-2"><FiCheck className="mt-0.5 shrink-0 text-green-600" /> OTPs and notifications</li>
                </ul>
                {canPay ? (
                  <Button className="mt-auto" variant={current ? 'outline' : 'default'} disabled={Boolean(busy) || (current && !summary.plan_until)} onClick={() => buy(p.code)}>
                    {busy === p.code && <Spinner />}
                    {current ? (summary.plan_until ? 'Renew for 30 days' : 'Your plan') : `Pay ${formatRupees(p.price_inr)} + GST`}
                  </Button>
                ) : (
                  <Button className="mt-auto" variant="outline" disabled title="Contact us to change plan">
                    {current ? 'Your plan' : 'Contact us to change plan'}
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
        <p className="px-6 text-xs text-muted-foreground"><FiInfo className="mr-1 inline" />{EXTRA_MESSAGE_NOTE}</p>
      </Card>

      {isApiOnly(workspace) && workspace.permissions?.view_billing && (
        <PaymentsSection manage={Boolean(workspace.permissions.manage_billing)} refreshKey={reloadKey} />
      )}
    </div>
  );
}
