import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronRight, CreditCard, Flame, RefreshCw } from 'lucide-react';
import { useLeads } from '../hooks/useLeads.js';
import { useAuth } from '../hooks/useAuth.js';
import { api } from '../services/api.js';
import NoticesBox from '../components/NoticesBox.jsx';
import { CardsSkeleton, Empty, ErrorCard, Page, PageHeader, Panel, Segmented, TableSkeleton } from '../components/layout/PageKit.jsx';
import { BarList, Kpi, KpiRow, RevenueChart, TrendChart, TrendLegend } from '../components/insights/Charts.jsx';
import { funnelRows, num, rupees, sourceRows, trendRows } from '../components/insights/format.js';
import ApiUsageDashboardCard from './developer/ApiUsageDashboardCard.jsx';
import LeadActionsDrawer from './dashboard/LeadActionsDrawer.jsx';
import { mySections, hasSection } from './settings/teamPolicy.js';
import { usePlanAccess } from '../components/plan/PlanAccessContext.js';
import { ChoosePlanCard } from '../components/plan/PlanLocked.jsx';
import { dashboardLocked, lockOf } from '../utils/planAccess.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

const RANGES = [['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days']];
const PAYMENT_BADGE = { captured: ['success', 'Paid'], pending: ['warning', 'Pending'] };
const linkStyle = 'inline-flex items-center gap-1 text-[13px] font-semibold text-[color:var(--brand-text,var(--color-teal-800))] hover:underline';
const rowStyle = 'group flex w-full cursor-pointer items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-muted/60 sm:px-6';

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};
// GET /api/clients has one row per WhatsApp number; a brand is listed once.
const oncePerBrand = (clients) => [...new Map(clients.map((c) => [c.id, c])).values()];

const Greeting = ({ user, children }) => (
  <PageHeader title={`${greeting()}, ${user?.name?.split(' ')[0] || 'there'}`} text={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}>{children}</PageHeader>
);

// Without a plan there are no numbers to load: the plan card takes their place.
export const Dashboard = () => {
  const { user } = useAuth();
  const { access } = usePlanAccess();
  if (!dashboardLocked(access)) return <Numbers />;
  return <Page><Greeting user={user} /><NoticesBox /><ApiUsageDashboardCard /><ChoosePlanCard /></Page>;
};

