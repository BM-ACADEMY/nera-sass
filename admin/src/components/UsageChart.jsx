import React, { useState } from 'react';
import { periods } from '../api/usageReport';

const colors = ['#5254dc','#12ab98','#f59e0b','#df6293','#0ea5e9','#975ae6'];
export const color = index => colors[index % colors.length];
export const number = value => value.toLocaleString('en-IN');

export function Toggle({ options, value, change, label }) {
  return <div role="group" aria-label={label} className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-medium">
    {Object.entries(options).map(([id, name]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => change(id)}
      className={'rounded-md px-3 py-1.5 transition ' + (id === value ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900')}>{name}</button>)}
  </div>;
}

export default function UsageChart({ data, days, money, scale }) {
  const [metric, setMetric] = useState('cost');
  const [hover, setHover] = useState(null);
  const [hidden, setHidden] = useState([]);
  const visible = row => !hidden.includes(row.name);
  const fmt = metric === 'cost' ? money : number;
  const buckets = periods(data, days).map(b => {
    const rows = b.rows.filter(visible);
    const missing = metric === 'cost' && rows.some(r => r.unknown);
    return { ...b, rows, missing, sum: missing ? 0 : rows.reduce((s,r) => s + r[metric],0) };
  });
  const max = Math.max(...buckets.map(b => b.sum),0);
  const raw = max * scale / 4;
  const unit = raw ? 10 ** Math.floor(Math.log10(raw)) : 1;
  const step = metric === 'cost' ? Math.ceil(raw / unit) * unit / scale : Math.ceil(max / 4);
  const focus = buckets[hover];
  const index = name => data.models.findIndex(r => r.name === name);
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Usage by model</h3>
      <Toggle label="Chart metric" options={{cost:'Est. spend', sent:'Replies',tokens:'Tokens'}} value={metric} change={setMetric} />
    </div>
    <div className="relative mt-4 mb-8 ml-20 h-52 text-[11px] text-slate-500">
      {[4,3,2,1,0].map(n => <div key={n} className="absolute inset-x-0 border-t border-dashed border-slate-200" style={{bottom:n*25+'%'}}>
        <span className="absolute right-full mr-3 -translate-y-1/2 whitespace-nowrap">{step || !n ? fmt(n*step) : ''}</span>
      </div>)}
      {!max && <div className="absolute inset-0 grid place-items-center"><span className="bg-white px-2">No recorded {metric === 'cost' ? 'spend' : metric === 'sent' ? 'replies' : 'tokens'} for this selection</span></div>}
      <div className="absolute inset-0 flex" onMouseLeave={() => setHover(null)}>
        {buckets.map((b,i) => <button type="button" key={b.period} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={() => setHover(i)}
          aria-label={b.period + ' ' + (b.missing ? 'Incomplete' : fmt(b.sum))}
          className="relative flex min-w-0 flex-1 flex-col-reverse items-center hover:bg-slate-100/60 focus-visible:outline-[color:var(--brand-text,var(--color-indigo-500))]">
          {b.missing ? <span className="text-amber-700">?</span> : b.rows.map(r => <span key={r.name} className="w-[76%] max-w-16 [&:last-of-type]:rounded-t-sm"
            style={{height:step ? r[metric]/(4*step)*100+'%' : 0,backgroundColor:color(index(r.name))}} />)}
          {i % Math.ceil(buckets.length / 6) === 0 && <small className={'absolute top-full text-[11px] mt-2 whitespace-nowrap '+(i % (2*Math.ceil(buckets.length/6)) ? 'hidden sm:inline' : '')}>{b.label}</small>}
        </button>)}
      </div>
      {focus && <div className="pointer-events-none absolute top-0 z-10 w-max max-w-[95%] rounded-xl bg-slate-900 p-3 text-xs text-white shadow-lg" style={hover < buckets.length/2 ? {right:0} : {left:0}}>
        <div className="flex justify-between gap-5 font-semibold"><span>{focus.period} IST</span><span>{focus.missing ? 'Incomplete' : fmt(focus.sum)}</span></div>
        {focus.rows.map(r => <div key={r.name} className="mt-2 flex justify-between gap-3"><span className="truncate">{r.name}</span><span>{metric === 'cost' && r.unknown ? '—' : fmt(r[metric])}</span></div>)}
      </div>}
    </div>
    <div className="flex flex-wrap justify-center gap-4 text-xs">
      {data.models.map((r,i) => <button key={r.name} aria-pressed={visible(r)} onClick={() => setHidden(visible(r) ? [...hidden,r.name] : hidden.filter(n => n !== r.name))}
        className={'flex items-center gap-2 '+(visible(r) ? '' : 'line-through opacity-50')}><span className="size-2.5 rounded-sm" style={{background:color(i)}} />{r.name}</button>)}
    </div>
  </>;
}
