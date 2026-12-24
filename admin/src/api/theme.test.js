import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cleanEffects, effectAt, untilNextChange } from '../theme/seasonal.js';
import { DEFAULT_THEME, MIN_CONTRAST, THEME_VARS, cleanTheme, contrast, pageBrand, themeVars } from '../theme/engine.js';

const theme = (changes) => ({ ...DEFAULT_THEME, ...changes });
// A coarse walk through all colours, plus greys and the hardest mid tones.
const steps = ['00', '2b', '55', '80', 'aa', 'd5', 'ff'];
const colors = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)))
  .concat(['#767676', '#777777', '#757575', '#064b4e', '#2563eb', '#ea580c']);

test('both apps use the same theme files', () => {
  for (const file of ['engine.js', 'runtime.js', 'theme.css', 'seasonal.js', 'effects.js', 'SeasonalEffect.jsx', 'SidebarLogo.jsx', 'AnnouncementPopup.jsx', 'announcement.css', 'NavBadge.jsx', 'navbadge.css']) {
    const read = (app) => readFileSync(new URL(`../../../${app}/src/theme/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(read('admin'), read('client'), file);
  }
});

test('the default theme changes nothing', () => {
  assert.deepEqual(themeVars(DEFAULT_THEME), {});
  assert.deepEqual(themeVars(cleanTheme(null)), {});
});

test('sidebar text reads on every colour, hover, active and noise shade', () => {
  for (const sidebarColor of colors) {
    for (const noiseEnabled of [false, true]) {
      const v = themeVars(theme({ sidebarColor, noiseEnabled }));
      const backgrounds = [v['--sidebar'], v['--sidebar-accent'], ...(noiseEnabled ? [v['--sidebar-glow'], v['--sidebar-shade']] : [])];
      for (const name of ['foreground', 'accent-foreground', 'item', 'muted', 'label', 'subtle']) {
        for (const bg of backgrounds) assert.ok(contrast(v[`--sidebar-${name}`], bg) >= MIN_CONTRAST, `${name} ${v[`--sidebar-${name}`]} on ${bg} (${sidebarColor})`);
      }
      for (const name of ['primary-foreground', 'active-subtle']) assert.ok(contrast(v[`--sidebar-${name}`], v['--sidebar-primary']) >= MIN_CONTRAST, `${name} ${sidebarColor}`);
      // The cream letter of the logo, on its tile or straight on the sidebar.
      assert.ok(contrast('#f9f4ec', v['--sidebar-logo'] || v['--sidebar']) >= 4, `logo ${sidebarColor}`);
    }
  }
});

test('page colours: only when applied; button text and links read', () => {
  assert.equal(pageBrand(theme({ sidebarColor: '#14264b', buttonColor: '#ff0000' })), null);
  assert.ok(!('--primary' in themeVars(theme({ sidebarColor: '#14264b' }))));
  assert.equal(pageBrand(theme({ applyToPage: true, buttonColor: '#aa3300' })).color, '#aa3300');
  for (const sidebarColor of colors) {
    const b = pageBrand(theme({ sidebarColor, applyToPage: true }));
    assert.equal(b.color, sidebarColor);
    assert.ok(contrast(b.foreground, b.color) >= MIN_CONTRAST, `button ${sidebarColor}`);
    assert.ok(contrast(b.foreground, b.hover) >= MIN_CONTRAST, `hover ${sidebarColor}`);
    for (const bg of ['#ffffff', b.tint]) assert.ok(contrast(b.text, bg) >= MIN_CONTRAST, `link ${sidebarColor}`);
  }
});

test('every variable is one that applyTheme clears, with a plain value', () => {
  const v = themeVars(theme({ sidebarColor: '#efe6d8', noiseEnabled: true, applyToPage: true }));
  for (const [name, value] of Object.entries(v)) {
    assert.ok(THEME_VARS.includes(name), name);
    assert.match(value, /^(#[0-9a-f]{6}|[\d.]+|normal|overlay|var\(--grain-(fine|medium|coarse)\))$/, name);
  }
});

test('cleanTheme drops anything that is not a valid setting', () => {
  assert.deepEqual(cleanTheme({ sidebarColor: 'red;}', noiseIntensity: 900, noiseSize: 'x', buttonColor: '#fff', css: 'x' }), { ...DEFAULT_THEME });
});

test('seasonal effects start and stop at the exact moment', () => {
  const [start, end] = ['2026-12-19T18:30:00.000Z', '2026-12-26T18:30:00.000Z'];
  const list = cleanEffects([{ effect: 'snow', intensity: 'low', starts_at: start, ends_at: end }, { effect: 'rain', intensity: 'low', starts_at: start, ends_at: end }, { effect: 'diya', intensity: 'low' }, null]);
  assert.equal(list.length, 1);
  assert.equal(effectAt(list, Date.parse(start) - 1), null);
  assert.equal(effectAt(list, Date.parse(start)).effect, 'snow');
  assert.equal(effectAt(list, Date.parse(end) - 1).effect, 'snow');
  assert.equal(effectAt(list, Date.parse(end)), null);
  assert.equal(untilNextChange(list, Date.parse(start) - 5), 5);
  assert.equal(untilNextChange(list, Date.parse(end)), null);
  assert.deepEqual(cleanEffects('x'), []);
});
