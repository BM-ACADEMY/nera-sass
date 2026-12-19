/**
 * The campaign page dropdown. Looks like the app's shadcn Select
 * (components/ui/select.jsx, as on the Leads page) and adds what that one
 * lacks: groups, a hint line under each choice and optional search.
 * options: [{ group, note?, items: [{ value, label, hint, disabled }] }]
 */
import { useEffect, useRef, useState } from 'react';
import { FiChevronDown, FiCheck, FiSearch } from 'react-icons/fi';
import { cn } from '@/lib/utils';

export function ValuePicker({ value, options, onChange, label, placeholder = 'Choose…', searchable = false, fullWidth = false, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const box = useRef(null);
  useEffect(() => { if (!open) setQuery(''); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const current = options.flatMap((g) => g.items).find((item) => String(item.value) === String(value));
  const q = query.trim().toLowerCase();
  const shown = q ? options.map((g) => ({ ...g, note: '', items: g.items.filter((i) => `${i.label} ${i.hint || ''}`.toLowerCase().includes(q)) })) : options;

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-white px-3 py-2 text-sm whitespace-nowrap shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50',
          open && 'border-ring ring-[3px] ring-ring/20',
        )}
      >
        <span className={cn('truncate', !current && 'text-muted-foreground')}>{current?.label || placeholder}</span>
        <FiChevronDown className={cn('size-4 shrink-0 opacity-50 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div
          role="listbox"
          className={cn(
            'absolute top-[calc(100%+4px)] left-0 z-50 max-h-80 min-w-full overflow-x-hidden overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md',
            fullWidth ? 'w-full' : 'w-72',
          )}
        >
          {searchable && (
            <div className="relative mb-1 border-b border-border px-1 pb-1">
              <FiSearch className="absolute top-2.5 left-3 size-3.5 opacity-50" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                className="h-8 w-full rounded-sm bg-transparent pr-2 pl-7 text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
          )}
          {q && !shown.some((g) => g.items.length) && <p className="px-2 py-1.5 text-sm text-muted-foreground">Nothing matches.</p>}
          {shown.filter((g) => g.items.length || g.note).map((g, gi) => (
            <div key={g.group || gi} className={cn(gi > 0 && g.group && 'mt-1 border-t border-border pt-1')}>
              {g.group && <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{g.group}</p>}
              {g.items.map((item) => {
                const on = String(item.value) === String(value);
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="option"
                    aria-selected={on}
                    disabled={item.disabled}
                    onClick={() => { onChange(item.value); setOpen(false); }}
                    className="relative flex w-full cursor-pointer flex-col items-start rounded-sm py-1.5 pr-8 pl-2 text-left text-sm outline-none select-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-50"
                  >
                    <span className="absolute top-2 right-2 flex size-3.5 items-center justify-center">{on && <FiCheck className="size-4" />}</span>
                    <span className="truncate">{item.label}</span>
                    {item.hint && <span className="mt-0.5 text-xs text-muted-foreground">{item.hint}</span>}
                  </button>
                );
              })}
              {g.note && <p className="px-2 py-1.5 text-xs text-muted-foreground">{g.note}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
