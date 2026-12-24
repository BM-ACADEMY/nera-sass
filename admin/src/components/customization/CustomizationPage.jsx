import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { FiLock, FiRotateCcw } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import ConfirmDialog from '../ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { DEFAULT_THEME, NOISE_SIZES, cleanTheme, contrast, sameTheme } from '../../theme/engine';
import { applyTheme } from '../../theme/runtime';
import { revealSidebar } from '../../theme/reveal';
import { ColorField, Swatches } from './ColorPicker';
import ThemePreview from './ThemePreview';
import UnlockDialog from './UnlockDialog';
import useLeaveGuard from './useLeaveGuard';

const PANELS = [['customer', 'Customer panel'], ['admin', 'Admin panel']];
const SIZE_NAMES = { fine: 'Fine', medium: 'Medium', coarse: 'Coarse' };
const DEFAULTS = { customer: DEFAULT_THEME, admin: DEFAULT_THEME };
const EXPIRED = 'This page locks after 15 minutes. Enter your login password to continue.';
const KEPT = ' Your unsaved changes are kept.';

const Switch = ({ id, checked, onChange }) => (
  <button
    id={id}
    type="button"
    role="switch"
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

// Radio buttons drawn as one segmented control.
const Choice = ({ label, value, options, onChange, disabled }) => (
  <div role="radiogroup" aria-label={label} className="inline-flex w-fit rounded-lg border border-border bg-muted/60 p-1">
    {options.map(([key, text]) => (
      <label key={key} className={cn(
        'rounded-md px-3 py-1.5 text-[13px] font-semibold has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
        value === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:text-foreground'
      )}>
        <input type="radio" name={label} className="sr-only" checked={value === key} disabled={disabled} onChange={() => onChange(key)} />
        {text}
      </label>
    ))}
  </div>
);

/**
 * Colours and noise texture of the Customer panel and the Admin panel. Opens
 * locked: nothing is loaded until the server has checked the person's password.
 * The unlock token lives in this component only, so leaving, refreshing, "Lock
 * now" and the 15 minutes running out all lock the page again.
 * `guardRef`: see useLeaveGuard.
 */
const CustomizationPage = ({ guardRef }) => {
  const navigate = useNavigate();
  const token = useRef(null);
  const expiry = useRef(null);
  const [locked, setLocked] = useState(true);
  const [lockReason, setLockReason] = useState('');
  const [saved, setSaved] = useState(DEFAULTS);
  const [drafts, setDrafts] = useState(DEFAULTS);
  const [panel, setPanel] = useState('customer');
  // How the preview shows the last change: `reveal` for a clicked swatch,
  // `live` while a picker or slider is being dragged.
  const [motion, setMotion] = useState({ reveal: null, live: false });
  const clicks = useRef(0);
  // "Apply to the page buttons too?": asked once for each panel per visit.
  const [asking, setAsking] = useState({ customer: false, admin: false });
  const asked = useRef({ customer: false, admin: false });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);

  const draft = drafts[panel];
  const isDirty = (key) => !sameTheme(drafts[key], saved[key]);
  const dirty = isDirty(panel);
  const anyDirty = isDirty('customer') || isDirty('admin');

  useLeaveGuard(anyDirty, (proceed) => setConfirm({
    title: 'Leave without saving?',
    description: 'Your changes to the theme are not saved yet.',
    actionLabel: 'Leave',
    destructive: true,
    run: proceed,
  }), guardRef);

  // ── Lock ──
  const anyDirtyRef = useRef(false);
  useEffect(() => { anyDirtyRef.current = anyDirty; });
  const lock = (reason = '') => {
    clearTimeout(expiry.current);
    token.current = null;
    setLockReason(reason && anyDirtyRef.current ? reason + KEPT : reason);
    setLocked(true);
  };
  useEffect(() => () => clearTimeout(expiry.current), []);

  const call = (method, path = '', data) => axiosClient.request({
    method, url: `/admin/appearance${path}`, data, headers: { 'x-appearance-unlock': token.current },
  });

  const handleUnlocked = async ({ token: next, expires_in: seconds }) => {
    token.current = next;
    const { data } = await call('get');
    const fresh = { customer: cleanTheme(data.customer), admin: cleanTheme(data.admin) };
    // Unsaved changes from before the page locked itself stay.
    setDrafts((old) => Object.fromEntries(PANELS.map(([key]) => [key, sameTheme(old[key], saved[key]) ? fresh[key] : old[key]])));
    setSaved(fresh);
    setMotion({ reveal: null, live: false });
    clearTimeout(expiry.current);
    expiry.current = setTimeout(() => lock(EXPIRED), seconds * 1000);
    setLocked(false);
  };

  const goBack = () => {
    const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/dashboard/workspaces', { replace: true }));
    if (guardRef.current) guardRef.current(back);
    else back();
  };

  // ── Editing ──
  const change = (changes, { origin = null, live = false } = {}) => {
    const next = { ...draft, ...changes };
    if (sameTheme(next, draft)) return;
    if (origin) clicks.current += 1;
    setMotion({ reveal: origin ? { id: clicks.current, ...origin } : null, live });
    setDrafts((all) => ({ ...all, [panel]: next }));
    if (changes.sidebarColor && !next.applyToPage && !asked.current[panel]) {
      asked.current[panel] = true;
      setAsking((all) => ({ ...all, [panel]: true }));
    }
    if (changes.applyToPage !== undefined) setAsking((all) => ({ ...all, [panel]: false }));
  };
  const answer = (apply) => {
    if (apply) change({ applyToPage: true, buttonColor: null });
    else setAsking((all) => ({ ...all, [panel]: false }));
  };

  const switchPanel = (key) => {
    setMotion({ reveal: null, live: false });
    setPanel(key);
  };
  const discard = () => {
    setMotion({ reveal: null, live: false });
    setDrafts((all) => ({ ...all, [panel]: saved[panel] }));
    setAsking((all) => ({ ...all, [panel]: false }));
  };

  // Stores one panel's theme (or its reset) and shows it here if it is this one's.
  const store = async (request, origin, message) => {
    setBusy(true);
    try {
      const theme = cleanTheme((await request()).data.settings);
      if (panel === 'admin') {
        if (sameTheme(theme, saved.admin)) applyTheme(theme);
        else revealSidebar(origin, () => applyTheme(theme));
      }
      setMotion({ reveal: null, live: false });
      setSaved((all) => ({ ...all, [panel]: theme }));
      setDrafts((all) => ({ ...all, [panel]: theme }));
      setAsking((all) => ({ ...all, [panel]: false }));
      toast.success(message);
    } catch (err) {
      if (err.response?.data?.code === 'APPEARANCE_LOCKED') lock(EXPIRED);
      else toast.error(err.response?.data?.error || 'Could not save the theme. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const originOf = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };
  const panelName = PANELS.find(([key]) => key === panel)[1];
  const savedMessage = panel === 'admin' ? 'Admin panel theme saved' : 'Customer panel theme saved. Customers see it after a refresh.';
  const save = (event) => store(() => call('put', `/${panel}`, draft), originOf(event), savedMessage);
  const reset = (event) => {
    const origin = originOf(event);
    setConfirm({
      title: `Reset the ${panelName} theme?`,
      description: `The ${panelName} goes back to the original Getnera colours right away${panel === 'customer' ? ', for all customer workspaces' : ''}.`,
      actionLabel: 'Reset to default',
      destructive: true,
      run: () => store(() => call('post', `/${panel}/reset`), origin, `${panelName} theme reset`),
    });
  };

  const pageColor = draft.buttonColor || draft.sidebarColor;
  const tooLight = draft.applyToPage && contrast(pageColor, '#ffffff') < 1.6;

  return (
    <>
      <div inert={locked} aria-hidden={locked || undefined} className={cn('mx-auto max-w-6xl', locked && 'pointer-events-none blur-md select-none')}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-border bg-muted/60 p-1" role="tablist" aria-label="Panel">
            {PANELS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={panel === key}
                onClick={() => switchPanel(key)}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  panel === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {label}
                {isDirty(key) && <span className="size-1.5 rounded-full bg-amber-500" title="Unsaved changes"><span className="sr-only">Unsaved changes</span></span>}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={() => lock()}><FiLock /> Lock now</Button>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
          <div className="flex min-w-0 flex-col gap-5">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Sidebar colour</CardTitle>
                  <CardDescription className="mt-1">Text and icon colours adjust by themselves so the menu stays readable.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <Swatches value={draft.sidebarColor} onPick={(hex, origin) => change({ sidebarColor: hex }, { origin })} />
                <ColorField id="sidebar-color" label="Sidebar colour" value={draft.sidebarColor} onChange={(hex) => change({ sidebarColor: hex }, { live: true })} />
                {asking[panel] && (
                  <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/60 px-3.5 py-2.5 text-[13px]">
                    Apply this colour to the page buttons too?
                    <span className="flex gap-2">
                      <Button size="sm" onClick={() => answer(true)}>Yes, apply</Button>
                      <Button size="sm" variant="outline" className="bg-card" onClick={() => answer(false)}>Only sidebar</Button>
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle><label htmlFor="noise-enabled">Noise texture</label></CardTitle>
                  <CardDescription className="mt-1">A soft paper grain and light over the sidebar colour.</CardDescription>
                </div>
                <Switch id="noise-enabled" checked={draft.noiseEnabled} onChange={(on) => change({ noiseEnabled: on })} />
              </CardHeader>
              <CardContent className={cn('flex flex-col gap-4', !draft.noiseEnabled && 'opacity-50')}>
                <div className="flex flex-col gap-2">
                  <label htmlFor="noise-intensity" className="flex justify-between text-[12.5px] font-semibold">
                    Intensity <span className="tabular-nums">{draft.noiseIntensity}</span>
                  </label>
                  <input
                    id="noise-intensity"
                    type="range"
                    min="0"
                    max="100"
                    value={draft.noiseIntensity}
                    disabled={!draft.noiseEnabled}
                    onChange={(event) => change({ noiseIntensity: Number(event.target.value) }, { live: true })}
                    className="w-full cursor-pointer accent-primary disabled:cursor-not-allowed"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <span className="text-[12.5px] font-semibold">Grain size</span>
                  <Choice label="Grain size" value={draft.noiseSize} disabled={!draft.noiseEnabled} options={NOISE_SIZES.map((size) => [size, SIZE_NAMES[size]])} onChange={(noiseSize) => change({ noiseSize })} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle><label htmlFor="apply-to-page">Use this colour on the right side page too?</label></CardTitle>
                  <CardDescription className="mt-1">
                    {draft.applyToPage ? 'Main buttons, active tabs, links and switches use it.' : 'Only the sidebar changes. Page buttons keep their current colours.'}
                  </CardDescription>
                </div>
                <Switch id="apply-to-page" checked={draft.applyToPage} onChange={(on) => change({ applyToPage: on })} />
              </CardHeader>
              {draft.applyToPage && (
                <CardContent className="flex flex-col gap-3">
                  <span className="text-[12.5px] font-semibold">Button colour</span>
                  <Choice
                    label="Button colour"
                    value={draft.buttonColor ? 'custom' : 'same'}
                    options={[['same', 'Same as sidebar'], ['custom', 'Custom colour']]}
                    onChange={(kind) => change({ buttonColor: kind === 'custom' ? draft.sidebarColor : null })}
                  />
                  {draft.buttonColor && <ColorField id="button-color" label="Button colour" value={draft.buttonColor} onChange={(hex) => change({ buttonColor: hex }, { live: true })} />}
                  {tooLight && <p className="text-xs text-amber-700">This colour is almost white, so buttons are hard to see on the page. Pick a darker button colour.</p>}
                </CardContent>
              )}
            </Card>

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={save} disabled={!dirty || busy}>{busy && <Spinner />} Save</Button>
              <Button variant="outline" onClick={discard} disabled={!dirty || busy}>Discard changes</Button>
              <Button variant="ghost" onClick={reset} disabled={busy || sameTheme(saved[panel], DEFAULT_THEME)} className="sm:ml-auto"><FiRotateCcw /> Reset to default</Button>
            </div>
          </div>

          <section aria-label="Preview" className="order-first min-w-0 lg:sticky lg:top-24 lg:order-none">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold">Preview</h2>
              <span className="text-xs text-muted-foreground">{dirty ? 'Not saved yet' : 'Same as the live panel'}</span>
            </div>
            <ThemePreview panel={panel} theme={draft} reveal={motion.reveal} live={motion.live} />
          </section>
        </div>
      </div>

      {locked && <UnlockDialog reason={lockReason} onUnlocked={handleUnlocked} onCancel={goBack} />}
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
};

export default CustomizationPage;