// The first page of a full workspace: today's numbers, the lead trend, recent
// payments and the hot leads to act on.
const Numbers = () => {
  const { user } = useAuth();
  const { access } = usePlanAccess();
  const navigate = useNavigate();
  const [range, setRange] = useState('30d');
  const [brand, setBrand] = useState('all');
  const [stats, setStats] = useState(null);
  const [sales, setSales] = useState(null);
  const [clients, setClients] = useState([]);
  const [payments, setPayments] = useState(null);
  const [paymentsFailed, setPaymentsFailed] = useState(false);
  const [error, setError] = useState('');
  const [doneKey, setDoneKey] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [leadId, setLeadId] = useState(null);
  const requestKey = `${range}|${brand}|${attempt}`;
  const loading = doneKey !== requestKey;

  const brandName = brand === 'all' ? undefined : clients.find((c) => String(c.id) === brand)?.name;
  const { leads: hotLeads, loading: hotLoading, refetch: refetchHot } = useLeads({ status: 'hot', brand: brandName });

  useEffect(() => {
    let active = true;
    api.getDashboardStats({ range, client_id: brand === 'all' ? undefined : brand })
      .then((data) => { if (active) { setStats(data); setError(''); } })
      .catch((err) => { if (active) setError(err.message || 'Please check your connection and try again.'); })
      .finally(() => { if (active) setDoneKey(requestKey); });
    return () => { active = false; };
  }, [range, brand, requestKey]);

  useEffect(() => {
    let active = true;
    api.getClients().then((d) => { if (active) setClients(oncePerBrand(d.clients || [])); }).catch(() => {});
    api.getSalesOSReports().then((d) => { if (active) setSales(d); }).catch(() => {});
    api.getPayments()
      .then((d) => { if (active) { setPayments(d.payments || []); setPaymentsFailed(false); } })
      .catch(() => { if (active) setPaymentsFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  const refresh = () => { setAttempt((n) => n + 1); refetchHot(); };
  const canReports = hasSection(mySections(user), 'reports') && !lockOf(access, 'reports');
  const trend = trendRows(stats);
  const sources = sourceRows(stats?.sources);
  const revenue = stats?.revenue_trend || [];
  const recent = (payments || []).slice(0, 5);

  return (
    <Page>
      <Greeting user={user}>
        {clients.length > 1 && (
          <Select value={brand} onValueChange={setBrand}>
            <SelectTrigger className="h-9 w-full bg-card sm:w-44" aria-label="Brand"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All brands</SelectItem>
              {clients.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <Segmented label="Period" value={range} onChange={setRange} options={RANGES} className="max-sm:flex-1" />
        <Button variant="outline" size="icon" className="flex-none! bg-card" onClick={refresh} disabled={loading} aria-label="Refresh" title="Refresh">
          <RefreshCw size={16} className={loading ? 'motion-safe:animate-spin' : ''} />
        </Button>
      </Greeting>

      <NoticesBox />
      <ApiUsageDashboardCard />

      {error && <ErrorCard title="Your numbers could not be loaded" error={error} onRetry={refresh} />}
      {!stats && !error && <><CardsSkeleton /><Skeleton className="h-80 rounded-2xl" /></>}
      {stats && !error && (
        <div className={`flex flex-col gap-5 transition-opacity duration-200 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          <KpiRow>
            <Kpi label="Leads today" value={num(stats.leads_today)} now={stats.leads_today} before={stats.leads_yesterday} than="yesterday" />
            <Kpi label="Converted today" value={num(stats.converted_today)} now={stats.converted_today} before={stats.converted_yesterday} than="yesterday" />
            <Kpi label="Hot leads" value={num(stats.hot_leads)} hint="Marked Hot now" />
            <Kpi label="Revenue this month" value={rupees(stats.revenue_month)} now={stats.revenue_month} before={stats.revenue_last_month} than="last month" />
            {sales && (
              <>
                <Kpi label="Revenue today" value={rupees(sales.revenueToday)} hint="All brands" />
                <Kpi label="Pending follow-ups" value={num(sales.pendingFollowups)} hint="All brands" />
                <Kpi label="SLA breaches" value={num(sales.slaBreaches)} hint="All brands" />
                <Kpi label="AI confidence" value={`${Math.round(sales.aiPerformance)}%`} hint="Average, all brands" />
              </>
            )}
          </KpiRow>

          <div className="grid gap-5 @min-[56rem]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Panel title="New leads by day" text={`Last ${RANGES.find(([key]) => key === range)[1]}`} action={<TrendLegend />}>
              <div className="p-4 pt-5 sm:px-6">{trend.some((row) => row.leads) ? <TrendChart rows={trend} /> : <Empty title="No new leads in this period" />}</div>
            </Panel>
            <Panel title="Where leads come from" text="All leads">
              <div className="p-5 sm:p-6">{sources.length ? <BarList rows={sources} /> : <Empty title="No leads yet" />}</div>
            </Panel>
          </div>

          <div className="grid gap-5 @min-[56rem]:grid-cols-2">
            <Panel title="Revenue" text="Payments received, last 6 months" action={canReports && <Link to="/reports" className={linkStyle}>Reports <ArrowRight size={15} /></Link>}>
              <div className="p-4 pt-5 sm:px-6">{revenue.some((row) => row.r) ? <RevenueChart rows={revenue} /> : <Empty title="No payments received yet" />}</div>
            </Panel>
            <Panel title="Lead stages" text="All leads">
              <div className="p-5 sm:p-6"><BarList rows={funnelRows(stats.funnel)} /></div>
            </Panel>
          </div>
        </div>
      )}

      <div className="grid gap-5 @min-[56rem]:grid-cols-2">
        <Panel title="Recent payments" text={brand === 'all' ? undefined : 'All brands'} className="overflow-hidden">
          {!payments && !paymentsFailed ? <TableSkeleton rows={4} /> : !payments ? (
            <Empty title="Payments could not be loaded"><Button size="sm" variant="outline" onClick={refresh}>Try again</Button></Empty>
          ) : !recent.length ? (
            <Empty icon={CreditCard} title="No payments yet" text="Payment links you send to leads show here." />
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {recent.map((p) => {
                const [variant, label] = PAYMENT_BADGE[p.status] || ['muted', p.status];
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => setLeadId(p.lead_id)} className={rowStyle}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{p.lead_name || 'No name'}</span>
                        <span className="block truncate text-xs text-muted-foreground">{p.description || 'Payment'}</span>
                      </span>
                      <span className="text-sm font-semibold tabular-nums">{rupees(p.amount)}</span>
                      <Badge variant={variant} className="capitalize">{label}</Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Hot leads" className="overflow-hidden" action={hotLeads.length > 0 && <Link to="/leads" className={linkStyle}>All leads <ArrowRight size={15} /></Link>}>
          {hotLoading && !hotLeads.length ? <TableSkeleton rows={4} /> : !hotLeads.length ? (
            <Empty icon={Flame} title="No hot leads right now" text="Leads marked Hot show here so your team can act first." />
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {hotLeads.slice(0, 5).map((lead) => (
                <li key={lead.id}>
                  <button type="button" onClick={() => setLeadId(lead.id)} className={rowStyle}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{lead.name || lead.phone || 'No name'}</span>
                      <span className="block truncate text-xs text-muted-foreground">{lead.interest || lead.brand_name || lead.phone}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">Score <strong className="text-sm text-slate-900 tabular-nums">{lead.score || 0}</strong></span>
                    <ChevronRight size={16} className="shrink-0 text-slate-400 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {leadId && <LeadActionsDrawer leadId={leadId} onClose={() => setLeadId(null)} onUpdate={refresh} navigate={navigate} />}
    </Page>
  );
};
