/**
 * "What goes in {{n}}?" as a clear dropdown: grouped choices, each with an
 * example, and the uploaded file's own columns at the end.
 * options: [{ group, items: [{ value, label, hint, disabled }] }]
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

const C = { text: '#0f172a', muted: '#64748b', border: '#e2e8f0', accent: '#0f766e', accentDim: '#f0fdfa', surface: '#fff' };

export function ValuePicker({ value, options, onChange, label }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const current = options.flatMap((g) => g.items).find((item) => item.value === value);
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, background: C.surface, border: `1px solid ${open ? C.accent : C.border}`, borderRadius: 8, padding: '8px 10px', fontSize: 13, color: C.text, textAlign: 'left', cursor: 'pointer' }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{current?.label || 'Choose…'}</span>
        <ChevronDown size={15} color={C.muted} style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {open && (
        <div role="listbox" style={{ position: 'absolute', zIndex: 60, top: 'calc(100% + 4px)', left: 0, minWidth: '100%', width: 300, maxHeight: 340, overflowY: 'auto', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: '0 12px 30px rgba(15,23,42,.15)', padding: 6 }}>
          {options.filter((g) => g.items.length || g.note).map((g) => (
            <div key={g.group} style={{ marginBottom: 4 }}>
              <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: C.muted, padding: '6px 8px 4px' }}>{g.group}</p>
              {g.items.map((item) => {
                const on = item.value === value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="option"
                    aria-selected={on}
                    disabled={item.disabled}
                    onClick={() => { onChange(item.value); setOpen(false); }}
                    style={{ width: '100%', display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 8px', borderRadius: 7, border: 'none', background: on ? C.accentDim : 'transparent', textAlign: 'left', cursor: item.disabled ? 'not-allowed' : 'pointer', opacity: item.disabled ? 0.5 : 1 }}
                    onMouseEnter={(e) => { if (!on && !item.disabled) e.currentTarget.style.background = '#f8fafc'; }}
                    onMouseLeave={(e) => { if (!on) e.currentTarget.style.background = 'transparent'; }}
                  >
                    <span style={{ width: 14, flexShrink: 0, paddingTop: 2 }}>{on && <Check size={14} color={C.accent} />}</span>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: C.text }}>{item.label}</span>
                      {item.hint && <span style={{ display: 'block', fontSize: 11, color: C.muted, marginTop: 1 }}>{item.hint}</span>}
                    </span>
                  </button>
                );
              })}
              {g.note && <p style={{ fontSize: 11, color: C.muted, padding: '4px 8px 6px 30px' }}>{g.note}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
