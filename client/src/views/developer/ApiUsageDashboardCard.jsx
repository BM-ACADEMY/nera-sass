import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Panel } from '../../components/layout/PageKit.jsx';
import { api } from '../../services/api.js';
import { useBillingChanged } from '../../hooks/useBillingChanged.js';
import { canSeeDeveloper, dashboardUsage } from './developerPolicy.js';

const BAR = { error: 'bg-red-500', warn: 'bg-amber-500', ok: 'bg-teal-600' };
const TEXT = { error: 'text-red-700', warn: 'text-amber-700', ok: 'text-muted-foreground' };
const num = (n) => Number(n || 0).toLocaleString('en-IN');

const Figure = ({ label, value }) => (
  <div className="min-w-0">
    <dt className="text-[13px] text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 text-xl font-semibold text-slate-900 tabular-nums">{value}</dd>
  </div>
);

// Dashboard: Messaging API usage this month. Renders nothing unless the
// workspace has the API switched on and this person may see the Developer
// pages (same rule as the sidebar), so the dashboard is unchanged for others.
export default function ApiUsageDashboardCard() {
  const [card, setCard] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useBillingChanged(useCallback(() => setAttempt((n) => n + 1), []));

  useEffect(() => {
    let active = true;
    api.getTenant()
      .then((tenant) => (canSeeDeveloper(tenant) ? api.getApiUsage() : null))
      .then((summary) => { if (active && summary?.enabled) setCard(dashboardUsage(summary)); })
      .catch(() => {});
    return () => { active = false; };
  }, [attempt]);

  if (!card) return null;
  const tone = card.bar?.tone || 'ok';
  return (
    <Panel title="Messaging API this month" action={<Link to="/developer/usage" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[color:var(--brand-text,var(--color-teal-800))] hover:underline">Usage &amp; Plan <ArrowRight size={15} /></Link>}>
      <div className="flex flex-col gap-4 p-5 sm:px-6">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Figure label="Messages sent" value={num(card.sent)} />
          <Figure label={card.planName ? `Left in ${card.planName} plan` : 'API plan'} value={card.planLeft === null ? 'No plan' : num(card.planLeft)} />
          <Figure label="Free OTPs left" value={card.freeOtpsLeft === null ? 'None' : num(card.freeOtpsLeft)} />
        </dl>
        {card.bar && (
          <div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`bar-grow h-full rounded-full ${BAR[tone]}`} style={{ width: `${card.bar.percent}%` }} /></div>
            <span className={`mt-1.5 block text-xs ${TEXT[tone]}`}>{card.bar.label}</span>
          </div>
        )}
      </div>
    </Panel>
  );
}
