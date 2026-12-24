import { useEffect, useState } from 'react';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function load(src) {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => true, () => false);
}

/**
 * The logo at the top of the sidebar. `src`: the uploaded logo's address, or
 * null for `fallback`, the bundled one. A new logo is loaded first; then the
 * old one fades and scales out while the new one comes in. One that cannot be
 * loaded shows the bundled logo. The box never changes size.
 * The same file in admin/src/theme and client/src/theme.
 */
const SidebarLogo = ({ src, fallback, alt = '', className = '' }) => {
  const [shown, setShown] = useState({ src: src || fallback, leaving: null });
  const target = src || fallback;

  useEffect(() => {
    let live = true;
    load(target).then((ok) => {
      if (!live) return;
      const next = ok ? target : fallback;
      setShown((now) => (now.src === next ? now : { src: next, leaving: still() ? null : now.src }));
    });
    return () => { live = false; };
  }, [target, fallback]);

  // The bundled logo is made for dark backgrounds and gets a dark tile on a
  // light sidebar; an uploaded one brings its own background.
  const look = (of) => `absolute inset-0 size-full object-contain ${of === fallback ? 'bg-sidebar-logo' : ''}`;
  return (
    <span className={`relative block shrink-0 overflow-hidden ${className}`}>
      {shown.leaving && (
        <img key={`out-${shown.leaving}`} src={shown.leaving} alt="" aria-hidden="true" className={`logo-leaving ${look(shown.leaving)}`}
          onAnimationEnd={() => setShown((now) => ({ ...now, leaving: null }))} />
      )}
      <img key={shown.src} src={shown.src} alt={alt} className={`${shown.leaving ? 'logo-entering' : ''} ${look(shown.src)}`}
        onError={() => setShown((now) => (now.src === fallback ? now : { src: fallback, leaving: null }))} />
    </span>
  );
};

export default SidebarLogo;
