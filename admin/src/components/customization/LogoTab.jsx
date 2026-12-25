import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FiMinus, FiPlus, FiRotateCcw, FiUploadCloud } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { LOGO_HEIGHTS, logoUrl } from '../../theme/runtime';
import { ColorField } from './ColorPicker';
import { Choice } from './controls';
import { MAX_ZOOM, MIN_ZOOM, contentBox, cropArea, cropRatio, drawCrop, moveCrop, startCrop } from './logoCrop';
import { MiniSidebar } from './ThemePreview';

const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const SIZES = Object.keys(LOGO_HEIGHTS).map((size) => [size, size[0].toUpperCase() + size.slice(1)]);
const SHARP_FROM = LOGO_HEIGHTS.large * 3; // px: sharp on every screen
const CHECKERS = 'repeating-conic-gradient(#e2e8f0 0% 25%, #ffffff 0% 50%) 0 0 / 16px 16px';

// The cut that is dragged, with the image behind it.
const CropStage = ({ draft, onChange }) => {
  const canvas = useRef(null);
  const drag = useRef(null);
  useEffect(() => { drawCrop(canvas.current, draft, 400); }, [draft]);

  const perPixel = () => cropArea(draft).width / canvas.current.getBoundingClientRect().width;
  const onKeyDown = (event) => {
    const step = cropArea(draft).height / 40;
    const move = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[event.key];
    if (!move) return;
    event.preventDefault();
    onChange(moveCrop(draft, ...move));
  };
  return (
    <canvas
      ref={canvas}
      tabIndex={0}
      role="application"
      aria-label="Logo position. Drag, or use the arrow keys, to move the image."
      onKeyDown={onKeyDown}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY }; }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const scale = perPixel();
        const next = moveCrop(draft, (drag.current.x - event.clientX) * scale, (drag.current.y - event.clientY) * scale);
        drag.current = { x: event.clientX, y: event.clientY };
        onChange(next);
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      style={{ background: draft.background ? undefined : CHECKERS, aspectRatio: cropRatio(draft) }}
      className={cn('max-w-full shrink-0 self-start cursor-grab touch-none rounded-xl border border-border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:cursor-grabbing', draft.shape === 'wide' ? 'w-72' : 'w-56')}
    />
  );
};

/**
 * The sidebar logo of one panel. `draft` is the chosen image with its crop
 * (logoCrop.js), or null; `saved` is { logo, look }. The size can be changed
 * without a new image. Nothing is uploaded before Save.
 */
