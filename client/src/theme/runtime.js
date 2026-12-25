/**
 * Loads and applies this app's look: colours, sidebar logo and seasonal
 * effects. The last known one is kept in localStorage with its variables; a
 * small script in index.html sets them before the first paint. The app never
 * waits for the server: if the look cannot be loaded, the kept or default one
 * stays.
 */
import { DEFAULT_THEME, THEME_VARS, cleanTheme, themeVars } from './engine.js';
import { cleanEffects } from './seasonal.js';

// index.html reads the same key.
export const THEME_CACHE_KEY = 'getnera_theme';
const EFFECTS_OFF_KEY = 'getnera_effects_off';
// px: the logo's height in the open sidebar, and its widest shape there and on the icon rail.
export const LOGO_HEIGHTS = { small: 36, medium: 46, large: 58 };
export const LOGO_RATIOS = { square: [1, 1], wide: [1.2, 2.2] }; // width / height, as on the server
export const DEFAULT_LOOK = Object.freeze({ size: 'medium', shape: 'square', ratio: 1 });
const LOGO_PATH = /^\/uploads\/platform\/[a-f0-9]{32}\.webp$/;

let current = DEFAULT_THEME;
let vars = {};
let logo = null; // the server's path, null for the bundled logo
let look = DEFAULT_LOOK; // the logo's size and shape
let effects = [];
let base = ''; // the server's address without /api
const listeners = new Set();
const changed = () => listeners.forEach((listener) => listener());

const cleanLogo = (raw) => (typeof raw === 'string' && LOGO_PATH.test(raw) ? raw : null);
export const logoUrl = (path) => (cleanLogo(path) ? base + path : null);

// Size and shape of a logo; older cached data and older servers have none.
export function cleanLook(raw) {
  const { size, shape, ratio } = raw || {};
  const range = Object.hasOwn(LOGO_RATIOS, shape) ? LOGO_RATIOS[shape] : null;
  const fits = range && ratio >= range[0] - 0.01 && ratio <= range[1] + 0.01;
  return {
    size: Object.hasOwn(LOGO_HEIGHTS, size) ? size : DEFAULT_LOOK.size,
    shape: fits ? shape : DEFAULT_LOOK.shape,
    ratio: fits ? ratio : DEFAULT_LOOK.ratio,
  };
}

export const getTheme = () => current;
export const getLogo = () => logoUrl(logo);
export const getLogoLook = () => look;
export const getEffects = () => effects;
export function subscribeTheme(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// "Turn off effects" in the profile menu: this device only.
let effectsOff = false;
try {
  effectsOff = localStorage.getItem(EFFECTS_OFF_KEY) === '1';
} catch {
  // Storage is blocked: effects stay on.
}
export const getEffectsOff = () => effectsOff;
export function setEffectsOff(off) {
  effectsOff = off;
  try {
    if (off) localStorage.setItem(EFFECTS_OFF_KEY, '1');
    else localStorage.removeItem(EFFECTS_OFF_KEY);
  } catch {
    // Lasts until the page is closed.
  }
  changed();
}

function readCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_CACHE_KEY));
    return saved?.theme ? saved : null;
  } catch {
    return null;
  }
}

function keep() {
  try {
    localStorage.setItem(THEME_CACHE_KEY, JSON.stringify({ theme: current, vars, logo, look, effects }));
  } catch {
    // Storage is full or blocked: the look loads again next time.
  }
  changed();
}

// Shows `raw` in this app from now on.
export function applyTheme(raw) {
  const theme = cleanTheme(raw);
  vars = themeVars(theme);
  const { style } = document.documentElement;
  for (const name of THEME_VARS) {
    if (vars[name] === undefined) style.removeProperty(name);
    else style.setProperty(name, vars[name]);
  }
  current = theme;
  keep();
}

export function applyLogo(path, raw) {
  const next = cleanLook(raw);
  if (JSON.stringify(next) !== JSON.stringify(look)) look = next;
  logo = cleanLogo(path);
  keep();
}

export function applyEffects(list) {
  const next = cleanEffects(list);
  if (JSON.stringify(next) !== JSON.stringify(effects)) effects = next;
  keep();
}

async function load(panel) {
  // no-cache: ask the server every time (a small 304 when nothing changed),
  // so a refresh always shows the latest look.
  const res = await fetch(`${base}/api/public/appearance/${panel}`, { cache: 'no-cache', signal: AbortSignal.timeout(8000) });
  return res.ok ? res.json() : null;
}

// `panel`: 'customer' | 'admin'; `apiUrl`: the server's address without /api.
export async function startTheme(panel, apiUrl) {
  base = apiUrl;
  const cached = readCache();
  if (cached) {
    logo = cleanLogo(cached.logo);
    look = cleanLook(cached.look);
    effects = cleanEffects(cached.effects);
    applyTheme(cached.theme);
  }
  const before = { theme: current, logo, look, effects };
  try {
    const body = await load(panel);
    if (!body?.theme) return;
    // `before`: something saved while this was loading is newer than this answer.
    if (current === before.theme) applyTheme(body.theme);
    if (logo === before.logo && look === before.look) applyLogo(body.logo, body.logo_look);
    if (effects === before.effects) applyEffects(body.effects);
  } catch {
    // Offline, slow or not running: keep the look already shown.
  }
}

// After staff save a schedule: the same exact moments the server sends to everyone.
export async function reloadEffects(panel) {
  try {
    const body = await load(panel);
    if (body) applyEffects(body.effects);
  } catch {
    // It shows after the next refresh.
  }
}
