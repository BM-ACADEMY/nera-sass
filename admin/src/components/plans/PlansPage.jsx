import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FiClock, FiEdit2 } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { Tabs } from '../customization/controls';
import { CardsSkeleton, Empty, ErrorCard, PageHeader, Panel, TableSkeleton } from '../layout/PageKit';
import { errorText } from '../payments/paymentCells';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fullDateTime } from '../../utils/time';
import EditPlanDialog from './EditPlanDialog';
import { FIELDS, featureWarnings, labelOf, rupees, sectionOrderWarnings, sectionWarnings, showValue, withGst } from './planFields';

const TABS = [['full', 'Full app'], ['api', 'Messaging API']];
const noDirty = () => false;
const CARD_SKIPS = ['name', 'price_inr', 'description', 'features', 'is_active'];

const PlanCard = ({ kind, plan, gstRate, canManage, onEdit }) => {
  const total = withGst(plan.price_inr, gstRate);
  const warnings = kind === 'full' ? [...sectionWarnings(plan), ...featureWarnings(plan)] : [];
  return (
    <Panel className="gap-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold break-words text-slate-900">{plan.name}</h3>
          <p className="text-xs text-muted-foreground">{plan.customers.toLocaleString('en-IN')} {plan.customers === 1 ? 'workspace' : 'workspaces'} now</p>
        </div>
        <Badge variant={plan.is_active ? 'success' : 'muted'}>{plan.is_active ? 'On sale' : 'Not on sale'}</Badge>
      </div>
      <div>
        <div className="text-2xl font-bold tracking-tight tabular-nums">{rupees(plan.price_inr)}<span className="text-xs font-medium text-muted-foreground"> {kind === 'api' ? 'for 30 days' : 'a month'} + GST</span></div>
        {total && <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{rupees(total.total)} with {gstRate}% GST</p>}
      </div>
      {plan.description && <p className="text-[13px] break-words text-muted-foreground">{plan.description}</p>}
      <dl className="flex flex-col gap-2 text-[13px]">
        {FIELDS[kind].filter((f) => !CARD_SKIPS.includes(f.key)).map(({ key, label }) => (
          <div key={key} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium tabular-nums">{showValue(kind, key, plan[key])}</dd></div>
        ))}
      </dl>
      {warnings.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{warnings.join(' ')}</p>}
      {canManage && <Button variant="outline" className="mt-auto" aria-label={`Edit ${plan.name}`} onClick={onEdit}><FiEdit2 /> Edit</Button>}
    </Panel>
  );
};

const History = ({ kind, history }) => (
  <Panel title="Price history" text="The last 50 changes, newest first.">
    {history === null ? <TableSkeleton rows={2} /> : history === false
      ? <p className="px-5 py-6 text-sm text-muted-foreground sm:px-6">The history could not be loaded.</p>
      : !history.length ? <Empty icon={FiClock} title="No changes yet" /> : (
        <ul className="mt-4 divide-y divide-border border-t border-border">
          {history.map((row) => (
            <li key={row.id} className="flex flex-col gap-1.5 px-5 py-3.5 text-sm sm:px-6">
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5"><span className="font-semibold">{row.name}</span><span className="text-xs text-muted-foreground">{fullDateTime(row.at)}{row.by ? ` by ${row.by}` : ''}</span></div>
              {row.changes.map((c) => <div key={c.field} className="text-[13px] break-words text-muted-foreground">{labelOf(kind, c.field)}: {showValue(kind, c.field, c.from)} → <span className="font-medium text-foreground">{showValue(kind, c.field, c.to)}</span></div>)}
            </li>
          ))}
        </ul>
      )}
  </Panel>
);

// Billing > Plans & prices: the full-app plans and the Messaging API plans.
const PlansPage = ({ canManage }) => {
  const [params, setParams] = useSearchParams();
  const kind = params.get('tab') === 'api' ? 'api' : 'full';
  const [data, setData] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const current = () => request === latest.current;
    setError('');
    axiosClient.get('/admin/billing/plan-history', { params: { kind } })
      .then((res) => { if (current()) setHistory(res.data.history); })
      .catch(() => { if (current()) setHistory(false); });
    try {
      const res = await axiosClient.get(`/admin/billing/${kind === 'api' ? 'api-plans' : 'plans'}`);
      if (current()) setData({ kind, ...res.data });
    } catch (err) {
      if (current()) setError(errorText(err, 'Check your connection and try again.'));
    }
  }, [kind]);
  useEffect(() => { setData(null); setHistory(null); setEditing(null); load(); }, [load]);

  const shown = data?.kind === kind ? data : null;
  const done = () => { setEditing(null); load(); };

  return (
    <>
      <PageHeader title="Plans & prices" text="What customers pay, before GST. The customer panel and getnera.in show the same prices." />
      <Tabs label="Kind of plan" value={kind} options={TABS} isDirty={noDirty} onChange={(key) => setParams(key === 'api' ? { tab: 'api' } : {}, { replace: true })} />
      {error && <ErrorCard title="Could not load the plans" error={error} onRetry={load} />}
      {!shown && !error && <CardsSkeleton count={3} className="sm:grid-cols-2 xl:grid-cols-3" height="h-80" />}
      {kind === 'full' && shown && sectionOrderWarnings(shown.plans).map((text) => <p key={text} className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{text}</p>)}
      {shown && (shown.plans.length ? (
        <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.plans.map((plan) => <PlanCard key={plan.code} kind={kind} plan={plan} gstRate={shown.gst_rate_percent} canManage={canManage} onEdit={() => setEditing(plan)} />)}
        </div>
      ) : <Panel><Empty title="No plans yet" text="The three launch plans are added when the server starts." /></Panel>)}
      {!error && <History kind={kind} history={history} />}
      {editing && <EditPlanDialog kind={kind} plan={editing} plans={shown?.plans || []} gstRate={shown?.gst_rate_percent ?? 18} onClose={() => setEditing(null)} onSaved={done} onReload={done} />}
    </>
  );
};

export default PlansPage;