const LogoTab = ({ panel, panelName, theme, saved, size, onSize, draft, onDraft, onSave, onDiscard, onReset, busy }) => {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  const choose = async (file) => {
    setError('');
    if (!file) return;
    if (!TYPES.includes(file.type)) { setError('Use a PNG, JPG or WebP image.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('The image is larger than 5 MB.'); return; }
    setReading(true);
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      const box = contentBox(image);
      if (box) onDraft({ file, image, background: null, ...startCrop(box) });
      else setError('This image is fully transparent. Choose one with a visible logo.');
    } catch {
      setError('This image could not be opened. Try another one.');
    } finally {
      URL.revokeObjectURL(url);
      setReading(false);
      if (input.current) input.current.value = '';
    }
  };

  const preview = useMemo(() => {
    if (!draft) return logoUrl(saved.logo);
    const canvas = document.createElement('canvas');
    drawCrop(canvas, draft, 192);
    return canvas.toDataURL();
  }, [draft, saved]);
  const look = { ...saved.look, size, ...(draft && { shape: draft.shape, ratio: cropRatio(draft) }) };
  const dirty = Boolean(draft) || size !== saved.look.size;
  const zoom = (value) => onDraft({ ...draft, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)) });
  const background = !draft?.background ? 'none' : draft.background === '#ffffff' ? 'white' : 'custom';

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
      <div className="flex min-w-0 flex-col gap-5">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Sidebar logo</CardTitle>
              <CardDescription className="mt-1">Shown at the top of the {panelName} sidebar. The login page, browser icon and emails keep the Getnera logo.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <span className="text-[12.5px] font-semibold">Logo size</span>
              <Choice label="Logo size" value={size} options={SIZES} onChange={onSize} />
            </div>
            <div
              onDragOver={(event) => { event.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(event) => { event.preventDefault(); setOver(false); choose(event.dataTransfer.files[0]); }}
              className={cn('flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center text-[13px] transition-colors', over ? 'border-primary bg-brand-50' : 'border-border')}
            >
              {reading ? <Spinner /> : <FiUploadCloud className="size-6 text-muted-foreground" />}
              <span>Drop an image here, or</span>
              <Button type="button" size="sm" variant="outline" disabled={reading || busy} onClick={() => input.current.click()}>{draft ? 'Choose another image' : 'Choose an image'}</Button>
              <span className="text-xs text-muted-foreground">PNG, JPG or WebP, up to 5 MB</span>
              <input ref={input} type="file" accept={TYPES.join()} className="sr-only" tabIndex={-1} aria-label="Logo image" onChange={(event) => choose(event.target.files[0])} />
            </div>
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

            {draft && (
              <div className="flex flex-col gap-5 sm:flex-row">
                <CropStage draft={draft} onChange={onDraft} />
                <div className="flex min-w-0 flex-1 flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <span className="text-[12.5px] font-semibold">Shape</span>
                    <Choice label="Logo shape" value={draft.shape} options={[['square', 'Square'], ['wide', 'Wide']]} onChange={(shape) => onDraft({ ...draft, shape })} />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="logo-zoom" className="text-[12.5px] font-semibold">Zoom</label>
                    <div className="flex items-center gap-2">
                      <Button type="button" size="icon" variant="outline" className="size-8" aria-label="Zoom out" onClick={() => zoom(draft.zoom / 1.15)}><FiMinus /></Button>
                      <input id="logo-zoom" type="range" min={MIN_ZOOM} max={MAX_ZOOM} step="0.01" value={draft.zoom} onChange={(event) => zoom(Number(event.target.value))} className="min-w-0 flex-1 cursor-pointer accent-primary" />
                      <Button type="button" size="icon" variant="outline" className="size-8" aria-label="Zoom in" onClick={() => zoom(draft.zoom * 1.15)}><FiPlus /></Button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-[12.5px] font-semibold">Background</span>
                    <Choice label="Logo background" value={background} options={[['none', 'None'], ['white', 'White'], ['custom', 'Custom']]}
                      onChange={(kind) => onDraft({ ...draft, background: { none: null, white: '#ffffff', custom: theme.sidebarColor === '#ffffff' ? '#064b4d' : theme.sidebarColor }[kind] })} />
                    {background === 'custom' && <ColorField id="logo-background" label="Logo background" value={draft.background} onChange={(hex) => onDraft({ ...draft, background: hex })} />}
                  </div>
                  <p className="text-xs text-muted-foreground">Drag the image to move it.</p>
                  {cropArea(draft).height < SHARP_FROM && <p className="text-xs text-amber-700">This part of the image is small and can look soft. A logo at least {SHARP_FROM} px tall stays sharp.</p>}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onSave} disabled={!dirty || busy}>{busy && <Spinner />} Save</Button>
          <Button variant="outline" onClick={() => { setError(''); onDiscard(); }} disabled={!dirty || busy}>Discard changes</Button>
          <Button variant="ghost" onClick={onReset} disabled={busy || !saved.logo} className="sm:ml-auto"><FiRotateCcw /> Use default logo</Button>
        </div>
      </div>

      <section aria-label="Preview" className="min-w-0 lg:sticky lg:top-24">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">Preview</h2>
          <span className="text-xs text-muted-foreground">{dirty ? 'Not saved yet' : 'Same as the live panel'}</span>
        </div>
        <div aria-hidden="true" inert className="flex h-[25rem] gap-3 rounded-xl border border-border bg-background p-3 shadow-sm select-none sm:gap-6 sm:p-5">
          <div className="relative w-64 min-w-0 overflow-hidden rounded-lg"><MiniSidebar panel={panel} theme={theme} logo={preview} look={look} real /></div>
          <div className="relative w-14 shrink-0 overflow-hidden rounded-lg"><MiniSidebar panel={panel} theme={theme} logo={preview} look={look} real rail /></div>
        </div>
      </section>
    </div>
  );
};

export default LogoTab;
