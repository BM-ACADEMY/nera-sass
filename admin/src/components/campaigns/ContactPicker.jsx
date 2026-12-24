/**
 * "Select contacts" for a campaign: search WhatsApp Chat contacts by name or
 * number, filter by label, tick people one by one. Contacts who cannot get a
 * marketing message are shown but cannot be ticked.
 */
import { useEffect, useRef, useState } from 'react';
import { LuCheck as Check, LuSearch as Search, LuX as X } from 'react-icons/lu';
import campaignsApi from './campaignsApi';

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

export function ContactPicker({ labels = [], marketing, initial = [], onDone, onClose }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [data, setData] = useState({ contacts: [], total: 0, page: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(() => new Map(initial.map((l) => [l.id, l])));
  const timer = useRef(null);

  const load = async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const res = await campaignsApi.searchContacts({ q: q.trim(), label: filter, page });
      setData((prev) => ({ ...res, contacts: page > 1 ? [...prev.contacts, ...res.contacts] : res.contacts }));
    } catch (err) {
      setError(err?.message || 'Could not load the contacts.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => load(1), 250);
    return () => clearTimeout(timer.current);
  }, [q, filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const canPick = (contact) => contact.consent === 'opted_in' || (!marketing && contact.consent === 'none');
  const toggle = (contact) => setPicked((prev) => {
    const next = new Map(prev);
    if (next.has(contact.id)) next.delete(contact.id); else if (canPick(contact)) next.set(contact.id, contact);
    return next;
  });
  const pickable = data.contacts.filter(canPick);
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
    <div role="dialog" aria-label="Select contacts" style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110, padding: 16 }}>
      <div style={{ background: C.surface, borderRadius: 14, width: '100%', maxWidth: 620, maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 50px rgba(15,23,42,.25)' }}>
        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: C.text }}>Select contacts</h3>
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
            <button type="button" style={chip(!filter)} onClick={() => setFilter('')}>All</button>
            {labels.map((l) => (
              <button key={l.name} type="button" style={chip(filter === l.name)} onClick={() => setFilter(l.name)}>🏷 {l.name} {l.count}</button>
            ))}
          </div>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, padding: '4px 0' }}>
          {pickable.length > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 20px', fontSize: 13, color: C.accent, fontWeight: 600, cursor: 'pointer' }}>
              <input type="checkbox" checked={allShownPicked} onChange={toggleShown} /> Select all {pickable.length} shown
            </label>
          )}
          {data.contacts.map((contact) => {
            const ok = canPick(contact);
            const on = picked.has(contact.id);
            const info = CONSENT[contact.consent] || CONSENT.none;
            return (
              <label key={contact.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 20px', cursor: ok || on ? 'pointer' : 'not-allowed', opacity: ok || on ? 1 : 0.5, background: on ? '#f0fdfa' : 'transparent' }}>
                <input type="checkbox" checked={on} disabled={!ok && !on} onChange={() => toggle(contact)} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{contact.name || 'No name'}</span>
                  <span style={{ fontSize: 12, color: C.muted }}>{prettyPhone(contact.phone)}</span>
                </span>
                <span style={{ fontSize: 11, color: info.color, whiteSpace: 'nowrap' }}>{info.text}</span>
              </label>
            );
          })}
          {!loading && !data.contacts.length && !error && <p style={{ padding: 20, textAlign: 'center', fontSize: 13, color: C.muted }}>No contacts match. Try another name or number.</p>}
          {error && <p role="alert" style={{ padding: 20, fontSize: 13, color: C.red }}>{error}</p>}
          {loading && <p style={{ padding: 12, textAlign: 'center', fontSize: 12, color: C.muted }}>Loading…</p>}
          {!loading && data.contacts.length < data.total && (
            <button type="button" onClick={() => load(data.page + 1)} style={{ display: 'block', margin: '8px auto', background: 'transparent', border: 'none', color: C.accent, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              Show more ({data.total - data.contacts.length} left)
            </button>
          )}
        </div>

        {picked.size > 0 && (
          <div style={{ padding: '10px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 6, flexWrap: 'wrap', maxHeight: 92, overflowY: 'auto', background: C.soft }}>
            {[...picked.values()].map((contact) => (
              <span key={contact.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 999, padding: '3px 6px 3px 10px', fontSize: 12 }}>
                {contact.name || prettyPhone(contact.phone)}
                <button type="button" aria-label={`Remove ${contact.name || 'contact'}`} onClick={() => toggle(contact)} style={{ background: 'transparent', border: 'none', color: C.muted, padding: 0, display: 'flex' }}><X size={13} /></button>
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
