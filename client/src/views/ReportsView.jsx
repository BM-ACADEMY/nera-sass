import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';
import { api } from '../services/api.js';
import { CardsSkeleton, Empty, ErrorCard, Page, PageHeader, Panel, Segmented } from '../components/layout/PageKit.jsx';
import { BarList, Kpi, KpiRow, RevenueChart, TrendChart, TrendLegend } from '../components/insights/Charts.jsx';
import { funnelRows, isoDay, lastDays, num, rupees, share, sourceRows, trendRows } from '../components/insights/format.js';
import { exportPdf } from '../components/insights/exportPdf.js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const PERIODS = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['custom', 'Custom']];
const dateText = (day) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'medium' });

// Reports: one period for the whole page. Every period, the 7/30/90 day ones
// too, is asked for as from/to, so all numbers and charts cover the same days
// and compare with the same number of days before.
export const ReportsView = () => {
  const [period, setPeriod] = useState('30');
  const [range, setRange] = useState(() => lastDays(30));
  const [draft, setDraft] = useState(range);
  const [report, setReport] = useState(null); // { stats, range }
  const [clients, setClients] = useState([]);
  const [error, setError] = useState('');
  const [doneKey, setDoneKey] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const content = useRef(null);
  // Loading while the answer for the current days and retry is out.
  const requestKey = `${range.from}|${range.to}|${attempt}`;
  const loading = doneKey !== requestKey;

  useEffect(() => {
    let active = true;
    api.getDashboardStats({ range: 'custom', ...range })
      .then((stats) => { if (active) { setReport({ stats, range }); setError(''); } })
      .catch((err) => { if (active) setError(err.message || 'Please check your connection and try again.'); })
      .finally(() => { if (active) setDoneKey(requestKey); });
    return () => { active = false; };
  }, [range, requestKey]);
  // All-time leads and conversions of each brand.
  useEffect(() => { api.getClients().then((d) => setClients(d.clients || [])).catch(() => {}); }, [attempt]);

  const choose = (value) => {
    setPeriod(value);
    if (value === 'custom') setDraft(range);
    else setRange(lastDays(Number(value)));
  };
  const badRange = !draft.from || !draft.to || draft.from > draft.to;

  const download = async () => {
    setExporting(true);
    try {
      await exportPdf(content.current, `Getnera-report-${report.range.from}-to-${report.range.to}.pdf`);
    } catch (err) {
      console.error('Report PDF failed', err);
      toast.error('Could not create the PDF. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Page>
      <PageHeader title="Reports & Analytics" text="Leads, conversions and revenue for the days you choose.">
        <Segmented label="Period" value={period} onChange={choose} options={PERIODS} className="max-sm:w-full max-sm:[&_button]:px-1" />
        <Button onClick={download} disabled={!report || Boolean(error) || loading || exporting}>{exporting ? <Spinner /> : <Download size={16} />} {exporting ? 'Creating PDF' : 'Export PDF'}</Button>
      </PageHeader>

      {period === 'custom' && (
        <form className="page-enter flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs" onSubmit={(e) => { e.preventDefault(); if (!badRange) setRange(draft); }}>
          {[['from', 'From'], ['to', 'To']].map(([key, label]) => (
            <div key={key} className="flex min-w-32 flex-1 flex-col gap-1.5 sm:flex-none">
              <Label htmlFor={`report-${key}`} className="text-[13px]">{label}</Label>
              <Input id={`report-${key}`} type="date" value={draft[key]} max={key === 'from' ? draft.to : isoDay(new Date())} min={key === 'to' ? draft.from : undefined} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} />
            </div>
          ))}
          <Button type="submit" variant="outline" disabled={badRange || loading} className="max-sm:w-full">Show report</Button>
        </form>
      )}

      {error && <ErrorCard title="The report could not be loaded" error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {!report && !error && (
        <>
          <CardsSkeleton />
          <Skeleton className="h-80 rounded-2xl" />
          <CardsSkeleton count={2} className="md:grid-cols-2" height="h-64" />
        </>
      )}
      {report && !error && (
        <div ref={content} aria-busy={loading} className={`@container transition-opacity duration-200 ${loading ? 'opacity-60' : ''}`}>
          <Report {...report} clients={clients} />
        </div>
      )}
    </Page>
  );
};

function Report({ stats, range, clients }) {
  const trend = trendRows(stats);
  const sources = sourceRows(stats.sources);
  const revenue = stats.revenue_trend || [];
  const { total = 0, contacted = 0, converted = 0 } = stats.funnel || {};
  const brands = (stats.brands || []).map((brand) => {
    const all = clients.find((c) => c.id === brand.id);
    return { ...brand, all: Number(all?.lead_count) || 0, converted: Number(all?.converted_count) || 0 };
  });
  const than = 'period before';

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm font-medium text-slate-700">{dateText(range.from)} to {dateText(range.to)}</p>
      <KpiRow>
        <Kpi label="New leads" value={num(stats.leads_today)} now={stats.leads_today} before={stats.leads_yesterday} than={than} />
        <Kpi label="Converted" value={num(stats.converted_today)} now={stats.converted_today} before={stats.converted_yesterday} than={than} />
        <Kpi label="Revenue" value={rupees(stats.revenue_month)} now={stats.revenue_month} before={stats.revenue_last_month} than={than} />
        <Kpi label="Conversion rate" value={`${share(converted, total)}%`} hint="Of the new leads" />
      </KpiRow>

      <Panel title="New leads by day" text="Converted: leads of that day that are customers now" action={<TrendLegend />}>
        <div className="p-4 pt-5 sm:px-6">
          {total > 0 ? <TrendChart rows={trend} height={300} /> : <Empty title="No new leads in this period" text="Choose a longer period to see more." />}
        </div>
        {total > 0 && (
          <details data-no-pdf className="border-t border-border px-5 py-3 text-[13px] sm:px-6">
            <summary className="w-fit cursor-pointer font-medium text-[color:var(--brand-text,var(--color-teal-800))]">Show as a table</summary>
            <div className="mt-3 max-h-64 overflow-y-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Day</TableHead><TableHead className="text-right">New leads</TableHead><TableHead className="text-right">Converted</TableHead></TableRow></TableHeader>
                <TableBody>
                  {trend.map((row) => (
                    <TableRow key={row.day}><TableCell className="py-2">{row.day}</TableCell><TableCell className="py-2 text-right tabular-nums">{row.leads}</TableCell><TableCell className="py-2 text-right tabular-nums">{row.converted}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </details>
        )}
      </Panel>

      <div className="grid gap-5 @min-[48rem]:grid-cols-2">
        <Panel title="Lead stages" text="How far the new leads have come">
          <div className="p-5 sm:p-6">{total > 0 ? <BarList rows={funnelRows(stats.funnel)} /> : <Empty title="No leads to show" />}</div>
          {contacted > 0 && <p className="mt-auto! border-t border-border px-5 py-3 text-[13px] text-muted-foreground sm:px-6"><strong className="text-slate-900">{share(converted, contacted)}%</strong> of contacted leads converted</p>}
        </Panel>
        <Panel title="Where leads come from" text="New leads by source">
          <div className="p-5 sm:p-6">{sources.length ? <BarList rows={sources} /> : <Empty title="No leads to show" />}</div>
        </Panel>
      </div>

      <Panel title="Revenue by day" text="Payments received">
        <div className="p-4 pt-5 sm:px-6">{revenue.some((row) => row.r) ? <RevenueChart rows={revenue} /> : <Empty title="No payments in this period" />}</div>
      </Panel>

      {brands.length > 0 && (
        <Panel title="Brands" text="New leads in this period, next to all-time results" className="overflow-hidden">
          <div className="mt-4 border-t border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sm:pl-6">Brand</TableHead>
                  <TableHead className="text-right">New leads</TableHead>
                  <TableHead className="text-right">All leads</TableHead>
                  <TableHead className="text-right">Converted</TableHead>
                  <TableHead className="text-right sm:pr-6">Conversion rate</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {brands.map((brand) => (
                  <TableRow key={brand.id} className="tabular-nums">
                    <TableCell className="min-w-32 font-medium sm:pl-6">{brand.name}</TableCell>
                    <TableCell className="text-right font-semibold">{num(brand.lead_count)}</TableCell>
                    <TableCell className="text-right">{num(brand.all)}</TableCell>
                    <TableCell className="text-right">{num(brand.converted)}</TableCell>
                    <TableCell className="text-right sm:pr-6">{share(brand.converted, brand.all)}%</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Panel>
      )}
    </div>
  );
}
