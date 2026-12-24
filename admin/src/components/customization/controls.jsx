import React from 'react';
import { cn } from '@/lib/utils';

export const Switch = ({ id, label, checked, onChange }) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-label={label}
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={cn(
      'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
      checked ? 'bg-primary' : 'bg-slate-300'
    )}
  >
    <span className={cn('size-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none', checked ? 'translate-x-[1.375rem]' : 'translate-x-0.5')} />
  </button>
);

// Radio buttons drawn as one segmented control. `name`: when several on one
// page have the same label.
export const Choice = ({ label, name = label, value, options, onChange, disabled }) => (
  <div role="radiogroup" aria-label={label} className="inline-flex w-fit rounded-lg border border-border bg-muted/60 p-1">
    {options.map(([key, text]) => (
      <label key={key} className={cn(
        'rounded-md px-3 py-1.5 text-[13px] font-semibold has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
        value === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:text-foreground'
      )}>
        <input type="radio" name={name} className="sr-only" checked={value === key} disabled={disabled} onChange={() => onChange(key)} />
        {text}
      </label>
    ))}
  </div>
);

export const DirtyDot = () => <span className="size-1.5 rounded-full bg-amber-500" title="Unsaved changes"><span className="sr-only">Unsaved changes</span></span>;

// Tabs drawn as one segmented control; arrow keys move between them.
export const Tabs = ({ label, value, options, onChange, isDirty }) => {
  const move = (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (options.findIndex(([key]) => key === value) + step + options.length) % options.length;
    onChange(options[next][0]);
    event.currentTarget.children[next].focus();
  };
  return (
    <div className="inline-flex w-fit max-w-full overflow-x-auto rounded-lg border border-border bg-muted/60 p-1" role="tablist" aria-label={label} onKeyDown={move}>
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          tabIndex={value === key ? 0 : -1}
          onClick={() => onChange(key)}
          className={cn(
            'flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            value === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {text}
          {isDirty(key) && <DirtyDot />}
        </button>
      ))}
    </div>
  );
};
