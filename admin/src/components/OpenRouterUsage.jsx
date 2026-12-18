import React, { useEffect, useState } from 'react';
import { FiRefreshCw, FiExternalLink, FiDownload } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import { formatMoney, csvReport } from '../api/usageReport';
import UsageChart, { Toggle, color, number } from './UsageChart';
import StatTile from './StatTile';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

const date = (iso, time = false) => new Date(iso).toLocaleString('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
  ...(time && { hour: 'numeric', minute: '2-digit' }),
});
const status = { connected: 'Connected', denied: 'Access denied', unavailable: 'Unavailable', unconfigured: 'Not configured' };

function exportFile(data, days, currency) {
  const a = document.createElement('a');
  const blob = new Blob([csvReport(data, days, currency)], {type:'text/csv;charset=utf-8'});
  a.href = URL.createObjectURL(blob);
  a.download = 'getnera-openrouter-' + days + 'd-' + currency + '-' + data.now.slice(0,10) + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
}

function Breakdown({ data, money }) {
  const [group, setGroup] = useState('workspaces');
  return <Card className="gap-0 overflow-hidden py-0">
    <div className="flex flex-wrap items-center justify-between gap-2 p-5">
      <h3 className="font-semibold">Reply breakdown</h3>
      <Toggle label="Group by" options={{workspaces:'Workspace',models:'Model'}} value={group} change={setGroup}/>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
        <thead className="bg-slate-50 text-xs text-muted-foreground">
          <tr><th className="px-5 py-3 text-left">{group === 'models' ? 'Model' : 'Workspace'}</th>
            {['Sent replies','Tokens','Est. spend','Est. / reply'].map(h => <th key={h} className="px-5">{h}</th>)}
          </tr>
        </thead>
        <tbody>{data[group].map((row,i) => <tr key={i} className="border-t border-slate-100 hover:bg-slate-50">
          <td className="px-5 py-4 text-left font-medium"><span className="mr-2 inline-block size-2 rounded-full" style={{background:color(i)}}/>{row.name}</td>
          <td className="px-5">{number(row.sent)}</td><td className="px-5">{number(row.tokens)}</td>
          <td className="px-5">{row.unknown ? 'Incomplete' : money(row.cost)}</td>
          <td className="px-5">{row.unknown || !row.sent ? '—' : money(row.cost/row.sent)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </Card>;
}

const FEATURES = { assistant: 'Getnera AI', support_intake: 'Support ticket summaries' };
const PANELS = { client: 'Customer panel', admin: 'Admin panel' };

// Paid with the assistant's own key, so never part of the reply figures above.
function AssistantUsage({ rows, money }) {
  return <Card className="gap-0 overflow-hidden py-0">
    <div className="p-5">
      <h3 className="font-semibold">AI assistant</h3>
      <p className="text-xs text-muted-foreground">Its own OpenRouter key · Not included in the figures above</p>
    </div>
    {rows.length ? <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
        <thead className="bg-slate-50 text-xs text-muted-foreground">
          <tr><th className="px-5 py-3 text-left">Feature</th>
            {['Requests','Input tokens','Output tokens','Tokens / request','Spend'].map(h => <th key={h} className="px-5">{h}</th>)}
          </tr>
        </thead>
        <tbody>{rows.map(row => <tr key={row.feature + row.panel} className="border-t border-slate-100 hover:bg-slate-50">
          <td className="px-5 py-4 text-left font-medium">{FEATURES[row.feature] || row.feature} <span className="font-normal text-muted-foreground">{PANELS[row.panel]}</span></td>
          <td className="px-5">{number(row.requests)}</td><td className="px-5">{number(row.input_tokens)}</td><td className="px-5">{number(row.output_tokens)}</td>
          <td className="px-5">{number(Math.round((row.input_tokens + row.output_tokens) / row.requests))}</td>
          <td className="px-5">{row.unknown ? 'Incomplete' : money(row.cost)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="px-5 pb-5 text-sm text-muted-foreground">No assistant questions in this period.</p>}
  </Card>;
}

export default function OpenRouterUsage() {
  const [days, setDays] = useState(30);
  const [choice, setChoice] = useState('INR');
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (busy || controller.signal.aborted) return;
      busy = true;
      setLoading(true);
      try {
        const res = await axiosClient.get('/admin/usages/openrouter', { params: { days }, signal: controller.signal });
        if (controller.signal.aborted) return;
        setData(res.data);
        setError('');
      } catch (err) {
        if (controller.signal.aborted) return;
        const denied = [401,403].includes(err.response?.status);
        if (denied) setData(null);
        setError(denied ? 'Founder access required.' : 'Refresh failed. Check your connection and retry.');
      } finally {
        busy = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    const whenVisible = () => { if (!document.hidden) load(); };
    load();
    const timer = setInterval(whenVisible, 60000);
    document.addEventListener('visibilitychange', whenVisible);
    window.addEventListener('focus', whenVisible);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', whenVisible);
      window.removeEventListener('focus', whenVisible);
    };
  }, [days, refresh]);

  const u = data?.usage;
  const currency = data && !data.inrPerUsd ? 'USD' : choice;
  const money = n => formatMoney(n, currency, data.inrPerUsd);
  const total = data?.models.reduce((sum,r) => ({
    cost: sum.cost+r.cost, sent: sum.sent+r.sent, tokens: sum.tokens+r.tokens, unknown: sum.unknown+r.unknown,
  }), {cost:0,sent:0,tokens:0,unknown:0});
  const lowKey = u?.remaining != null && u.remaining <= (u.limit || 0) * 0.1;
  return <section className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold tracking-tight">OpenRouter status</h2>
          {u && <span className={'rounded-full px-2.5 py-1 text-xs font-medium ' + (!error && u.status === 'connected' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900')}>{error ? 'Stale data' : status[u.status]}</span>}
          <a href="https://openrouter.ai/workspaces/default/activity" target="_blank" rel="noreferrer" aria-label="Open OpenRouter activity" className="text-muted-foreground hover:text-primary"><FiExternalLink /></a>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">All workloads · Auto-refresh every minute{data && ' · Updated ' + date(data.now,true) + ' IST'}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {data?.inrPerUsd && <Toggle options={{INR:'₹ INR',USD:'$ USD'}} label="Currency" value={choice} change={setChoice}/>}
        <Button variant="outline" disabled={loading} onClick={() => setRefresh(n=>n+1)} aria-label="Refresh usage" title="Refresh usage"><FiRefreshCw className={loading ? 'animate-spin' : ''}/></Button>
        <Button disabled={!data} onClick={() => exportFile(data,days,currency)}><FiDownload/> Export CSV</Button>
      </div>
    </div>
    {error && <p role="alert" className="text-destructive">{error} {data && 'Showing the last successful update.'}</p>}
    {loading && !data && <div role="status" className="rounded-xl border p-8 text-center text-muted-foreground">Loading usage…</div>}
    {data && <>
      {u.balance != null && u.balance <= u.threshold && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Low account balance. {money(u.balance)} remaining.</p>}
      {lowKey && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">API key budget is low. {money(u.remaining)} remaining.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        <StatTile label="Account balance" value={u.balance == null ? 'Unavailable' : money(u.balance)} valueClassName="text-emerald-700" />
        <StatTile label={u.remaining != null ? 'Key budget left' : 'Lifetime spend'} value={money(u.remaining ?? u.lifetime)} valueClassName="text-indigo-600"/>
        <StatTile label="Today" value={money(u.today)} />
        <StatTile label="This week" value={money(u.week)} />
        <StatTile label="This month" value={money(u.month)} />
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
        {u.remaining != null && <span>Lifetime spend <b className="text-foreground">{money(u.lifetime)}</b></span>}
        {u.limit != null && <span>Key limit <b className="text-foreground">{money(u.limit)}</b></span>}
        {u.balance == null && <span>Account credits unavailable. Check credit access.</span>}
        <span>Balance covers all keys. Spend covers the Getnera key only.</span>
        <span className="sm:ml-auto">{data.inrPerUsd ? '₹' + data.inrPerUsd + ' / USD · ' + data.rateSource + (data.rateDate ? ' · ' + data.rateDate : '') : 'INR rate unavailable · Showing USD'}</span>
      </div>
      <Card className="gap-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-semibold">Getnera AI replies</h2>
            <p className="text-xs text-muted-foreground">{date(data.from)} – {date(data.now)} IST · Sent AI Brain replies only</p></div>
          <select aria-label="Reply reporting period" className="rounded-lg border border-slate-200 bg-background px-3 py-2 text-sm" value={days} onChange={e => {setData(null);setDays(Number(e.target.value));}}>
            {[1,7,30,90].map(n => <option key={n} value={n}>{n===1 ? 'Today' : 'Last '+n+' days'}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-4">
          {[['Sent replies',number(total.sent)],['Tokens',number(total.tokens)],['Est. spend',total.unknown ? 'Incomplete' : money(total.cost)],['Est. per reply',total.unknown || !total.sent ? '—' : money(total.cost/total.sent)]].map(([label,value]) =>
            <div key={label}><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-xl font-semibold tabular-nums">{value}</div></div>)}
        </div>
        {!!total.unknown && <p className="text-sm text-amber-700">Missing costs for {total.unknown} replies. Affected estimates are hidden.</p>}
        {data.models.length ? <UsageChart key={days} data={data} days={days} money={money} scale={currency === 'INR' ? data.inrPerUsd : 1}/> : <p className="p-6 text-center text-muted-foreground">No replies in this period.</p>}
      </Card>
      {!!data.models.length && <Breakdown data={data} money={money}/>}
      <AssistantUsage rows={data.assistant || []} money={money}/>
    </>}
  </section>;
}
