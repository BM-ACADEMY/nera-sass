/**
 * Theme engine: turns the saved settings of one panel (one sidebar colour, the
 * noise and an optional button colour) into the CSS variables both apps use.
 *
 * This file and theme.css are the same in admin/src/theme and client/src/theme
 * (admin/src/api/theme.test.js checks it): the admin panel's live preview must draw the
 * customer panel exactly as the customer panel draws itself.
 *
 * The defaults live in CSS. With the default theme nothing is set here, so the
 * panels look exactly as they did before themes existed.
 */

// Keep in step with DEFAULT_THEME in server/services/appearance.js.
export const DEFAULT_THEME = Object.freeze({
  sidebarColor: '#064b4d',
  noiseEnabled: false,
  noiseIntensity: 35,
  noiseSize: 'medium',
  applyToPage: false,
  buttonColor: null,
});
export const NOISE_SIZES = ['fine', 'medium', 'coarse'];

// WCAG AA for normal text.
export const MIN_CONTRAST = 4.5;

const WHITE = '#ffffff';
const BLACK = '#000000';

export const isHex = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

// Only known fields with valid values; anything else becomes the default.
export function cleanTheme(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  return {
    sidebarColor: isHex(t.sidebarColor) ? t.sidebarColor.toLowerCase() : DEFAULT_THEME.sidebarColor,
    noiseEnabled: t.noiseEnabled === true,
    noiseIntensity: Number.isInteger(t.noiseIntensity) && t.noiseIntensity >= 0 && t.noiseIntensity <= 100 ? t.noiseIntensity : DEFAULT_THEME.noiseIntensity,
    noiseSize: NOISE_SIZES.includes(t.noiseSize) ? t.noiseSize : DEFAULT_THEME.noiseSize,
    applyToPage: t.applyToPage === true,
    buttonColor: isHex(t.buttonColor) ? t.buttonColor.toLowerCase() : null,
  };
}

export const sameTheme = (a, b) => Object.keys(DEFAULT_THEME).every((key) => a[key] === b[key]);

