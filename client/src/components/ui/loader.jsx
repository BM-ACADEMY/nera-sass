import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import animation from '@/assets/gn-loader.webp';
import still from '@/assets/gn-loader-still.webp';
import { cn } from '@/lib/utils';
import { Button } from './button';
import './loader.css';

const SHOW_AFTER_MS = 200; // a fast answer shows no loader at all
const SLOW_AFTER_MS = 10000;
const STOP_AFTER_MS = 60000; // it never turns forever
const FADE_MS = 150;
const HOP_MS = 900; // gn-hop in loader.css and index.html

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Pictures the browser already has: the next loader starts with them.
const loaded = new Set();
// When the last page loader went away. One that follows at once carries on.
let lastPageEnd = -Infinity;

// A copy that fades out over the page, which is already there: nothing waits for it.
function fadeOut(body, box) {
  const ghost = body.cloneNode(true);
  ghost.removeAttribute('data-fade');
  ghost.classList.add('gn-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  const holder = document.createElement('div');
  holder.className = body.parentElement?.className || ''; // keeps the size of the picture
  Object.assign(holder.style, { position: 'static', display: 'contents' });
  holder.append(ghost);
  document.body.append(holder);
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, fill: 'forwards' });
  setTimeout(() => holder.remove(), FADE_MS);
}

/**
 * The Getnera loader, the same file in client/ and admin/. Give it a light background.
 *   size="page"     a whole page; `full` covers the window (first opening)
 *   size="section"  a card, a dialog or a panel
 * Buttons and lines of text use <Spinner> (spinner.jsx).
 * `text` shows below it; `onRetry` gives the Retry button when it takes long.
 */
export function Loader({ size = 'page', full = false, text, onRetry, className }) {
  const page = size === 'page';
  // The first opening carries on from the dot in index.html, which is still there now.
  const [instant, setInstant] = useState(() => page && Boolean(document.querySelector('.gn-first')));
  const [shown, setShown] = useState(instant);
  const [wait, setWait] = useState(''); // '' | 'slow' | 'stopped'
  const [round, setRound] = useState(0);
  const [reduced] = useState(reducedMotion);
  const src = reduced || wait === 'stopped' ? still : animation;
  const [ready, setReady] = useState(() => loaded.has(src)); // the picture has arrived
  const [picture, setPicture] = useState(ready); // the picture has replaced the dot
  const [hop] = useState(() => `${-(performance.now() % HOP_MS)}ms`); // in step with the dot before it
  const body = useRef(null);

  useLayoutEffect(() => {
    // Before the first paint, so the loader does not blink between two pages.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (page && performance.now() - lastPageEnd < FADE_MS * 2) { setInstant(true); setShown(true); }
  }, [page]);

  useEffect(() => {
    const timers = [
      setTimeout(() => setShown(true), SHOW_AFTER_MS),
      setTimeout(() => setWait('slow'), SLOW_AFTER_MS),
      setTimeout(() => setWait('stopped'), STOP_AFTER_MS),
    ];
    return () => timers.forEach(clearTimeout);
  }, [round]);

  useEffect(() => {
    if (!shown || loaded.has(src)) return undefined;
    let active = true;
    const image = new Image();
    image.fetchPriority = 'low'; // the page's own data goes first
    image.onload = () => { loaded.add(src); if (active) { setReady(true); if (reduced) setPicture(true); } };
    image.src = src; // on an error the dot stays
    return () => { active = false; };
  }, [shown, src, reduced]);

  useLayoutEffect(() => {
    const node = body.current;
    if (!shown || !node) return undefined;
    return () => {
      if (page) lastPageEnd = performance.now();
      const box = node.getBoundingClientRect();
      if (!box.width) return;
      // Still in the document: only React's development check, not the end.
      queueMicrotask(() => { if (!node.isConnected) fadeOut(node, box); });
    };
  }, [shown, page]);

  const retry = () => { setWait(''); setRound((n) => n + 1); onRetry(); };
  const reload = page && !onRetry && wait === 'stopped';
  const label = wait === 'stopped' ? 'This did not load. Please check your connection and try again.'
    : wait === 'slow' ? 'This is taking longer than usual' : text || 'Loading';

  return (
    <div role="status" aria-label="Loading" data-slot="loader" className={cn('gn-loader', page ? 'gn-loader-page' : 'gn-loader-section', full && 'gn-loader-full', className)}>
      {shown && (
        <div ref={body} className="gn-loader-body" data-fade={instant ? undefined : ''}>
          <span className="gn-art">
            {picture
              ? <img src={src} alt="" onError={() => { loaded.delete(src); setReady(false); setPicture(false); }} />
              // The picture starts with the dot at rest, so it takes over between two hops.
              : <span className="gn-art-dot" style={{ animationDelay: hop }} onAnimationIteration={() => { if (ready) setPicture(true); }} />}
          </span>
          <div className="gn-loader-note">
            <span className={wait || text ? undefined : 'gn-loader-label-quiet'}>{label}</span>
            {wait && onRetry && <Button size="sm" variant="outline" onClick={retry}>Retry</Button>}
            {reload && <Button size="sm" variant="outline" onClick={() => window.location.reload()}>Reload the page</Button>}
          </div>
        </div>
      )}
    </div>
  );
}
