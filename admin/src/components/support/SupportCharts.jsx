import React, { useCallback, useEffect, useState } from 'react';
import axiosClient from '../../api/axiosClient';
import { useLiveEvent } from '../../api/realtime';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { CHANNELS, RANGES } from './supportFormat';

const BUCKETS = { '0-1h': '0-1 hour', '1-4h': '1-4 hours', '4-24h': '4-24 hours', '>24h': 'Over 24 hours' };

function useStats(range) {
  const [state, setState] = useState({ range: null, data: null });
  const load = useCallback(async () => {
    let data = null;
    try {
      ({ data } = await axiosClient.get('/admin/support/stats', { params: { range } }));
    } catch {
      // shown as "could not be loaded"
    }
    setState({ range, data });
  }, [range]);
  useEffect(() => { load(); }, [load]);
  useLiveEvent('support:changed', load);
  return { data: state.data, loading: state.range !== range };
}

export const RangeSelect = ({ value, onChange, label }) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger className="w-36" aria-label={label}><SelectValue /></SelectTrigger>
    <SelectContent>{Object.entries(RANGES).map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent>
  </Select>
);

const Empty = ({ children }) => <p className="flex h-44 items-center justify-center text-center text-sm text-muted-foreground">{children}</p>;

// Share of answered tickets by how fast the first reply came.
const ReplyRate = ({ data }) => {
  if (!data.replied) return <Empty>No ticket from this period has a reply yet.</Empty>;
  return (
    <>
      <div className="flex flex-col gap-4">
        {data.reply_time.map((row) => (
          <div key={row.bucket} tabIndex={0} aria-label={`${BUCKETS[row.bucket]}: ${row.percent}%, ${row.count} tickets`} className="group relative grid grid-cols-[6.5rem_1fr_3rem] items-center gap-3 text-sm">
            <span className="text-muted-foreground">{BUCKETS[row.bucket]}</span>
            <span className="h-5 border-l border-slate-300"><span className="block h-full rounded-r bg-teal-600 bar-grow" style={{ width: `${row.percent}%` }} /></span>
            <span className="text-right font-medium tabular-nums">{row.percent}%</span>
            <span className="pointer-events-none absolute -top-7 left-28 z-10 hidden rounded-md bg-slate-900 px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block group-focus:block">{row.count} of {data.replied} answered tickets</span>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Time to first reply. {data.replied} of {data.total} tickets answered.</p>
    </>
  );
};

const point = (turn) => [90 + 80 * Math.sin(turn * 2 * Math.PI), 90 - 80 * Math.cos(turn * 2 * Math.PI)];

const ChannelPie = ({ data }) => {
  const [hover, setHover] = useState(null);
  if (!data.total) return <Empty>No tickets in this period.</Empty>;
  const percent = (count) => Math.round((count / data.total) * 100);
  let turn = 0;
  const rows = Object.entries(CHANNELS).map(([key, channel]) => {
    const count = data.channels.find((c) => c.channel === key)?.count || 0;
    const from = turn;
    turn += count / data.total;
    return { key, ...channel, count, from, to: turn };
  });
  const slices = rows.filter((r) => r.count);
  const enter = (key) => ({ onMouseEnter: () => setHover(key), onMouseLeave: () => setHover(null) });
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-5">
      <svg viewBox="0 0 180 180" className="size-44" role="img" aria-label={`Tickets by channel: ${rows.map((r) => `${r.label} ${r.count}`).join(', ')}`}>
        {slices.map((s) => {
          const look = { fill: s.color, opacity: hover && hover !== s.key ? 0.45 : 1, ...enter(s.key) };
          const tip = <title>{`${s.label}: ${s.count} (${percent(s.count)}%)`}</title>;
          if (slices.length === 1) return <circle key={s.key} cx="90" cy="90" r="80" {...look}>{tip}</circle>;
          const large = s.to - s.from > 0.5 ? 1 : 0;
          return <path key={s.key} d={`M90 90L${point(s.from).join(' ')}A80 80 0 ${large} 1 ${point(s.to).join(' ')}Z`} stroke="#fff" strokeWidth="2" {...look}>{tip}</path>;
        })}
      </svg>
      <ul className="flex min-w-44 flex-col gap-1 text-sm">
        {rows.map((r) => (
          <li key={r.key} {...enter(r.key)} className={`flex items-center gap-2 rounded-md px-2 py-1 ${hover === r.key ? 'bg-muted' : ''}`}>
            <span className="size-2.5 rounded-sm" style={{ background: r.color }} />{r.label}
            <span className="ml-auto pl-6 font-medium tabular-nums">{r.count}</span>
            <span className="w-10 text-right text-muted-foreground tabular-nums">{percent(r.count)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

// What became of the support chats that started in this period.
const BotStats = ({ data: { bot } }) => {
  if (!bot.chats) return <p className="text-sm text-muted-foreground">No bot chats in this period.</p>;
  const stats = [['Bot chats', bot.chats], ['Solved by bot', `${bot.solved_percent}%`], ['Passed to team', bot.handoffs], ['👍 Helpful', bot.up], ['👎 Not helpful', bot.down]];
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
      {stats.map(([label, value]) => (
        <div key={label} className="flex flex-col-reverse justify-end gap-0.5">
          <dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
};

const ChartCard = ({ title, chart: Chart, className = '' }) => {
  const [range, setRange] = useState('week');
  const { data, loading } = useStats(range);
  return (
    <Card className={`gap-5 p-5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{title}</h3>
        <RangeSelect value={range} onChange={setRange} label={`${title} period`} />
      </div>
      {loading && <Skeleton className="h-44 rounded-md" />}
      {!loading && !data && <p className="text-sm text-muted-foreground">These numbers could not be loaded. Refresh the page to try again.</p>}
      {!loading && data && <Chart data={data} />}
    </Card>
  );
};

const SupportCharts = () => (
  <div className="grid gap-5 lg:grid-cols-2">
    <ChartCard title="Time to first reply" chart={ReplyRate} />
    <ChartCard title="Tickets by channel" chart={ChannelPie} />
    <ChartCard title="Support chatbot" chart={BotStats} className="lg:col-span-2" />
  </div>
);

export default SupportCharts;
