import React, { useEffect, useMemo, useState } from 'react';
import { FiRefreshCw, FiDownload, FiMail, FiCheckCircle, FiUserPlus } from 'react-icons/fi';
import { FaWhatsapp } from 'react-icons/fa';
import axiosClient from '../api/axiosClient';
import { Button } from '@/components/ui/button';
import { Empty, ErrorCard, Figures, PageHeader, Panel, SearchBox, TableSkeleton } from './layout/PageKit';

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
  <span className={`inline-flex max-w-full max-md:max-w-[55%] max-md:shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${SOURCE_STYLE[source] || SOURCE_STYLE.other}`} title={detail || undefined}>
    <span className="truncate">{SOURCE[source] || source}{detail ? ` · ${detail}` : ''}</span>
  </span>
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
    <>
      <PageHeader title="Waitlist" text="Sign-ups from the form on getnera.in. Everyone here agreed to WhatsApp, phone and email contact.">
        <Button variant="outline" onClick={exportCsv} disabled={!rows.length}><FiDownload /> CSV</Button>
        <Button variant="outline" onClick={load} disabled={state === 'loading'}><FiRefreshCw className={state === 'loading' ? 'animate-spin' : ''} /> Refresh</Button>
      </PageHeader>

      {state === 'error' && !signups.length && <ErrorCard title="Could not load the waitlist" error="Check your connection and try again." onRetry={load} />}
      {state === 'error' && signups.length > 0 && <p role="alert" className="text-sm text-destructive">Refresh failed. Showing the last loaded list.</p>}

      {(state !== 'error' || signups.length > 0) && <>
      <Figures loading={state === 'loading' && !signups.length} rows={[
        { label: 'Total sign-ups', value: data.total ?? signups.length },
        { label: 'Last 7 days', value: lastWeek },
        { label: 'Top source', value: topSource ? (SOURCE[topSource[0]] || topSource[0]) : '—', hint: topSource ? `${topSource[1]} sign-up${topSource[1] === 1 ? '' : 's'}` : undefined },
        { label: 'Gave email', value: withEmail, hint: signups.length ? `${Math.round((withEmail / signups.length) * 100)}% of sign-ups` : undefined },
      ]} />
      {offers && <Figures className="max-sm:grid-cols-1" rows={[
        { label: 'OTP Starter, first month free', value: `${offers.otp.length} of ${offers.otpLimit}`, hint: 'In order of OTP waitlist sign-up' },
        { label: 'WhatsApp, six months prepaid', value: `${offers.whatsapp.length} of ${offers.whatsappLimit}`, hint: 'Only founder-confirmed prepayments count' },
      ]} />}

      <Panel className="overflow-hidden">
        {signups.length > 0 && (
          <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:px-6 lg:flex-row lg:items-center">
            <SearchBox value={q} onChange={setQ} label="Search name, business or number" />
            <div className="flex flex-wrap gap-1.5">
              {['all', ...Object.keys(SOURCE).filter((k) => counts[k])].map((k) => (
                <button key={k} type="button" onClick={() => setSource(k)}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-[13px] font-medium transition-colors ${source === k ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-border bg-card text-slate-600 hover:bg-muted'}`}>
                  {k === 'all' ? 'All' : SOURCE[k]} <span className="opacity-70">{k === 'all' ? signups.length : counts[k]}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {state === 'loading' && !signups.length && <TableSkeleton />}
        {state === 'ok' && signups.length === 0 && <Empty icon={FiUserPlus} title="No sign-ups yet" text="They appear here as soon as someone fills the form on getnera.in." />}
        {signups.length > 0 && rows.length === 0 && <Empty title="No sign-ups match this search" />}

        {rows.length > 0 && (
          <>
            {/* Phones: one card per sign-up */}
            <div className="divide-y divide-border md:hidden">
              {rows.map((s) => (
                <div key={s.id} className="px-5 py-4">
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
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="bg-slate-50"><tr className="text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium first:pl-6">Person</th><th className="px-4 py-2.5 font-medium first:pl-6">Contact</th>
                  <th className="px-4 py-2.5 font-medium first:pl-6">Source</th><th className="px-4 py-2.5 font-medium first:pl-6">Signed up</th><th className="px-4 py-2.5 font-medium first:pl-6">Consent</th>
                </tr></thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id} className="border-t border-border transition hover:bg-muted/30">
                      <td className="px-4 py-3 first:pl-6">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(s.name)}</div>
                          <div className="min-w-0"><div className="truncate font-medium">{s.name}</div><div className="truncate text-xs text-muted-foreground">{s.business}</div>{places(s)}</div>
                        </div>
                      </td>
                      <td className="px-4 py-3 first:pl-6">
                        <a href={`https://wa.me/${s.phone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 whitespace-nowrap text-green-700 hover:underline"><FaWhatsapp /> {prettyPhone(s.phone)}</a>
                        <div className="mt-0.5 text-xs text-muted-foreground">{s.email ? <a href={`mailto:${s.email}`} className="hover:underline">{s.email}</a> : 'No email'}</div>
                      </td>
                      <td className="px-4 py-3 first:pl-6"><SourceBadge source={s.source} detail={s.source_detail} /></td>
                      <td className="whitespace-nowrap px-4 py-3 first:pl-6 text-muted-foreground">{when(s.created_at)}</td>
                      <td className="px-4 py-3 first:pl-6" title={s.opt_in_text}>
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
      </Panel>
      </>}
    </>
  );
};

export default WaitlistView;
