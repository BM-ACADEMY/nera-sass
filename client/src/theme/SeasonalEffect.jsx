import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { contrast } from './engine.js';
import { getEffects, getEffectsOff, getTheme, subscribeTheme } from './runtime.js';
import { effectAt, untilNextChange } from './seasonal.js';

const HOUR = 3600000;

/**
 * One canvas behind the content of a sidebar. The drawing code (effects.js) is
 * only loaded when an effect plays; if it cannot be, the sidebar stays plain.
 * `grown`: how much settled snow is there at the start, 0 to 1.
 * The same file in admin/src/theme and client/src/theme.
 */
export const EffectCanvas = ({ effect, intensity, color, grown }) => {
  const canvas = useRef(null);
  const light = contrast('#ffffff', color) < 4.5; // a light sidebar gets dark particles
  useEffect(() => {
    let stop = null;
    let gone = false;
    import('./effects.js').then(({ startEffect }) => {
      if (!gone && canvas.current) stop = startEffect(canvas.current, { effect, intensity, light, grown });
    }).catch(() => {});
    return () => {
      gone = true;
      stop?.();
    };
  }, [effect, intensity, light, grown]);
  return <canvas ref={canvas} aria-hidden="true" data-effect={effect} className="pointer-events-none absolute inset-0 -z-1 size-full" />;
};

// The effect scheduled for now. Starts and stops by itself in an open tab,
// also after the computer slept.
export function useActiveEffect() {
  const effects = useSyncExternalStore(subscribeTheme, getEffects);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const check = () => setNow(Date.now());
    const wait = untilNextChange(effects, Date.now());
    const timer = wait === null ? null : setTimeout(check, Math.min(wait + 50, HOUR));
    const onVisible = () => { if (!document.hidden) check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [effects, now]);
  return effectAt(effects, now);
}

export const useEffectsOff = () => useSyncExternalStore(subscribeTheme, getEffectsOff);

// The first thing inside a panel's sidebar.
const SeasonalEffect = () => {
  const active = useActiveEffect();
  const off = useEffectsOff();
  const theme = useSyncExternalStore(subscribeTheme, getTheme);
  if (!active || off) return null;
  return <EffectCanvas effect={active.effect} intensity={active.intensity} color={theme.sidebarColor} />;
};

export default SeasonalEffect;
