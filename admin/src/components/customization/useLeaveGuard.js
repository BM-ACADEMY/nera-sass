import { useEffect, useRef } from 'react';

// Browsers call popstate listeners in the order they were added, so this one is
// added when the file loads: before the router's, which would leave the page.
let onPopState = null;
window.addEventListener('popstate', (event) => onPopState?.(event));

/**
 * Asks before unsaved changes are lost. While `active`, every way off the page
 * goes to `ask(proceed)`: closing or refreshing the tab (the browser's own
 * question), links, the browser's Back and Forward buttons, and whatever the
 * dashboard sends through `guardRef.current(proceed)` (menu, settings, log out).
 * The app uses BrowserRouter, which has no blocker of its own.
 */
export default function useLeaveGuard(active, ask, guardRef) {
  const askRef = useRef(ask);
  useEffect(() => { askRef.current = ask; });

  useEffect(() => {
    if (!active) return undefined;
    let leaving = false;
    let returning = false;
    const here = window.history.state?.idx ?? 0;
    const request = (proceed) => askRef.current(() => { leaving = true; proceed(); });
    const guard = guardRef;
    guard.current = request;

    const onUnload = (event) => { if (!leaving) event.preventDefault(); };
    const onClick = (event) => {
      const link = event.target.closest?.('a[href]');
      if (leaving || !link || link.target === '_blank' || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      request(() => link.click());
    };
    // The address has already changed when this runs: go back to this page
    // before the router notices, then ask.
    const onPop = (event) => {
      if (leaving) return;
      event.stopImmediatePropagation();
      if (returning) { returning = false; return; }
      const delta = (event.state?.idx ?? 0) - here;
      if (!delta) return;
      returning = true;
      window.history.go(-delta);
      request(() => window.history.go(delta));
    };
    window.addEventListener('beforeunload', onUnload);
    onPopState = onPop;
    document.addEventListener('click', onClick, true);
    return () => {
      if (guard.current === request) guard.current = null;
      window.removeEventListener('beforeunload', onUnload);
      if (onPopState === onPop) onPopState = null;
      document.removeEventListener('click', onClick, true);
    };
  }, [active, guardRef]);
}
