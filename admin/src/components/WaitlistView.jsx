import React, { useEffect, useMemo, useState } from 'react';
import { FiRefreshCw, FiSearch, FiDownload, FiMail, FiCheckCircle } from 'react-icons/fi';
import { FaWhatsapp } from 'react-icons/fa';
import axiosClient from '../api/axiosClient';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

// #515: sign-ups from the getnera.in waitlist form, newest first.
const SOURCE = { google: 'Google', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', friend: 'Friend / business', event: 'Event', other: 'Other' };
const SOURCE_STYLE = {
  google: 'bg-blue-50 text-blue-700 ring-blue-200',
  instagram: 'bg-pink-50 text-pink-700 ring-pink-200',
  facebook: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  whatsapp: 'bg-green-50 text-green-700 ring-green-200',
  friend: 'bg-amber-50 text-amber-700 ring-amber-200',
  event: 'bg-purple-50 text-purple-700 ring-purple-200',
  other: 'bg-slate-100 text-slate-700 ring-slate-200',
};
const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const DAY = 24 * 60 * 60 * 1000;
const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';
const prettyPhone = (p = '') => (p.startsWith('91') && p.length === 12 ? `+91 ${p.slice(2, 7)} ${p.slice(7)}` : `+${p}`);
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

const SourceBadge = ({ source, detail }) => (
  <span className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${SOURCE_STYLE[source] || SOURCE_STYLE.other}`} title={detail || undefined}>
    <span className="truncate">{SOURCE[source] || source}{detail ? ` · ${detail}` : ''}</span>
  </span>
);

const Stat = ({ label, value, hint }) => (
  <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
    <div className="mt-1 text-2xl font-semibold">{value}</div>
    {hint && <div className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</div>}
  </div>
);

const WaitlistView = ({ canRecord }) => {
  const [data, setData] = useState({ signups: [], total: 0 });
  const [state, setState] = useState('loading');
  const [q, setQ] = useState('');
  const [source, setSource] = useState('all');
  const load = async () => {
    setState('loading');
    try { const r = await axiosClient.get('/admin/waitlist'); setData(r.data); setState('ok'); } catch { setState('error'); }
  };
  useEffect(() => { load(); }, []);

  const [busy, setBusy] = useState(false);
  const offers = data.offers;
  async function record(row) {
    if (!window.confirm('Confirm that ' + row.business + ' has prepaid six months for the WhatsApp launch offer. This permanently counts one place. It does not charge the customer.')) return;
    setBusy(true);
    try {
      await axiosClient.post('/admin/waitlist/' + row.id + '/whatsapp-prepaid', { confirmed: true });
    } catch (err) {
      window.alert(err.response?.data?.error || 'Could not confirm the place. Check the refreshed list.');
    } finally {
      await load();
      setBusy(false);
    }
  }
  const places = row => {
    if (!offers) return null;
    const position = offers.otp.indexOf(row.id);
    return <div className="flex flex-wrap items-center gap-2 text-xs">
      {row.otp_at && <span className="text-green-700">OTP Starter {position >= 0 ? ' #' + (position + 1) + ' free month' : ' waitlist'}</span>}
      {offers.whatsapp.includes(row.id) ? <span>WhatsApp prepaid</span> :
        canRecord && offers.whatsapp.length < offers.whatsappLimit && <button disabled={busy} className="text-brand-700 underline" onClick={() => record(row)}>Record WhatsApp prepayment</button>}
    </div>;
  };
  const signups = data.signups || [];
  const counts = useMemo(() => signups.reduce((acc, s) => ({ ...acc, [s.source]: (acc[s.source] || 0) + 1 }), {}), [signups]);
  const topSource = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const lastWeek = signups.filter((s) => Date.now() - new Date(s.created_at).getTime() < 7 * DAY).length;
  const withEmail = signups.filter((s) => s.email).length;

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return signups.filter((s) => (source === 'all' || s.source === source)
      && (!needle || [s.name, s.business, s.phone, s.email, s.source_detail].some((v) => String(v || '').toLowerCase().includes(needle))));
  }, [signups, q, source]);

  const exportCsv = () => {
    const head = ['When', 'Name', 'Business', 'WhatsApp', 'Email', 'Source', 'Source detail', 'Opt-in at'];
    const body = rows.map((s) => [when(s.created_at), s.name, s.business, `+${s.phone}`, s.email, SOURCE[s.source] || s.source, s.source_detail, when(s.opt_in_at)].map(csvCell).join(','));
    const url = URL.createObjectURL(new Blob([[head.map(csvCell).join(','), ...body].join('\n')], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `getnera-waitlist-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total sign-ups" value={data.total ?? signups.length} />
        <Stat label="Last 7 days" value={lastWeek} />
        <Stat label="Top source" value={topSource ? (SOURCE[topSource[0]] || topSource[0]) : '—'} hint={topSource ? `${topSource[1]} sign-up${topSource[1] === 1 ? '' : 's'}` : undefined} />
        <Stat label="Gave email" value={withEmail} hint={signups.length ? `${Math.round((withEmail / signups.length) * 100)}% of sign-ups` : undefined} />
      </div>

      {offers && <div className="grid gap-3 sm:grid-cols-2">
        <Stat label="OTP Starter - first month free" value={offers.otp.length + ' / ' + offers.otpLimit} hint="Ordered by OTP waitlist sign-up" />
        <Stat label="WhatsApp - six months prepaid" value={offers.whatsapp.length + ' / ' + offers.whatsappLimit} hint="Only founder-confirmed prepayments count" />
      </div>}
      <Card className="p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">Waitlist</h2>
            <p className="text-xs text-muted-foreground">From the form on getnera.in. Everyone here ticked the WhatsApp / phone / email consent box.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!rows.length}><FiDownload className="mr-1" /> CSV</Button>
            <Button variant="outline" size="sm" onClick={load} disabled={state === 'loading'}><FiRefreshCw className={`mr-1 ${state === 'loading' ? 'animate-spin' : ''}`} /> Refresh</Button>
          </div>
        </div>

        {signups.length > 0 && (
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative md:w-72">
              <FiSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, business, number…" className="pl-9" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['all', ...Object.keys(SOURCE).filter((k) => counts[k])].map((k) => (
                <button key={k} type="button" onClick={() => setSource(k)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${source === k ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted'}`}>
                  {k === 'all' ? 'All' : SOURCE[k]} <span className="opacity-70">{k === 'all' ? signups.length : counts[k]}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {state === 'loading' && !signups.length && <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>}
        {state === 'error' && <p className="text-sm text-red-600">Could not load the waitlist. Try Refresh.</p>}
        {state === 'ok' && signups.length === 0 && (
          <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">No sign-ups yet. They appear here as soon as someone fills the form on getnera.in.</div>
        )}
        {signups.length > 0 && rows.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No sign-ups match this search.</p>}

        {rows.length > 0 && (
          <>
            {/* Phones: one card per sign-up */}
            <div className="space-y-2 md:hidden">
              {rows.map((s) => (
                <div key={s.id} className="rounded-lg border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{s.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{s.business}</div>{places(s)}
                    </div>
                    <SourceBadge source={s.source} detail={s.source_detail} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <a href={`https://wa.me/${s.phone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-green-700 hover:underline"><FaWhatsapp /> {prettyPhone(s.phone)}</a>
                    {s.email && <a href={`mailto:${s.email}`} className="inline-flex items-center gap-1 text-muted-foreground hover:underline"><FiMail /> {s.email}</a>}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">{when(s.created_at)}</div>
                </div>
              ))}
            </div>

            {/* Wider screens: table */}
            <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
              <table className="w-full text-sm">
                <thead className="bg-muted/50"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5 font-medium">Person</th><th className="px-3 py-2.5 font-medium">Contact</th>
                  <th className="px-3 py-2.5 font-medium">Source</th><th className="px-3 py-2.5 font-medium">Signed up</th><th className="px-3 py-2.5 font-medium">Consent</th>
                </tr></thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id} className="border-t border-border transition hover:bg-muted/30">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(s.name)}</div>
                          <div className="min-w-0"><div className="truncate font-medium">{s.name}</div><div className="truncate text-xs text-muted-foreground">{s.business}</div>{places(s)}</div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <a href={`https://wa.me/${s.phone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 whitespace-nowrap text-green-700 hover:underline"><FaWhatsapp /> {prettyPhone(s.phone)}</a>
                        <div className="mt-0.5 text-xs text-muted-foreground">{s.email ? <a href={`mailto:${s.email}`} className="hover:underline">{s.email}</a> : 'No email'}</div>
                      </td>
                      <td className="px-3 py-3"><SourceBadge source={s.source} detail={s.source_detail} /></td>
                      <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{when(s.created_at)}</td>
                      <td className="px-3 py-3" title={s.opt_in_text}>
                        {s.opt_in
                          ? <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700"><FiCheckCircle /> Opted in</span>
                          : <span className="text-xs text-muted-foreground">No</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
};

export default WaitlistView;
