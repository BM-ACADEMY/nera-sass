import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, BookOpen, CalendarDays, ChevronRight, FileText, Info, KeyRound,
  Layers, MessageSquareText, RefreshCw, ShieldCheck, Smartphone, Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useBillingChanged } from '../../hooks/useBillingChanged.js';
import { api } from '../../services/api.js';
import { hasSection } from '../settings/teamPolicy.js';
import {
  canSeeDeveloper, dashboardUsage, monthLabel, STATUS_BADGE, STATUS_LABELS, TYPE_LABELS, when,
} from './developerPolicy.js';

const num = n => Number(n || 0).toLocaleString('en-IN');
const panel = 'min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-xs';
const linkStyle = 'inline-flex items-center gap-1 text-[13px] font-semibold text-[color:var(--brand-text,var(--color-teal-800))] hover:underline';
const progressColor = { ok: 'bg-teal-300', warn: 'bg-amber-300', error: 'bg-rose-300' };

function MessageBreakdown({ summary }) {
  const { used } = summary;
  const otpPercent = used.total ? 100 * used.otp / used.total : 0;
  const segments = [
    { label: 'OTPs', count: used.otp, percent: Math.round(otpPercent), color: 'bg-teal-600' },
    { label: 'Notifications', count: used.notification, percent: 100 - Math.round(otpPercent), color: 'bg-indigo-400' },
  ];
  return (
    <section className={panel + ' @container/usage flex flex-col gap-5 p-5 sm:p-6'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Messages sent</h3>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarDays size={14} /> {monthLabel(summary.month) || 'This month'}
        </span>
      </div>
      <div className="flex flex-1 flex-col items-center justify-evenly gap-3 @min-[21rem]/usage:flex-row @min-[21rem]/usage:gap-8">
        <div className="relative grid size-40 shrink-0 place-items-center">
          <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 -rotate-90 fill-none" strokeWidth="9">
            <circle cx="50" cy="50" r="44" className={used.total ? 'stroke-indigo-400' : 'stroke-slate-100'} />
            <circle cx="50" cy="50" r="44" className="stroke-teal-600" pathLength="100" strokeDasharray={`${otpPercent} 100`} />
          </svg>
          <div className="text-center">
            <div className={`font-bold tracking-tight tabular-nums ${used.total >= 100000 ? 'text-xl' : 'text-2xl'}`}>{num(used.total)}</div>
            <div className="text-xs text-muted-foreground">Total sent</div>
          </div>
        </div>
        <dl className="grid w-full grid-cols-2 gap-2 divide-border @min-[21rem]/usage:max-w-72 @min-[21rem]/usage:flex-1 @min-[21rem]/usage:grid-cols-1 @min-[21rem]/usage:gap-0 @min-[21rem]/usage:divide-y">
          {segments.map(({ label, count, percent, color }) => (
            <div key={label} className="flex flex-col gap-1 py-1 @min-[21rem]/usage:py-3">
              <dt className="flex items-center gap-2 text-[13px] text-slate-600">
                <span className={`size-2.5 rounded-full ${color}`} />{label}
              </dt>
              <dd className="flex flex-wrap items-baseline gap-x-2 tabular-nums @min-[21rem]/usage:pl-[18px]">
                <strong className="text-lg tracking-tight @min-[21rem]/usage:text-xl">{num(count)}</strong>
                {used.total > 0 && <span className="text-xs text-muted-foreground">{count && !percent ? '<1' : percent}%</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function PlanBalance({ summary }) {
  const { planName, planLeft, bar, freeOtpsLeft } = dashboardUsage(summary);
  return (
    <section className="relative isolate flex min-w-0 flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-linear-to-br from-[#064b4d] to-[#08736e] p-5 text-white shadow-xs sm:p-6">
      <div aria-hidden="true" className="absolute -top-48 -right-48 -z-10 size-96 rounded-full bg-[repeating-radial-gradient(circle,transparent_0_12px,#ffffff12_13px_14px)]" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold"><Layers size={18} /> {planName ? `${planName} plan` : 'API plan'}</h3>
        <Link to="/developer/usage" className="inline-flex items-center gap-1 text-[13px] font-medium hover:underline">
          Usage &amp; Plan <ArrowRight size={15} />
        </Link>
      </div>
      {bar ? (
        <>
          <div>
            <div className="text-4xl font-semibold tracking-tight tabular-nums">{num(planLeft)}</div>
            <div className="mt-1 text-sm text-teal-50">Messages left this month</div>
          </div>
          <div className="space-y-2">
            <div className="h-2 overflow-hidden rounded-full bg-black/20">
              <div className={`h-full rounded-full ${progressColor[bar.tone]}`} style={{ width: `${bar.percent}%`, minWidth: summary.used.total ? 3 : 0 }} />
            </div>
            <div className="flex justify-between gap-2 text-xs text-teal-50">
              <span>{bar.label}</span><span className="font-semibold">{summary.used.total && !bar.percent ? '<1' : bar.percent}%</span>
            </div>
          </div>
        </>
      ) : (
        <div className="my-auto">
          <div className="text-xl font-semibold">No API plan yet</div>
          <div className="mt-1 text-sm text-teal-50">Contact Getnera to choose a monthly message allowance.</div>
        </div>
      )}
      {freeOtpsLeft !== null && <div className="text-sm">{num(freeOtpsLeft)} free OTPs left</div>}
    </section>
  );
}

function RecentMessages({ messages }) {
  return (
    <section className={panel + ' flex flex-col'}>
      <div className="flex flex-wrap items-center justify-between gap-2 p-5 sm:px-6">
        <h3 className="font-semibold">Recent messages</h3>
        <Link to="/developer/delivery-log" className={linkStyle}>Delivery log <ArrowRight size={15} /></Link>
      </div>
      {!messages.length ? (
        <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 border-t border-border p-5 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-teal-50 text-teal-700"><MessageSquareText /></span>
          <strong className="text-sm font-semibold">No messages yet</strong>
          <p className="text-[13px] text-muted-foreground">Send your first OTP or notification to see its status here.</p>
          <Link to="/developer/docs" className={linkStyle}>Read the API docs <ArrowRight size={14} /></Link>
        </div>
      ) : (
        <table className="w-full text-left text-[13px]">
          <thead className="border-y border-border bg-slate-50 text-xs text-muted-foreground">
            <tr>
              <th className="py-2.5 pl-5 font-medium sm:pl-6">Type</th>
              <th className="hidden px-2 font-medium @min-[32rem]/recent:table-cell">Recipient</th>
              <th className="px-2 font-medium">Status</th>
              <th className="pr-5 text-right font-medium sm:pr-6">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {messages.map(message => (
              <tr key={message.id}>
                <td className="py-3.5 pl-5 sm:pl-6">
                  <div className="flex flex-wrap items-center gap-1.5 font-medium">
                    {message.type === 'otp' ? <ShieldCheck size={16} className="hidden text-teal-600 sm:block" /> : <MessageSquareText size={16} className="hidden text-indigo-500 sm:block" />}
                    {TYPE_LABELS[message.type] || message.type}
                    {message.test && <span className="text-xs text-muted-foreground">Test</span>}
                  </div>
                  <div className="text-xs text-muted-foreground @min-[32rem]/recent:hidden">{message.phone}</div>
                </td>
                <td className="hidden px-2 text-slate-600 tabular-nums @min-[32rem]/recent:table-cell">{message.phone}</td>
                <td className="px-2"><Badge variant={STATUS_BADGE[message.status] || 'muted'}>{STATUS_LABELS[message.status] || message.status}</Badge></td>
                <td className="pr-5 text-right text-xs text-muted-foreground tabular-nums sm:pr-6">{when(message.time)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function QuickLinks({ workspace }) {
  const links = [
    { to: '/developer/docs', icon: BookOpen, title: 'API Docs', text: 'Endpoints and code examples', color: 'bg-teal-50 text-teal-700' },
    { to: '/templates', icon: FileText, title: 'Templates', text: 'OTP and notification templates', color: 'bg-indigo-50 text-indigo-600', hidden: !hasSection(workspace.sections, 'templates') },
    { to: '/whatsapp', icon: Smartphone, title: 'WhatsApp Number', text: 'Manage your sending number', color: 'bg-emerald-50 text-emerald-700', hidden: !workspace.permissions?.manage_whatsapp },
    { to: '/team', icon: Users, title: 'Team', text: 'Manage workspace access', color: 'bg-amber-50 text-amber-700', hidden: !workspace.permissions?.view_team },
  ];
  return (
    <section className={panel}>
      <h3 className="px-5 pt-5 pb-2 font-semibold sm:px-6">Quick links</h3>
      <div className="divide-y divide-border px-5 sm:px-6">
        {links.filter(link => !link.hidden).map(({ to, icon: Icon, title, text, color }) => (
          <Link key={to} to={to} className="group flex items-center gap-3 py-4 hover:text-[color:var(--brand-text,var(--color-teal-800))]">
            <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${color}`}><Icon size={19} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{title}</span>
              <span className="block text-xs leading-5 text-muted-foreground">{text}</span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-slate-400 group-hover:text-[color:var(--brand-text,var(--color-teal-800))] motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
          </Link>
        ))}
      </div>
    </section>
  );
}

function LoadFailure({ label, retry }) {
  return (
    <div role="alert" className={panel + ' flex min-h-40 items-center justify-center gap-3 p-5 text-sm'}>
      Couldn’t load {label}.
      <Button size="sm" variant="outline" onClick={retry}>Retry</Button>
    </div>
  );
}

export default function ApiOnlyDashboard({ workspace }) {
  const canManage = canSeeDeveloper(workspace);
  const [summary, setSummary] = useState(null);
  const [log, setLog] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt(n => n + 1), []);
  const refresh = () => {
    setSummary(null);
    setLog(null);
    reload();
  };
  useBillingChanged(reload);

  useEffect(() => {
    if (!canManage) return;
    let active = true;
    api.getApiUsage()
      .then(data => { if (active) setSummary(data); })
      .catch(() => { if (active) setSummary({ failed: true }); });
    api.getApiMessages('?limit=5')
      .then(data => { if (active) setLog(data); })
      .catch(() => { if (active) setLog({ failed: true }); });
    return () => { active = false; };
  }, [attempt, canManage]);

  const enabled = summary?.enabled ?? workspace.tenant.messaging_api_enabled;
  const loading = !summary || !log;
  return (
    <div className="@container mx-auto w-full max-w-[86rem] p-4 sm:p-6 xl:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Messaging API</h2>
          <Badge variant={enabled ? 'success' : 'warning'} className="gap-1.5">
            <span className="size-1.5 rounded-full bg-current" />{enabled ? 'Enabled' : 'Disabled'}
          </Badge>
        </div>
        {canManage && enabled && (
          <div className="flex gap-2">
            <Button variant="outline" className="bg-white" onClick={refresh} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'motion-safe:animate-spin' : ''} /> Refresh
            </Button>
            <Button asChild className="bg-[color:var(--brand-600,#086561)] hover:bg-[color:var(--brand-hover,#064b4d)]">
              <Link to="/developer/api-keys"><KeyRound size={16} /> API Keys</Link>
            </Button>
          </div>
        )}
      </div>
      {!enabled && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Info className="mt-0.5 shrink-0" size={18} />
          <div>
            <div className="font-semibold">The Messaging API is switched off</div>
            <div className="mt-1">Getnera can enable it once your plan and WhatsApp number are ready.</div>
          </div>
        </div>
      )}
      <div className="grid gap-5 @min-[50rem]:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {canManage && enabled && (
          <>
            {!summary ? (
              <><Skeleton className="h-64 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></>
            ) : summary.failed ? (
              <div className="col-span-full"><LoadFailure label="API usage" retry={refresh} /></div>
            ) : (
              <><MessageBreakdown summary={summary} /><PlanBalance summary={summary} /></>
            )}
            <div className="@container/recent grid min-w-0">
              {!log ? <Skeleton className="h-96 rounded-2xl" /> : log.failed
                ? <LoadFailure label="recent messages" retry={refresh} />
                : <RecentMessages messages={log.messages} />}
            </div>
          </>
        )}
        <QuickLinks workspace={workspace} />
      </div>
    </div>
  );
}
