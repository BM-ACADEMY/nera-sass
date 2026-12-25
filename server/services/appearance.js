/**
 * Theme of the Customer panel and the Admin panel (admin panel >
 * Customization): validation, storage and the page's password lock.
 *
 * Only plain values are stored (hex colours, numbers, switches). The apps work
 * out every CSS variable from them (src/theme/engine.js), so no CSS is ever
 * accepted or returned here.
 *
 * Unlocking: POST /api/admin/appearance/unlock checks the signed-in person's
 * own password and returns a short-lived signed token. It is tied to the user,
 * their token version (a password change ends it) and the signed-in session,
 * and its `typ` keeps it from ever working as a login token.
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { PlatformAppearance } = require('../models');
const { jwtSecret, bearerToken } = require('../middleware/authMiddleware');
const images = require('./platformImages');
const { isDay, startOfDay, endOfDay } = require('./indiaDates');

const PANELS = ['customer', 'admin'];
const NOISE_SIZES = ['fine', 'medium', 'coarse'];
const UNLOCK_MINUTES = 15;
const UNLOCK_TYPE = 'appearance_unlock';
const KEY = 'platform';

// The look before this page existed. Keep in step with DEFAULT_THEME in
// admin/src/theme/engine.js and client/src/theme/engine.js.
const DEFAULT_THEME = Object.freeze({
  sidebarColor: '#064b4d',
  noiseEnabled: false,
  noiseIntensity: 35,
  noiseSize: 'medium',
  applyToPage: false,
  buttonColor: null,
});
const FIELDS = Object.keys(DEFAULT_THEME);

class AppearanceError extends Error {
  constructor(message, fields) {
    super(message);
    this.status = 400;
    this.code = 'APPEARANCE_INVALID';
    this.details = fields;
  }
}

const isPanel = (panel) => PANELS.includes(panel);
const isHex = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const isSwitch = (value) => typeof value === 'boolean';

const RULES = {
  sidebarColor: [isHex, 'Use a 6-digit hex colour, like #064b4d.'],
  noiseEnabled: [isSwitch, 'Must be on or off.'],
  noiseIntensity: [(v) => Number.isInteger(v) && v >= 0 && v <= 100, 'Use a whole number from 0 to 100.'],
  noiseSize: [(v) => typeof v === 'string' && NOISE_SIZES.includes(v), 'Use fine, medium or coarse.'],
  applyToPage: [isSwitch, 'Must be on or off.'],
  buttonColor: [(v) => v === null || isHex(v), 'Use a 6-digit hex colour, or leave it the same as the sidebar.'],
};

// The full set of fields, each valid, and nothing else.
function validateTheme(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppearanceError('Send the theme settings.');
  const errors = {};
  for (const key of Object.keys(body)) if (!FIELDS.includes(key)) errors[key] = 'Unknown setting.';
  for (const key of FIELDS) {
    const [valid, message] = RULES[key];
    if (!Object.hasOwn(body, key) || !valid(body[key])) errors[key] = message;
  }
  if (Object.keys(errors).length) throw new AppearanceError('Some theme settings are not valid.', errors);
  return {
    ...Object.fromEntries(FIELDS.map((key) => [key, body[key]])),
    sidebarColor: body.sidebarColor.toLowerCase(),
    buttonColor: body.buttonColor === null ? null : body.buttonColor.toLowerCase(),
  };
}

// What the apps get. A stored row that is missing or no longer valid reads as
// the default, so a bad row can never reach a page.
function themeOf(stored) {
  if (!stored) return { ...DEFAULT_THEME };
  try {
    return validateTheme(Object.fromEntries(FIELDS.map((key) => [key, stored[key]])));
  } catch {
    return { ...DEFAULT_THEME };
  }
}

const load = () => PlatformAppearance.findOne({ key: KEY }, { _id: 0 }).lean();

async function publicTheme(panel) {
  return themeOf((await load())?.[panel]);
}

// Everything a panel loads at startup, and nothing about who changed it.
async function publicAppearance(panel) {
  const row = await load();
  return { theme: themeOf(row?.[panel]), ...logoOf(row, panel), effects: publicEffects(row?.[`${panel}_effects`]) };
}

const settingsOf = (stored) => ({ ...themeOf(stored), updated_by: stored?.updated_by ?? null, updated_at: stored?.updated_at ?? null });

async function allSettings() {
  const row = await load();
  const each = (value) => Object.fromEntries(PANELS.map((panel) => [panel, value(panel)]));
  return {
    ...each((panel) => settingsOf(row?.[panel])),
    logos: each((panel) => logoOf(row, panel)),
    effects: each((panel) => storedEffects(row?.[`${panel}_effects`])),
  };
}

// Sets fields of the row and returns the row as it was before.
async function setFields(fields) {
  const write = () => PlatformAppearance.findOneAndUpdate({ key: KEY }, { $set: fields }, { upsert: true, new: false, projection: { _id: 0 } }).lean();
  // Two first saves at the same moment both try to insert the row.
  return write().catch((error) => { if (error.code !== 11000) throw error; return write(); });
}

async function saveTheme(panel, theme, userId) {
  const next = { ...theme, updated_by: userId, updated_at: new Date() };
  await setFields({ [panel]: next });
  return settingsOf(next);
}

// ── Logo ────────────────────────────────────────────────────

const LOGO_SIZES = ['small', 'medium', 'large'];
const SIZE_ERROR = 'Choose Small, Medium or Large.';
const isSize = (value) => typeof value === 'string' && LOGO_SIZES.includes(value);
const isShape = (value) => typeof value === 'string' && Object.hasOwn(images.LOGO_RATIOS, value);

// The logo of one panel as the apps get it. `logo` is null for the bundled one.
// A logo saved before sizes and shapes existed is a square one in the default size.
function logoOf(row, panel) {
  const stored = row?.[`${panel}_logo`];
  const size = row?.[`${panel}_logo_size`];
  const [least, most] = images.LOGO_RATIOS[isShape(stored?.shape) ? stored.shape : 'square'];
  const valid = isShape(stored?.shape) && stored.ratio >= least - 0.01 && stored.ratio <= most + 0.01;
  return {
    logo: images.publicPath(stored?.file),
    logo_look: { size: isSize(size) ? size : 'medium', shape: valid ? stored.shape : 'square', ratio: valid ? stored.ratio : 1 },
  };
}

function validateLogoSize(body) {
  if (!body || typeof body !== 'object' || Object.keys(body).join() !== 'size' || !isSize(body.size)) throw new AppearanceError('The logo size is not valid.', { size: SIZE_ERROR });
  return body.size;
}

// The form fields sent with a logo: `crop` (JSON), `shape`, `size` and `background`.
function validateLogoOptions(body) {
  const { crop, background, shape, size, ...rest } = body || {};
  const errors = Object.fromEntries(Object.keys(rest).map((key) => [key, 'Unknown setting.']));
  let area = null;
  if (crop !== undefined) {
    try {
      area = JSON.parse(crop);
    } catch {
      area = undefined;
    }
    const keys = area && typeof area === 'object' && !Array.isArray(area) ? Object.keys(area).sort().join() : '';
    if (keys !== 'height,width,x,y' || !Object.values(area).every(Number.isFinite)) errors.crop = 'Choose the part of the image to use.';
  }
  if (shape !== undefined && !isShape(shape)) errors.shape = 'Choose Square or Wide.';
  if (size !== undefined && !isSize(size)) errors.size = SIZE_ERROR;
  if (background !== undefined && background !== 'none' && !isHex(background)) errors.background = 'Use a 6-digit hex colour, or none.';
  if (Object.keys(errors).length) throw new AppearanceError('Some logo settings are not valid.', errors);
  return { crop: area, shape, size, background: background && background !== 'none' ? background : null };
}

// Puts `made` (from platformImages.saveLogo) in use; null brings the bundled
// logo back. Without a `size` the panel keeps the one it has.
async function saveLogo(panel, made, userId, { shape = 'square', size } = {}) {
  const next = made ? { file: made.file, shape, ratio: made.ratio, updated_by: userId, updated_at: new Date() } : null;
  const fields = { [`${panel}_logo`]: next, ...(size && { [`${panel}_logo_size`]: size }) };
  let before;
  await images.replace(made ? [made.file] : [], async () => {
    before = await setFields(fields);
    return before?.[`${panel}_logo`]?.file;
  });
  return logoOf({ ...before, ...fields }, panel);
}

async function saveLogoSize(panel, size) {
  const fields = { [`${panel}_logo_size`]: size };
  return logoOf({ ...(await setFields(fields)), ...fields }, panel);
}

// ── Seasonal effects ────────────────────────────────────────

const EFFECTS = ['snow', 'fireworks', 'pongal', 'tricolour', 'moon', 'diya'];
const INTENSITIES = ['low', 'medium', 'high'];
const MAX_EFFECTS = 20;
const EFFECT_RULES = {
  effect: [(v) => EFFECTS.includes(v), 'Choose an effect.'],
  start: [isDay, 'Choose a start date.'],
  end: [isDay, 'Choose an end date.'],
  intensity: [(v) => INTENSITIES.includes(v), 'Choose Low, Medium or High.'],
  enabled: [isSwitch, 'Must be on or off.'],
};

// The whole schedule of one panel, sorted by start date.
function validateEffects(body) {
  const list = body?.effects;
  if (!Array.isArray(list) || Object.keys(body).length !== 1) throw new AppearanceError('Send the list of effects.');
  if (list.length > MAX_EFFECTS) throw new AppearanceError(`Schedule at most ${MAX_EFFECTS} effects.`);
  const errors = {};
  list.forEach((item, index) => {
    const row = item && typeof item === 'object' && !Array.isArray(item) ? item : {};
    const bad = {};
    for (const key of Object.keys(row)) if (!Object.hasOwn(EFFECT_RULES, key)) bad[key] = 'Unknown setting.';
    for (const [key, [valid, message]] of Object.entries(EFFECT_RULES)) if (!valid(row[key])) bad[key] = message;
    if (!bad.start && !bad.end && row.end < row.start) bad.end = 'The end date is before the start date.';
    if (Object.keys(bad).length) errors[index] = bad;
  });
  if (Object.keys(errors).length) throw new AppearanceError('Some effects are not valid.', errors);
  const sorted = list.map((row, index) => ({ row, index })).sort((a, b) => (a.row.start < b.row.start ? -1 : 1));
  sorted.forEach(({ row, index }, at) => {
    if (at && row.start <= sorted[at - 1].row.end) errors[index] = { start: 'These dates overlap another effect.' };
  });
  if (Object.keys(errors).length) throw new AppearanceError('Two effects have overlapping dates.', errors);
  return sorted.map(({ row }) => Object.fromEntries(Object.keys(EFFECT_RULES).map((key) => [key, row[key]])));
}

function storedEffects(stored) {
  try {
    return validateEffects({ effects: stored || [] });
  } catch {
    return [];
  }
}

// What the panels get: exact start and end moments, so an open tab starts and
// stops an effect by itself. Ended and switched-off ones are left out.
const publicEffects = (stored, now = Date.now()) => storedEffects(stored)
  .filter((row) => row.enabled && endOfDay(row.end).getTime() > now)
  .map((row) => ({ effect: row.effect, intensity: row.intensity, starts_at: startOfDay(row.start).toISOString(), ends_at: endOfDay(row.end).toISOString() }));

// Returns the schedule before and after.
async function saveEffects(panel, effects) {
  const before = await setFields({ [`${panel}_effects`]: effects });
  return { from: storedEffects(before?.[`${panel}_effects`]), to: effects };
}

// ── Password lock ───────────────────────────────────────────

// The signed-in session; login tokens from before sessions existed carry no
// session id, so the login token itself stands in for it. Hashed either way.
const sessionKey = (req) => crypto.createHash('sha256').update(`appearance:${req.authSessionId || bearerToken(req)}`).digest('base64url');

function issueUnlockToken(user, req) {
  const token = jwt.sign(
    { id: user.id, tv: Number(user.token_version || 0), sk: sessionKey(req), typ: UNLOCK_TYPE },
    jwtSecret(),
    { expiresIn: UNLOCK_MINUTES * 60 },
  );
  return { token, expires_in: UNLOCK_MINUTES * 60 };
}

// `tokenVersion`: the account's current one, as just read by staffAuth.
function isUnlocked(token, req, tokenVersion) {
  if (typeof token !== 'string' || !token) return false;
  let claims;
  try {
    claims = jwt.verify(token, jwtSecret());
  } catch {
    return false;
  }
  return claims.typ === UNLOCK_TYPE && claims.id === req.user.id && claims.tv === tokenVersion && claims.sk === sessionKey(req);
}

module.exports = {
  PANELS, DEFAULT_THEME, UNLOCK_MINUTES, AppearanceError,
  isPanel, validateTheme, publicTheme, publicAppearance, publicEffects, allSettings, saveTheme,
  validateLogoOptions, validateLogoSize, saveLogo, saveLogoSize, validateEffects, saveEffects, issueUnlockToken, isUnlocked,
};
