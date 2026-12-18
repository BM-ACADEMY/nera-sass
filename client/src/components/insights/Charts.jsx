import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { CONVERTED_COLOR, LEADS_COLOR, change, num, rupees, shortRupees } from './format.js';
import { cn } from '@/lib/utils';

// Charts and number cards shared by the Dashboard and Reports.

const AXIS = { tick: { fill: '#64748b', fontSize: 12 }, axisLine: false, tickLine: false };
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One number; `than` adds how it compares with the period before. */
export function Kpi({ label, value, now, before, than, hint }) {
  const diff = than ? change(now, before) : null;
  const Arrow = diff?.up ? ArrowUpRight : ArrowDownRight;
  let note = hint;
  if (than) note = !diff ? `${than.charAt(0).toUpperCase()}${than.slice(1)}: 0` : diff.flat ? `Same as ${than}` : `vs ${than}`;
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-card p-4 sm:p-5">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tracking-tight break-words text-slate-900 tabular-nums">{value}</dd>
      <dd className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
        {diff && !diff.flat && (
          <span className={cn('inline-flex items-center gap-0.5 font-semibold', diff.up ? 'text-green-700' : 'text-red-700')}><Arrow size={14} />{diff.percent}%</span>
        )}
        {note}
      </dd>
    </div>
  );
}

/** Number cards in one panel, split by hairlines: 2 in a row on phones, 4 on wide pages. */
export const KpiRow = ({ children }) => (
  <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border shadow-xs @min-[52rem]:grid-cols-4">{children}</dl>
);

function TooltipBox({ active, payload, label, format = num }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 text-muted-foreground">{label}</div>
      {payload.map((item) => (
        <div key={item.dataKey} className="flex items-center gap-2 py-0.5 text-slate-700">
          <span className="h-0.5 w-3 rounded-full" style={{ background: item.color }} />
          <strong className="text-slate-900 tabular-nums">{format(item.value)}</strong>{item.name}
        </div>
      ))}
    </div>
  );
}

export const TrendLegend = () => (
  <ul className="flex gap-4 text-xs text-slate-600">
    {[['New leads', LEADS_COLOR], ['Converted', CONVERTED_COLOR]].map(([label, color]) => (
      <li key={label} className="flex items-center gap-1.5"><span className="h-0.5 w-3.5 rounded-full" style={{ background: color }} />{label}</li>
    ))}
  </ul>
);

const line = (key, name, color) => (
  <Area isAnimationActive={!still} type="monotone" dataKey={key} name={name} stroke={color} strokeWidth={2} fill={color} fillOpacity={0.1} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
);

/** New leads a day, and how many of them are converted by now. */
export const TrendChart = ({ rows, height = 260 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <AreaChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
      <CartesianGrid vertical={false} stroke="#eef2f6" />
      <XAxis dataKey="day" {...AXIS} minTickGap={28} tickMargin={8} />
      <YAxis {...AXIS} allowDecimals={false} width={48} />
      <Tooltip content={<TooltipBox />} cursor={{ stroke: '#cbd5e1' }} />
      {line('leads', 'New leads', LEADS_COLOR)}
      {line('converted', 'Converted', CONVERTED_COLOR)}
    </AreaChart>
  </ResponsiveContainer>
);

/** `rows`: the server's revenue_trend, [{ m: label, r: rupees }]. */
export const RevenueChart = ({ rows, height = 240 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <BarChart data={rows} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
      <CartesianGrid vertical={false} stroke="#eef2f6" />
      <XAxis dataKey="m" {...AXIS} minTickGap={8} tickMargin={8} />
      <YAxis {...AXIS} tickFormatter={shortRupees} width={56} />
      <Tooltip content={<TooltipBox format={rupees} />} cursor={{ fill: '#f1f5f9' }} />
      <Bar isAnimationActive={!still} dataKey="r" name="received" fill={LEADS_COLOR} radius={[4, 4, 0, 0]} maxBarSize={24} />
    </BarChart>
  </ResponsiveContainer>
);

/** Labelled bars: the lead stages, or where leads come from. */
export const BarList = ({ rows }) => (
  <ul className="flex flex-col gap-4">
    {rows.map(({ label, value, percent }) => (
      <li key={label}>
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
          <span className="min-w-0 truncate text-slate-700">{label}</span>
          <span className="shrink-0 tabular-nums">
            <strong className="font-semibold text-slate-900">{num(value)}</strong>
            <span className="inline-block w-11 text-right text-muted-foreground">{percent}%</span>
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="bar-grow h-full rounded-full bg-teal-600" style={{ width: `${percent}%` }} /></div>
      </li>
    ))}
  </ul>
);
