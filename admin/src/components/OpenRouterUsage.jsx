import React, { useEffect, useState } from 'react';
import { FiRefreshCw, FiExternalLink, FiDownload } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import { formatMoney, csvReport } from '../api/usageReport';
import UsageChart, { Toggle, color, number } from './UsageChart';
import StatTile from './StatTile';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

// Borderless loading state: a small dashboard drawing whose bars, line and coins move while usage loads.
function LoadingIllustration() {
  const bars = [[40, 70], [78, 45], [116, 90], [154, 60], [192, 105], [230, 80]];
  return (
    <div role="status" className="flex flex-col items-center py-10 text-center">
      <style>{`
        @keyframes orBar{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}
        @keyframes orDash{to{stroke-dashoffset:0}}
        @keyframes orFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
        @keyframes orPulse{0%,100%{opacity:.25}50%{opacity:.7}}
        .or-bar{transform-box:fill-box;transform-origin:bottom;animation:orBar 1.6s ease-in-out infinite}
        .or-line{stroke-dasharray:420;stroke-dashoffset:420;animation:orDash 2.4s ease-in-out infinite alternate}
        .or-float{animation:orFloat 2.2s ease-in-out infinite}
        .or-pulse{animation:orPulse 1.6s ease-in-out infinite}
        @media (prefers-reduced-motion:reduce){.or-bar,.or-line,.or-float,.or-pulse{animation:none;stroke-dashoffset:0}}
      `}</style>
      <svg viewBox="0 0 320 200" className="h-44 w-auto" aria-hidden="true">
        <defs>
          <linearGradient id="orBarG" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6366f1" /><stop offset="1" stopColor="#a5b4fc" />
          </linearGradient>
        </defs>
        <ellipse cx="160" cy="186" rx="130" ry="8" fill="#e2e8f0" />
        <rect x="20" y="20" width="260" height="160" rx="16" fill="#fff" />
        <rect x="20" y="20" width="260" height="30" rx="16" fill="#eef2ff" />
        <rect x="20" y="36" width="260" height="14" fill="#eef2ff" />
        <circle cx="38" cy="35" r="4" fill="#f87171" /><circle cx="52" cy="35" r="4" fill="#fbbf24" /><circle cx="66" cy="35" r="4" fill="#34d399" />
        <rect x="200" y="30" width="64" height="10" rx="5" fill="#c7d2fe" className="or-pulse" />
        {[80, 110, 140].map(y => <line key={y} x1="36" x2="264" y1={y} y2={y} stroke="#f1f5f9" strokeWidth="2" />)}
        {bars.map(([x, h], i) => (
          <rect key={x} x={x} y={170 - h} width="24" height={h} rx="5" fill="url(#orBarG)" className="or-bar" style={{ animationDelay: i * 0.15 + 's' }} />
        ))}
        <polyline points="52,120 90,135 128,95 166,115 204,70 242,92" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="or-line" />
        <g className="or-float">
          <circle cx="292" cy="70" r="18" fill="#fde68a" /><circle cx="292" cy="70" r="12" fill="#fbbf24" />
          <text x="292" y="75" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">$</text>
        </g>
        <g className="or-float" style={{ animationDelay: '.6s' }}>
          <circle cx="14" cy="120" r="12" fill="#bbf7d0" /><path d="M8 120l4 4 8-8" stroke="#059669" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </g>
      </svg>
      <p className="mt-4 text-sm font-medium text-slate-700">Fetching OpenRouter usage…</p>
      <p className="mt-1 text-xs text-muted-foreground">Balance, key budget and AI reply spend will appear here.</p>
    </div>
  );
}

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
    {loading && !data && <LoadingIllustration />}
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
    </>}
  </section>;
}
