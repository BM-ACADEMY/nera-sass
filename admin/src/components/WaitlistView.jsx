import React, { useEffect, useState } from 'react';
import { FiRefreshCw } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

// #515: sign-ups from the getnera.in waitlist form, newest first. Read-only.
const SOURCE = { google: 'Google', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', friend: 'Friend / business', event: 'Event', other: 'Other' };
const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

const WaitlistView = () => {
  const [data, setData] = useState({ signups: [], total: 0 });
  const [state, setState] = useState('loading');
  const load = async () => {
    setState('loading');
    try { const r = await axiosClient.get('/admin/waitlist'); setData(r.data); setState('ok'); } catch { setState('error'); }
  };
  useEffect(() => { load(); }, []);

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Waitlist ({data.total})</h2>
          <p className="text-xs text-muted-foreground">From the form on getnera.in. Everyone here ticked the WhatsApp / phone / email consent box.</p>
        </div>
        <Button variant="outline" size="sm" onClick={load}><FiRefreshCw className="mr-1" /> Refresh</Button>
      </div>
      {state === 'error' && <p className="text-sm text-red-600">Could not load the waitlist.</p>}
      {state === 'ok' && data.signups.length === 0 && <p className="text-sm text-muted-foreground">No sign-ups yet.</p>}
      {data.signups.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs uppercase text-muted-foreground">
              <th className="py-2 pr-3">When</th><th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Business</th>
              <th className="py-2 pr-3">WhatsApp</th><th className="py-2 pr-3">Email</th><th className="py-2 pr-3">Source</th><th className="py-2">Opt-in</th>
            </tr></thead>
            <tbody>
              {data.signups.map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="py-2 pr-3 whitespace-nowrap">{when(s.created_at)}</td>
                  <td className="py-2 pr-3">{s.name}</td>
                  <td className="py-2 pr-3">{s.business}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">+{s.phone}</td>
                  <td className="py-2 pr-3">{s.email || '—'}</td>
                  <td className="py-2 pr-3">{SOURCE[s.source] || s.source}{s.source_detail ? ` · ${s.source_detail}` : ''}</td>
                  <td className="py-2 whitespace-nowrap" title={s.opt_in_text}>{s.opt_in ? `Yes, ${when(s.opt_in_at)}` : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
};

export default WaitlistView;