// ── Colour maths ────────────────────────────────────────────

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// `amount` of `other` (0 to 1) mixed into `hex`.
export function mix(hex, other, amount) {
  const to = channels(other);
  return `#${channels(hex).map((c, i) => Math.round(c + (to[i] - c) * amount).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex) {
  const [r, g, b] = channels(hex).map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const readableOn = (color, backgrounds) => backgrounds.every((bg) => contrast(color, bg) >= MIN_CONTRAST);

// `color`, moved toward `pole` (black or white) until it reads on every background.
function readable(color, pole, backgrounds) {
  for (let step = 0; step < 20; step += 1) {
    const candidate = mix(color, pole, step / 20);
    if (readableOn(candidate, backgrounds)) return candidate;
  }
  return pole;
}

// White text when it reads well, else black (one of the two always does).
const textPole = (bg) => (contrast(WHITE, bg) >= MIN_CONTRAST ? WHITE : BLACK);
const opposite = (pole) => (pole === WHITE ? BLACK : WHITE);

// `bg` moved toward `toward` by `amount`, or less when text of `pole` would stop reading on it.
function shade(bg, toward, amount, pole) {
  for (let part = amount; part > 0.005; part -= amount / 8) {
    const candidate = mix(bg, toward, part);
    if (readableOn(pole, [candidate])) return candidate;
  }
  return bg;
}

// ── Sidebar ─────────────────────────────────────────────────

/**
 * The grain is neutral grey, blended with `overlay`, which shows less the
 * nearer a colour is to black or white. The opacity makes up for that, so one
 * intensity looks the same on every colour. Near-black and near-white, where
 * overlay does almost nothing, use plain transparency.
 */
function noiseVars(theme, base, pole) {
  if (!theme.noiseEnabled) return {};
  const level = channels(base).reduce((sum, c) => sum + c, 0) / 765;
  const response = 2 * Math.min(level, 1 - level);
  const flat = response < 0.16;
  const opacity = (theme.noiseIntensity / 100) * (flat ? 0.14 : Math.min(0.9, 0.17 / response));
  return {
    '--sidebar-glow': shade(base, WHITE, 0.13, pole),
    '--sidebar-shade': shade(base, BLACK, pole === WHITE ? 0.2 : 0.09, pole),
    '--noise-image': `var(--grain-${theme.noiseSize})`,
    '--noise-blend': flat ? 'normal' : 'overlay',
    '--noise-opacity': opacity.toFixed(3),
  };
}

function sidebarVars(theme) {
  const base = theme.sidebarColor;
  const pole = textPole(base);
  const noise = noiseVars(theme, base, pole);
  // The default colour keeps the hand-picked shades in the stylesheet.
  if (base === DEFAULT_THEME.sidebarColor) return noise;

  const onDark = pole === WHITE;
  // Hover goes a little toward the text colour, or away from it on mid tones
  // where that would cost legibility.
  let accent = mix(base, pole, onDark ? 0.09 : 0.08);
  if (!readableOn(pole, [accent])) accent = mix(base, opposite(pole), 0.16);
  const backgrounds = [base, accent, ...(theme.noiseEnabled ? [noise['--sidebar-glow'], noise['--sidebar-shade']] : [])];
  const text = (strength) => readable(mix(base, pole, strength), pole, backgrounds);

  // The active item: a near-white pill on dark colours, a dark one on light colours.
  const active = onDark ? mix(base, WHITE, 0.96) : mix(base, BLACK, 0.82);
  const activePole = textPole(active);
  const activeText = readable(onDark ? base : mix(base, WHITE, 0.9), activePole, [active]);

  return {
    '--sidebar': base,
    '--sidebar-foreground': text(0.96),
    '--sidebar-accent': accent,
    '--sidebar-accent-foreground': text(1),
    '--sidebar-primary': active,
    '--sidebar-primary-foreground': activeText,
    '--sidebar-border': mix(base, pole, 0.12),
    '--sidebar-ring': text(0.6),
    '--sidebar-item': text(0.9),
    '--sidebar-muted': text(0.65),
    '--sidebar-label': text(0.58),
    '--sidebar-subtle': text(0.6),
    '--sidebar-active-subtle': readable(mix(active, activePole, 0.6), activePole, [active]),
    // The logo is made for dark backgrounds: on a light sidebar it sits on a dark tile.
    ...(onDark ? {} : { '--sidebar-logo': active }),
    ...noise,
  };
}

// ── Page ────────────────────────────────────────────────────

/**
 * The page's brand colours, or null while the page keeps its own.
 * `color` fills buttons and `text` is for links on the white page: a light
 * brand colour is darkened there until it reads.
 */
export function pageBrand(theme) {
  if (!theme.applyToPage) return null;
  const color = theme.buttonColor || theme.sidebarColor;
  const pole = textPole(color);
  let hover = mix(color, BLACK, 0.12);
  if (luminance(color) < 0.02) hover = mix(color, WHITE, 0.14);
  if (!readableOn(pole, [hover])) hover = mix(color, opposite(pole), 0.12);
  const tint = mix(WHITE, color, 0.07);
  return {
    color,
    foreground: pole === WHITE ? WHITE : readable(mix(color, BLACK, 0.86), BLACK, [color, hover]),
    hover,
    text: readable(color, BLACK, [WHITE, '#f1f5f9', tint]),
    tint,
  };
}

function pageVars(theme) {
  const brand = pageBrand(theme);
  if (!brand) return {};
  return {
    '--primary': brand.color,
    '--primary-foreground': brand.foreground,
    '--primary-hover': brand.hover,
    '--primary-text': brand.text,
    '--ring': brand.text,
    '--brand-50': brand.tint,
    '--brand-200': mix(WHITE, brand.text, 0.25),
    '--brand-300': mix(WHITE, brand.text, 0.45),
    '--brand-600': brand.color,
    '--brand-hover': brand.hover,
    '--brand-text': brand.text,
  };
}

// The variables to set on :root for this theme; empty for the default one.
export const themeVars = (theme) => ({ ...sidebarVars(theme), ...pageVars(theme) });

// Every variable a theme can set.
export const THEME_VARS = [
  '--sidebar', '--sidebar-foreground', '--sidebar-accent', '--sidebar-accent-foreground', '--sidebar-primary',
  '--sidebar-primary-foreground', '--sidebar-border', '--sidebar-ring', '--sidebar-item', '--sidebar-muted',
  '--sidebar-label', '--sidebar-subtle', '--sidebar-active-subtle', '--sidebar-logo', '--sidebar-glow', '--sidebar-shade',
  '--noise-image', '--noise-blend', '--noise-opacity',
  '--primary', '--primary-foreground', '--primary-hover', '--primary-text', '--ring',
  '--brand-50', '--brand-200', '--brand-300', '--brand-600', '--brand-hover', '--brand-text',
];
