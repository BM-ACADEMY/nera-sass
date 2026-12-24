import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { FiCornerDownLeft, FiSearch } from 'react-icons/fi';
import { cn } from '@/lib/utils';

// "Search pages" (Ctrl K): type, then Enter or a click. Arrow keys move the choice.
export default function PageSearch({ open, onOpenChange, pages, onPick }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="search-overlay fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content aria-describedby={undefined}
          className="search-panel fixed inset-x-3 top-3 z-50 mx-auto flex max-h-[min(32rem,calc(100svh-1.5rem))] max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl outline-none sm:top-[12vh]">
          <DialogPrimitive.Title className="sr-only">Search pages</DialogPrimitive.Title>
          <SearchBody pages={pages} onPick={onPick} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// Mounted with the panel, so each opening starts empty.
function SearchBody({ pages, onPick }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const words = query.trim().toLowerCase();
  const found = pages.filter((p) => `${p.label} ${p.desc}`.toLowerCase().includes(words));

  const move = (index) => {
    setActive(index);
    document.getElementById(`page-search-${index}`)?.scrollIntoView({ block: 'nearest' });
  };
  const onKeyDown = (e) => {
    if (!found.length || e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); move((active + 1) % found.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); move((active - 1 + found.length) % found.length); }
    if (e.key === 'Enter') { e.preventDefault(); onPick(found[active].path); }
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border px-4">
        <FiSearch size={18} className="shrink-0 text-muted-foreground" />
        <input autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKeyDown}
          role="combobox" aria-expanded="true" aria-controls="page-search-list" aria-activedescendant={found.length ? `page-search-${active}` : undefined}
          placeholder="Search pages" aria-label="Search pages" className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground" />
        <DialogPrimitive.Close className="cursor-pointer rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground">Esc</DialogPrimitive.Close>
      </div>
      <ul id="page-search-list" role="listbox" aria-label="Pages" className="min-h-0 overflow-y-auto overscroll-contain p-2">
        {found.map((page, index) => (
          <li key={page.path} id={`page-search-${index}`} role="option" aria-selected={index === active}
            onMouseMove={() => { if (index !== active) setActive(index); }} onClick={() => onPick(page.path)}
            className={cn('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 transition-colors', index === active && 'bg-[color:var(--brand-50,var(--color-teal-50))]')}>
            <span className="min-w-0 flex-1">
              <span className={cn('block text-sm font-medium', index === active && 'text-[color:var(--brand-text,var(--color-teal-900))]')}>{page.label}</span>
              <span className="block truncate text-xs text-muted-foreground">{page.desc}</span>
            </span>
            {index === active && <FiCornerDownLeft size={15} className="shrink-0 text-[color:var(--brand-text,var(--color-teal-700))]" />}
          </li>
        ))}
        {!found.length && <li className="px-4 py-10 text-center text-sm text-muted-foreground">No page matches “{query}”</li>}
      </ul>
    </>
  );
}
