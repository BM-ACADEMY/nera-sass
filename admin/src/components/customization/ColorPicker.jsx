import React, { useState } from 'react';
import { FiCheck } from 'react-icons/fi';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { contrast, isHex } from '../../theme/engine';

// The first one is the original Getnera teal (the default theme).
export const PRESETS = [
  { name: 'Getnera teal', hex: '#064b4d' },
  { name: 'Navy', hex: '#14264b' },
  { name: 'Indigo', hex: '#3730a3' },
  { name: 'Plum', hex: '#4a1d4f' },
  { name: 'Burgundy', hex: '#5c1a2b' },
  { name: 'Forest', hex: '#14452f' },
  { name: 'Graphite', hex: '#1f2933' },
  { name: 'Sand', hex: '#efe6d8' },
];

const center = (element) => {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};

export const Swatches = ({ value, onPick }) => (
  <div role="group" aria-label="Preset colours" className="flex flex-wrap gap-2.5">
    {PRESETS.map(({ name, hex }) => (
      <button
        key={hex}
        type="button"
        aria-label={name}
        aria-pressed={value === hex}
        title={`${name} ${hex}`}
        onClick={(event) => onPick(hex, center(event.currentTarget))}
        className={cn(
          'flex size-10 cursor-pointer items-center justify-center rounded-full border border-black/10 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
          value === hex && 'ring-2 ring-foreground ring-offset-2 ring-offset-card'
        )}
        style={{ background: hex, color: contrast('#ffffff', hex) >= 4.5 ? '#ffffff' : '#000000' }}
      >
        {value === hex && <FiCheck className="size-4" />}
      </button>
    ))}
  </div>
);

// The browser's colour picker (drag for a live preview) and a hex box.
export const ColorField = ({ id, label, value, onChange }) => {
  const [text, setText] = useState(null); // what is being typed, until it is a full colour
  const type = (raw) => {
    const hex = `#${raw.trim().replace(/^#/, '')}`.toLowerCase();
    setText(raw);
    if (isHex(hex)) onChange(hex);
  };
  const invalid = text !== null && !isHex(`#${text.trim().replace(/^#/, '')}`);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label}: open the colour picker`}
          value={value}
          onChange={(event) => { setText(null); onChange(event.target.value.toLowerCase()); }}
          className="h-9 w-12 cursor-pointer rounded-md border border-border bg-card p-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        <Input
          id={id}
          aria-label={`${label}: hex code`}
          aria-invalid={invalid}
          value={text ?? value}
          onChange={(event) => type(event.target.value)}
          onBlur={() => setText(null)}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          className="h-9 w-28 font-mono text-[13px]"
        />
      </div>
      {invalid && <p className="text-xs text-muted-foreground">Type 6 digits, like #064b4d.</p>}
    </div>
  );
};
