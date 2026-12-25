import { useEffect, useState } from 'react';
import { LOGO_HEIGHTS } from './runtime.js';

const BUNDLED_RATIO = 1.58; // width / height of the bundled logo, both apps
const RAIL_WIDTH = 40; // px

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
 * loaded shows the bundled logo.
 * `look`: { size, ratio } (runtime.js). The box is as tall as the size says and
 * as wide as the logo's shape, before the picture has arrived; on the icon rail
 * it fits in 40 px (theme.css). `scale`: for a small preview.
 * The same file in admin/src/theme and client/src/theme.
 */
const SidebarLogo = ({ src, fallback, look, scale = 1, alt = '', className = '' }) => {
  const ratioOf = (of) => (of === fallback ? BUNDLED_RATIO : look.ratio);
  const target = src || fallback;
  const [shown, setShown] = useState({ id: 0, src: target, ratio: ratioOf(target), leaving: null });
  const ratio = ratioOf(target);

  useEffect(() => {
    let live = true;
    load(target).then((ok) => {
      if (!live) return;
      const next = ok ? { src: target, ratio } : { src: fallback, ratio: BUNDLED_RATIO };
      setShown((now) => {
        if (now.src === next.src) return now.ratio === next.ratio ? now : { ...now, ratio: next.ratio };
        // A picture that is being cropped follows the pointer without a fade.
        if (now.src.startsWith('data:') && next.src.startsWith('data:')) return { ...now, ...next, leaving: null };
        return { id: now.id + 1, ...next, leaving: still() ? null : now.src };
      });
    });
    return () => { live = false; };
  }, [target, fallback, ratio]);

  const height = LOGO_HEIGHTS[look.size] * scale;
  const railWidth = Math.min(RAIL_WIDTH, LOGO_HEIGHTS[look.size] * shown.ratio) * scale;
  const px = (value) => `${Math.round(value * 10) / 10}px`;
  const box = { '--logo-w': px(height * shown.ratio), '--logo-h': px(height), '--logo-rail-w': px(railWidth), '--logo-rail-h': px(railWidth / shown.ratio) };

  // The bundled logo is made for dark backgrounds and gets a dark tile on a
  // light sidebar; an uploaded one brings its own background.
  const layer = (of) => `absolute inset-0 size-full object-contain ${of === fallback ? 'bg-sidebar-logo' : ''}`;
  return (
    <span style={box} className={`sidebar-logo relative block shrink-0 overflow-hidden ${className}`}>
      {shown.leaving && (
        <img key={`out-${shown.id}`} src={shown.leaving} alt="" aria-hidden="true" className={`logo-leaving ${layer(shown.leaving)}`}
          onAnimationEnd={() => setShown((now) => ({ ...now, leaving: null }))} />
      )}
      <img key={shown.id} src={shown.src} alt={alt} className={`${shown.leaving ? 'logo-entering' : ''} ${layer(shown.src)}`}
        onError={() => setShown((now) => (now.src === fallback ? now : { id: now.id + 1, src: fallback, ratio: BUNDLED_RATIO, leaving: null }))} />
    </span>
  );
};

export default SidebarLogo;
