import React, { useEffect, useState } from 'react';
import { FiRefreshCw, FiExternalLink } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import StatTile from './StatTile';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

const count = n => n.toLocaleString('en-IN');
const usd = n => n == null ? 'Unavailable' : n.toLocaleString('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6,
});
const date = (iso, time = false) => new Date(iso).toLocaleString('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
  ...(time && { hour: 'numeric', minute: '2-digit' }),
});
const status = { connected: 'Connected', denied: 'Access denied', unavailable: 'Unavailable', unconfigured: 'Not configured' };
const average = row => row.sent && !row.unknown ? usd(row.cost / row.sent) : '—';

function Breakdown({ rows, label }) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <h3 className="px-5 py-4 font-semibold">By {label}</h3>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
          <thead className="border-y bg-muted/50 text-xs text-muted-foreground">
            <tr><th className="px-5 py-3 text-left capitalize">{label}</th>
              {['Sent replies', 'Tokens', 'Est. spend', 'Est. / reply'].map(h => <th key={h} className="px-5">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row, i) => (
              <tr key={i} className="hover:bg-muted/30">
                <td className="px-5 py-3 text-left font-medium">{row.name}</td>
                <td className="px-5">{count(row.sent)}</td>
                <td className="px-5">{count(row.tokens)}</td>
                <td className="px-5">{row.unknown ? 'Incomplete' : usd(row.cost)}</td>
                <td className="px-5">{average(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default function OpenRouterUsage() {
  const [days, setDays] = useState(30);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    axiosClient.get('/admin/usages/openrouter', { params: { days }, signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setData(res.data); })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.response?.status === 403 ? 'Founder access required.' : 'Could not load usage. Please retry.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [days, refresh]);

  function reload(period) {
    setLoading(true);
    setError('');
    setData(null);
    setDays(period);
    setRefresh(n => n + 1);
  }

  const u = data?.usage;
  const total = data?.models.reduce((sum, row) => ({
    cost: sum.cost + row.cost, sent: sum.sent + row.sent, unknown: sum.unknown + row.unknown,
  }), { cost: 0, sent: 0, unknown: 0 });
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold">OpenRouter usage</h2>
            {u && <span className={'rounded-full px-2.5 py-1 text-xs font-medium ' + (u.status === 'connected' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900')}>{status[u.status]}</span>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Spend for the configured API key across all workloads. Balance covers the entire account.</p>
        </div>
        <div className="flex items-center gap-4">
          <a href="https://openrouter.ai/workspaces/default/activity" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary">OpenRouter activity <FiExternalLink /></a>
          <Button variant="outline" disabled={loading} onClick={() => reload(days)}><FiRefreshCw className={loading ? 'animate-spin' : ''} /> Refresh</Button>
        </div>
      </div>
      {loading && <div role="status" className="rounded-xl border p-8 text-center text-muted-foreground">Loading usage…</div>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {data && <>
        {u.balance != null && u.balance <= u.threshold && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Low account balance. {usd(u.balance)} remaining.</p>}
        {u.remaining != null && u.remaining <= u.threshold && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">API key spending limit nearly reached. {usd(u.remaining)} remaining.</p>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Account balance" value={usd(u.balance)} />
          <StatTile label="Today" value={usd(u.today)} />
          <StatTile label="This week" value={usd(u.week)} />
          <StatTile label="This month" value={usd(u.month)} />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
          <span>Lifetime key spend <b className="text-foreground">{usd(u.lifetime)}</b></span>
          {u.remaining != null && <span>Key limit remaining {usd(u.remaining)}</span>}
          {u.balance == null && <span>{u.creditsStatus === 'unconfigured' ? 'Balance requires a management key on the server.' : 'Account credits could not be verified.'}</span>}
          <span className="sm:ml-auto">Checked {date(data.now, true)} IST</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
          <div>
            <h2 className="text-lg font-semibold">Getnera AI replies</h2>
            <p className="text-sm text-muted-foreground">{date(data.from)} – {date(data.now)} IST · Estimates for sent AI Brain replies only. Failed and unsent attempts are excluded.</p>
          </div>
          <select aria-label="Reply reporting period" className="rounded-lg border bg-background px-3 py-2 text-sm" value={days} onChange={e => reload(Number(e.target.value))}>
            {[1, 7, 30, 90].map(n => <option key={n} value={n}>{n === 1 ? 'Today' : 'Last ' + n + ' days'}</option>)}
          </select>
        </div>
        {!data.models.length ? <Card className="p-6 text-center text-muted-foreground">No AI reply activity in this period.</Card> : <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatTile label="Sent replies" value={count(total.sent)} />
            <StatTile label="Estimated spend" value={total.unknown ? 'Incomplete' : usd(total.cost)} />
            <StatTile label="Est. cost per sent reply" value={average(total)} />
          </div>
          {!!total.unknown && <p className="text-sm text-amber-700">Cost data is missing for {count(total.unknown)} log entries. Affected averages are hidden.</p>}
          {!!data.inrPerUsd && !!total.sent && !total.unknown && <p className="text-sm text-muted-foreground">Approximately ₹{(total.cost * data.inrPerUsd / total.sent).toFixed(4)} per sent reply at the configured rate of ₹{data.inrPerUsd} per USD.</p>}
          <Breakdown label="model" rows={data.models} />
          <Breakdown label="workspace" rows={data.workspaces} />
        </>}
      </>}
    </section>
  );
}
