/**
 * Loads and applies this app's theme. The last known theme is kept in
 * localStorage with its variables; a small script in index.html sets them
 * before the first paint. The app never waits for the server: if the theme
 * cannot be loaded, the kept or default one stays.
 */
import { DEFAULT_THEME, THEME_VARS, cleanTheme, themeVars } from './engine.js';

// index.html reads the same key.
export const THEME_CACHE_KEY = 'getnera_theme';

let current = DEFAULT_THEME;
const listeners = new Set();

export const getTheme = () => current;
export function subscribeTheme(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_CACHE_KEY));
    return saved?.theme ? cleanTheme(saved.theme) : null;
  } catch {
    return null;
  }
}

// Shows `raw` in this app from now on.
export function applyTheme(raw) {
  const theme = cleanTheme(raw);
  const vars = themeVars(theme);
  const { style } = document.documentElement;
  for (const name of THEME_VARS) {
    if (vars[name] === undefined) style.removeProperty(name);
    else style.setProperty(name, vars[name]);
  }
  try {
    localStorage.setItem(THEME_CACHE_KEY, JSON.stringify({ theme, vars }));
  } catch {
    // Storage is full or blocked: the theme loads again next time.
  }
  current = theme;
  listeners.forEach((listener) => listener());
}

// `panel`: 'customer' | 'admin'; `apiUrl`: the server's address without /api.
export async function startTheme(panel, apiUrl) {
  const cached = readCache();
  if (cached) applyTheme(cached);
  const before = current;
  try {
    // no-cache: ask the server every time (a small 304 when nothing changed),
    // so a refresh always shows the latest theme.
    const res = await fetch(`${apiUrl}/api/public/appearance/${panel}`, { cache: 'no-cache', signal: AbortSignal.timeout(8000) });
    const body = res.ok ? await res.json() : null;
    // `before`: a theme saved while this was loading is newer than this answer.
    if (body?.theme && current === before) applyTheme(body.theme);
  } catch {
    // Offline, slow or not running: keep the theme already shown.
  }
}
