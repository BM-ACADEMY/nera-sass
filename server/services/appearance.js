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

const settingsOf = (stored) => ({ ...themeOf(stored), updated_by: stored?.updated_by ?? null, updated_at: stored?.updated_at ?? null });

async function allSettings() {
  const row = await load();
  return Object.fromEntries(PANELS.map((panel) => [panel, settingsOf(row?.[panel])]));
}

async function saveTheme(panel, theme, userId) {
  const next = { ...theme, updated_by: userId, updated_at: new Date() };
  const write = () => PlatformAppearance.updateOne({ key: KEY }, { $set: { [panel]: next } }, { upsert: true });
  // Two first saves at the same moment both try to insert the row.
  await write().catch((error) => { if (error.code !== 11000) throw error; return write(); });
  return settingsOf(next);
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
  isPanel, validateTheme, publicTheme, allSettings, saveTheme, issueUnlockToken, isUnlocked,
};
