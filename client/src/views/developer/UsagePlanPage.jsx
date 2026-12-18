import { useCallback, useEffect, useState } from 'react';
import { FiCheck } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { formatRupees } from '../settings/billingPolicy.js';
import { Callout } from '../settings/SettingsKit.jsx';
import { API_PLANS, EXTRA_MESSAGE_NOTE, monthLabel, usageBar } from './developerPolicy.js';
import { CardsSkeleton, HeaderSkeleton, LoadError, Page, PageHeader, Panel } from '../../components/layout/PageKit.jsx';
import { MessageSplit } from './DeveloperKit.jsx';
import UsageAlertsCard from './UsageAlertsCard.jsx';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const BAR_COLORS = { error: 'bg-red-500', warn: 'bg-amber-500', ok: 'bg-teal-600' };
const num = (n) => Number(n || 0).toLocaleString('en-IN');

// Developer > Usage & Plan (read-only): GET /api/api-keys/usage. Plan changes
// go through Getnera until online payment for API plans opens.
export default function UsagePlanPage() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let active = true;
    api.getApiUsage()
      .then((d) => { if (active) { setSummary(d); setError(''); } })
      .catch((err) => { if (active) setError(err.message || 'Please check your connection and try again.'); });
    return () => { active = false; };
  }, [reloadKey]);

  if (error && !summary) return <LoadError title="Usage could not be loaded" error={error} onRetry={load} />;
  if (!summary) {
    return (
      <Page>
        <HeaderSkeleton />
        <CardsSkeleton count={2} className="lg:grid-cols-2" height="h-56" />
        <Skeleton className="h-64 rounded-2xl" />
      </Page>
    );
  }

  const { plan, used } = summary;
  const bar = usageBar(summary);

  return (
    <Page>
      <PageHeader title="Usage & Plan" text={`Messages sent through the Messaging API in ${monthLabel(summary.month) || 'this month'} (India time).`} />

      {!summary.enabled && <Callout tone="warn">The Messaging API is switched off for this workspace. Contact us to switch it on.</Callout>}

      <div className="grid gap-5 @min-[52rem]:grid-cols-2">
        <Panel title={plan ? `${plan.name} plan` : 'API plan'} action={plan ? <Badge variant="success">Active</Badge> : <Badge variant="muted">No plan</Badge>}
          text={plan ? `${formatRupees(plan.price_inr)} a month + GST` : 'No API plan yet. Contact us to choose one.'}>
          {bar && (
            <div className="flex flex-col gap-3 p-5 sm:px-6">
              <div>
                <span className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">{num(summary.messages_left)}</span>
                <span className="ml-2 text-sm text-muted-foreground">of {num(plan.messages_month)} messages left</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div className={cn('bar-grow h-full rounded-full', BAR_COLORS[bar.tone])} style={{ width: `${bar.percent}%` }} />
              </div>
              <span className={cn('text-[13px]', bar.tone === 'error' ? 'text-red-700' : bar.tone === 'warn' ? 'text-amber-700' : 'text-muted-foreground')}>{bar.label}</span>
            </div>
          )}
          <p className="mt-auto! border-t border-border px-5 py-3.5 text-[13px] text-muted-foreground sm:px-6">
            {summary.included_otps
              ? <><strong className="font-semibold text-slate-900">{num(summary.included_otps_left)} of {num(summary.included_otps)} free OTPs left</strong> with your Getnera plan</>
              : 'The WhatsApp and Complete plans include free OTPs.'}
          </p>
        </Panel>

        <Panel title="Messages sent" text={monthLabel(summary.month) || 'This month'}>
          <div className="p-5 sm:px-6 sm:pb-6"><MessageSplit used={used} /></div>
        </Panel>
      </div>

      <UsageAlertsCard />

      <Panel title="API plans" text="Prices are per month, plus GST. Messages count OTPs and notifications together.">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:px-6 @min-[52rem]:grid-cols-3">
          {API_PLANS.map((p) => {
            const current = plan?.code === p.code;
            return (
              <div key={p.code} className={cn('flex flex-col gap-2 rounded-xl border p-5', current ? 'border-teal-600 bg-teal-50/50 ring-1 ring-teal-600' : 'border-border')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-semibold">{p.name}</span>
                  {current && <Badge variant="info">Current plan</Badge>}
                </div>
                <div className="text-2xl font-semibold tracking-tight">{formatRupees(p.price_inr)}<span className="text-xs font-medium text-muted-foreground"> / month + GST</span></div>
                <ul className="flex flex-col gap-1.5 text-[13px]">
                  <li className="flex gap-2"><FiCheck className="mt-0.5 shrink-0 text-green-600" /> {num(p.messages_month)} messages a month</li>
                  <li className="flex gap-2"><FiCheck className="mt-0.5 shrink-0 text-green-600" /> OTPs and notifications</li>
                </ul>
                <Button className="mt-auto" variant="outline" disabled title="Contact us to change plan">
                  {current ? 'Your plan' : 'Contact us to change plan'}
                </Button>
              </div>
            );
          })}
        </div>
        <p className="px-5 pb-5 text-[13px] text-muted-foreground sm:px-6">{EXTRA_MESSAGE_NOTE}</p>
      </Panel>
    </Page>
  );
}
