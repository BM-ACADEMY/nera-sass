/**
 * "Select leads" for a campaign: search by name or number, filter by stage or
 * label, tick people one by one (like adding people to a WhatsApp group).
 * Leads who cannot get a marketing message are shown but cannot be ticked.
 */
import { useEffect, useRef, useState } from 'react';
import { Search, X, Check } from 'lucide-react';
import { campaignsApi } from '../../services/campaignsApi.js';

// Selected and clickable things follow the panel's theme (src/theme); teal without one.
const C = { text: '#0f172a', muted: '#64748b', border: '#e2e8f0', accent: 'var(--brand-text, #0f766e)', accentDim: 'var(--brand-50, #ccfbf1)', surface: '#fff', soft: '#f8fafc', red: '#b91c1c' };

const CONSENT = {
  opted_in: { text: 'Agreed to offers', color: '#15803d' },
  none: { text: 'Not agreed to offers', color: '#b45309' },
  opted_out: { text: 'Asked to stop', color: C.red },
  invalid_phone: { text: 'No valid number', color: C.red },
};

const prettyPhone = (phone) => {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length === 12 && d.startsWith('91') ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : d ? `+${d}` : '';
};

export function LeadPicker({ clientId, statuses = [], labels = [], marketing, initial = [], onDone, onClose }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState({ status: '', labelId: '' });
  const [data, setData] = useState({ leads: [], total: 0, page: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(() => new Map(initial.map((l) => [l.id, l])));
  const timer = useRef(null);

  const load = async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const res = await campaignsApi.searchLeads({ clientId, q: q.trim(), status: filter.status, labelId: filter.labelId, page });
      setData((prev) => ({ ...res, leads: page > 1 ? [...prev.leads, ...res.leads] : res.leads }));
    } catch (err) {
      setError(err?.message || 'Could not load your leads.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => load(1), 250);
    return () => clearTimeout(timer.current);
  }, [q, filter.status, filter.labelId]);

  const canPick = (lead) => lead.consent === 'opted_in' || (!marketing && lead.consent === 'none');
  const toggle = (lead) => setPicked((prev) => {
    const next = new Map(prev);
    if (next.has(lead.id)) next.delete(lead.id); else if (canPick(lead)) next.set(lead.id, lead);
    return next;
  });
  const pickable = data.leads.filter(canPick);
  const allShownPicked = pickable.length > 0 && pickable.every((l) => picked.has(l.id));
  const toggleShown = () => setPicked((prev) => {
    const next = new Map(prev);
    if (allShownPicked) pickable.forEach((l) => next.delete(l.id)); else pickable.forEach((l) => next.set(l.id, l));
    return next;
  });

  const chip = (active) => ({
    padding: '5px 11px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer',
    border: `1px solid ${active ? C.accent : C.border}`, background: active ? C.accentDim : C.surface, color: active ? C.accent : C.text,
  });

  return (
    <div role="dialog" aria-label="Select leads" style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110, padding: 16 }}>
      <div style={{ background: C.surface, borderRadius: 14, width: '100%', maxWidth: 620, maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 50px rgba(15,23,42,.25)' }}>
        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: C.text }}>Select leads</h3>
            <p style={{ fontSize: 12, color: C.muted }}>{picked.size} selected</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} style={{ background: 'transparent', border: 'none', color: C.muted, padding: 4 }}><X size={18} /></button>
        </div>

        <div style={{ padding: '12px 20px', borderBottom: `1px solid ${C.border}` }}>
          <div style={{ position: 'relative' }}>
            <Search size={15} color={C.muted} style={{ position: 'absolute', left: 11, top: 11 }} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or number" style={{ width: '100%', border: `1px solid ${C.border}`, borderRadius: 8, padding: '9px 11px 9px 33px', fontSize: 13, outline: 'none' }} />
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            <button type="button" style={chip(!filter.status && !filter.labelId)} onClick={() => setFilter({ status: '', labelId: '' })}>All</button>
            {statuses.map((s) => (
              <button key={s.value} type="button" style={chip(filter.status === s.value)} onClick={() => setFilter({ status: s.value, labelId: '' })}>{s.label} {s.count}</button>
            ))}
            {labels.filter((l) => l.lead_count > 0).map((l) => (
              <button key={`l${l.id}`} type="button" style={chip(String(filter.labelId) === String(l.id))} onClick={() => setFilter({ status: '', labelId: l.id })}>🏷 {l.name} {l.lead_count}</button>
            ))}
          </div>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, padding: '4px 0' }}>
          {pickable.length > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 20px', fontSize: 13, color: C.accent, fontWeight: 600, cursor: 'pointer' }}>
              <input type="checkbox" checked={allShownPicked} onChange={toggleShown} /> Select all {pickable.length} shown
            </label>
          )}
          {data.leads.map((lead) => {
            const ok = canPick(lead);
            const on = picked.has(lead.id);
            const info = CONSENT[lead.consent] || CONSENT.none;
            return (
              <label key={lead.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 20px', cursor: ok || on ? 'pointer' : 'not-allowed', opacity: ok || on ? 1 : 0.5, background: on ? '#f0fdfa' : 'transparent' }}>
                <input type="checkbox" checked={on} disabled={!ok && !on} onChange={() => toggle(lead)} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lead.name || 'No name'}</span>
                  <span style={{ fontSize: 12, color: C.muted }}>{prettyPhone(lead.phone)}{lead.status ? ` · ${lead.status}` : ''}</span>
                </span>
                <span style={{ fontSize: 11, color: info.color, whiteSpace: 'nowrap' }}>{info.text}</span>
              </label>
            );
          })}
          {!loading && !data.leads.length && !error && <p style={{ padding: 20, textAlign: 'center', fontSize: 13, color: C.muted }}>No leads match. Try another name or number.</p>}
          {error && <p role="alert" style={{ padding: 20, fontSize: 13, color: C.red }}>{error}</p>}
          {loading && <p style={{ padding: 12, textAlign: 'center', fontSize: 12, color: C.muted }}>Loading…</p>}
          {!loading && data.leads.length < data.total && (
            <button type="button" onClick={() => load(data.page + 1)} style={{ display: 'block', margin: '8px auto', background: 'transparent', border: 'none', color: C.accent, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              Show more ({data.total - data.leads.length} left)
            </button>
          )}
        </div>

        {picked.size > 0 && (
          <div style={{ padding: '10px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 6, flexWrap: 'wrap', maxHeight: 92, overflowY: 'auto', background: C.soft }}>
            {[...picked.values()].map((lead) => (
              <span key={lead.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 999, padding: '3px 6px 3px 10px', fontSize: 12 }}>
                {lead.name || prettyPhone(lead.phone)}
                <button type="button" aria-label={`Remove ${lead.name || 'lead'}`} onClick={() => toggle(lead)} style={{ background: 'transparent', border: 'none', color: C.muted, padding: 0, display: 'flex' }}><X size={13} /></button>
              </span>
            ))}
          </div>
        )}

        <div style={{ padding: '14px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12, color: C.muted }}>{marketing ? 'Marketing: only people who agreed to offers can be picked.' : ''}</span>
          <button type="button" disabled={!picked.size} onClick={() => onDone([...picked.values()])} style={{ background: picked.size ? 'var(--brand-600, #0f766e)' : '#cbd5e1', border: 'none', color: 'var(--primary-foreground)', padding: '10px 18px', borderRadius: 8, fontSize: 13, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: picked.size ? 'pointer' : 'not-allowed' }}>
            <Check size={14} /> Done ({picked.size})
          </button>
        </div>
      </div>
    </div>
  );
}
