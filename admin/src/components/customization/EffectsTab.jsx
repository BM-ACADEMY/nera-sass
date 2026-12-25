import React, { useState } from 'react';
import { FiPlay, FiPlus, FiSquare, FiTrash2 } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { EffectCanvas } from '../../theme/SeasonalEffect';
import { Choice, Switch } from './controls';
import { MiniSidebar } from './ThemePreview';

const NAMES = {
  snow: 'Snow (Christmas)',
  fireworks: 'Fireworks (New Year)',
  pongal: 'Kolam and sun (Pongal)',
  tricolour: 'Tricolour (Republic / Independence Day)',
  moon: 'Moon and lanterns (Ramzan / Eid)',
  diya: 'Diya sparks (Diwali)',
};
const INTENSITIES = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const MAX = 20;
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); // in India

function statusOf(row) {
  if (!row.enabled) return ['Off', 'bg-slate-100 text-slate-700'];
  if (!row.start || !row.end) return ['Set the dates', 'bg-amber-100 text-amber-800'];
  const now = today();
  if (row.end < now) return ['Ended', 'bg-slate-100 text-slate-700'];
  return row.start > now ? ['Scheduled', 'bg-sky-100 text-sky-800'] : ['On now', 'bg-emerald-100 text-emerald-800'];
}

/**
 * The scheduled seasonal effects of one panel. `errors`: the server's messages
 * for each row, { [index]: { field: message } }. "Preview now" plays in the
 * preview only, with settled snow already half grown.
 */
const EffectsTab = ({ panel, theme, logo, look, effects, dirty, errors, onChange, onSave, onDiscard, busy }) => {
  const [playing, setPlaying] = useState(null); // index
  const row = playing === null ? null : effects[playing];
  const update = (index, changes) => onChange(effects.map((item, at) => (at === index ? { ...item, ...changes } : item)));
  const canvas = row && <EffectCanvas effect={row.effect} intensity={row.intensity} color={theme.sidebarColor} grown={0.5} />;

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
      <div className="flex min-w-0 flex-col gap-4">
        <p className="text-[13px] text-muted-foreground">Each effect starts and stops by itself at midnight, India time. Festival dates move every year, so set them here.</p>
        {!effects.length && (
          <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No effects yet. Add one to decorate the sidebar for a festival.</CardContent></Card>
        )}
        {effects.map((item, index) => {
          const [status, tone] = statusOf(item);
          const wrong = errors?.[index] || {};
          const field = (key, label) => (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`effect-${index}-${key}`} className="text-[12.5px] font-semibold">{label}</Label>
              <Input id={`effect-${index}-${key}`} type="date" value={item[key]} min={key === 'end' ? item.start : undefined} aria-invalid={Boolean(wrong[key])}
                onChange={(event) => update(index, { [key]: event.target.value })} />
              {wrong[key] && <p role="alert" className="text-xs text-destructive">{wrong[key]}</p>}
            </div>
          );
          return (
            <Card key={index} role="group" aria-label={NAMES[item.effect]}>
              <CardContent className="flex flex-col gap-4 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', tone)}>{status}</span>
                  <Switch label={`${NAMES[item.effect]}: on`} checked={item.enabled} onChange={(enabled) => update(index, { enabled })} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`effect-${index}-kind`} className="text-[12.5px] font-semibold">Effect</Label>
                  <Select value={item.effect} onValueChange={(effect) => update(index, { effect })}>
                    <SelectTrigger id={`effect-${index}-kind`}><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(NAMES).map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{field('start', 'First day')}{field('end', 'Last day')}</div>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[12.5px] font-semibold">Intensity</span>
                    <Choice label="Intensity" name={`intensity-${index}`} value={item.intensity} options={INTENSITIES} onChange={(intensity) => update(index, { intensity })} />
                  </div>
                  <span className="flex gap-2">
                    <Button size="sm" variant="outline" aria-pressed={playing === index} onClick={() => setPlaying(playing === index ? null : index)}>
                      {playing === index ? <><FiSquare /> Stop preview</> : <><FiPlay /> Preview now</>}
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`Remove ${NAMES[item.effect]}`} onClick={() => { setPlaying(null); onChange(effects.filter((_, at) => at !== index)); }}><FiTrash2 /></Button>
                  </span>
                </div>
              </CardContent>
            </Card>
          );
        })}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onSave} disabled={!dirty || busy}>{busy && <Spinner />} Save</Button>
          <Button variant="outline" onClick={() => { setPlaying(null); onDiscard(); }} disabled={!dirty || busy}>Discard changes</Button>
          <Button variant="outline" className="sm:ml-auto" disabled={busy || effects.length >= MAX}
            onClick={() => onChange([...effects, { effect: 'snow', start: '', end: '', intensity: 'medium', enabled: true }])}><FiPlus /> Add effect</Button>
        </div>
      </div>

      <section aria-label="Preview" className="order-first min-w-0 lg:sticky lg:top-24 lg:order-none">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">Preview</h2>
          <span className="text-xs text-muted-foreground" role="status">{row ? `Playing: ${NAMES[row.effect]}` : 'Press "Preview now" on an effect'}</span>
        </div>
        <div aria-hidden="true" inert className="flex h-[25rem] gap-6 rounded-xl border border-border bg-background p-5 shadow-sm select-none">
          <div className="relative w-52 overflow-hidden rounded-lg"><MiniSidebar panel={panel} theme={theme} logo={logo} look={look}>{canvas}</MiniSidebar></div>
          <div className="relative w-12 overflow-hidden rounded-lg"><MiniSidebar panel={panel} theme={theme} logo={logo} look={look} rail>{canvas}</MiniSidebar></div>
        </div>
      </section>
    </div>
  );
};

export default EffectsTab;
