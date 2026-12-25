import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatRupees } from '../../views/settings/billingPolicy.js';
import { SECTION_TEXT } from '../../utils/planAccess.js';
import { usePlanAccess } from './PlanAccessContext.js';
import './planlocked.css';

const Upgrade = ({ plan, label }) => {
  const navigate = useNavigate();
  const { manage } = usePlanAccess();
  if (!manage) return <p className="text-sm font-medium text-slate-900">Ask your workspace Owner to upgrade.</p>;
  return <Button onClick={() => navigate(plan ? `/billing?plan=${encodeURIComponent(plan.code)}` : '/billing')}>{label}</Button>;
};

const Price = ({ plan }) => <><strong className="text-slate-900">{formatRupees(plan.price_inr)}</strong> a month + GST</>;

/** Shown in place of a page the plan does not include. None of the page's own requests are sent. */
export function PlanLocked({ lock, title }) {
  const { plan } = lock;
  return (
    <div className="p-4 md:p-8">
      <Card key={lock.section + title} className="plan-locked mx-auto max-w-lg items-center gap-4 rounded-2xl px-6 py-12 text-center shadow-xs">
        <span className="plan-locked-icon grid size-14 place-items-center rounded-full"><Lock className="size-6" aria-hidden="true" /></span>
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title || lock.label}</h2>
          <p className="mx-auto mt-1! max-w-sm text-sm text-muted-foreground">{SECTION_TEXT[lock.section]}</p>
        </div>
        <p className="text-sm text-muted-foreground">
          {plan ? <>Included in the <strong className="text-slate-900">{plan.name}</strong> plan, <Price plan={plan} />.</> : 'Your plan does not include this page. Contact us to add it.'}
        </p>
        <Upgrade plan={plan} label={plan ? 'Upgrade' : 'See plans'} />
        <p className="text-xs text-muted-foreground">Your data is kept. Nothing is deleted.</p>
      </Card>
    </div>
  );
}

/** On the dashboard of a workspace without a plan, in place of the lead and revenue cards. */
export function ChoosePlanCard() {
  const { access } = usePlanAccess();
  const plan = access.locked.find((row) => row.section === 'leads')?.plan;
  const ended = access.state === 'ended';
  return (
    <Card className="items-center gap-4 rounded-2xl px-6 py-12 text-center shadow-xs">
      <div>
        <h3 className="text-lg font-bold text-slate-900">{ended ? 'Your plan has ended' : 'Choose a plan'}</h3>
        <p className="mx-auto mt-1! max-w-md text-sm text-muted-foreground">
          {ended ? 'Renew it to see your leads, chats and revenue again.' : 'Your leads, chats and revenue show here once this workspace has a plan.'} New messages and leads are still saved.
        </p>
      </div>
      {plan && <p className="text-sm text-muted-foreground">Plans start at <Price plan={plan} />.</p>}
      <Upgrade plan={null} label={ended ? 'Renew or change plan' : 'Choose a plan'} />
    </Card>
  );
}
