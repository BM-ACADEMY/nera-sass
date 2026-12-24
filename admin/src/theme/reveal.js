/**
 * The colour-change motion: a new colour spreads as a circle over a sidebar.
 * Web Animations on clip-path only; with prefers-reduced-motion nothing moves
 * and the new colour is simply there.
 */
export const REVEAL_MS = 600;

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Reveals `element` with a circle growing from `origin` ({ x, y } in the
 * window). An origin outside the element starts at its nearest edge, so
 * something moves from the first frame. Returns the Animation, or null.
 */
export function revealFrom(element, origin) {
  if (reducedMotion() || !element?.animate) return null;
  const box = element.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const x = origin.x - box.left;
  const y = origin.y - box.top;
  const beyond = (at, size) => Math.max(0, -at, at - size);
  const near = Math.hypot(beyond(x, box.width), beyond(y, box.height));
  const far = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
  const circle = (radius) => `circle(${Math.ceil(radius)}px at ${Math.round(x)}px ${Math.round(y)}px)`;
  return element.animate([{ clipPath: circle(near) }, { clipPath: circle(far) }], { duration: REVEAL_MS, easing: 'ease-out' });
}

let endLast = null;

/**
 * Plays the reveal once on this app's own sidebar while `change()` applies the
 * new theme. A picture of the old sidebar stays behind the real one, which is
 * uncovered in its new colours, so text always sits on its own background.
 */
export function revealSidebar(origin, change) {
  endLast?.();
  const sidebar = document.querySelector('.getnera-sidebar [data-slot="sidebar-inner"]');
  if (!sidebar || reducedMotion() || !sidebar.getBoundingClientRect().width) {
    change();
    return;
  }
  const old = sidebar.cloneNode(true);
  old.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  old.setAttribute('aria-hidden', 'true');
  old.inert = true;
  // Its own copy of the current variables, so the change does not reach it.
  const root = document.documentElement.style;
  old.classList.add('theme-scope');
  for (const name of root) if (name.startsWith('--')) old.style.setProperty(name, root.getPropertyValue(name));
  Object.assign(old.style, { position: 'absolute', inset: '0', zIndex: '-1' });
  sidebar.before(old);
  const scroller = '[data-sidebar="content"]';
  old.querySelector(scroller).scrollTop = sidebar.querySelector(scroller).scrollTop;

  change();
  sidebar.classList.add('theme-revealing');
  const animation = revealFrom(sidebar, origin);
  endLast = () => {
    endLast = null;
    animation?.cancel();
    old.remove();
    sidebar.classList.remove('theme-revealing');
  };
  if (!animation) endLast();
  else animation.onfinish = endLast;
}
