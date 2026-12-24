/**
 * Announcement banners: one image popup in the Customer panel, managed by
 * platform staff (routes/adminAnnouncements.js, routes/announcements.js).
 *
 * Status is worked out from the row and India's date, so a banner starts and
 * ends by itself: draft -> scheduled -> live -> ended. Two published banners may
 * not share a day for the same audience ('all' overlaps both).
 *
 * Who has seen what is kept on the server per person, version and login.
 */
const { Announcements, AnnouncementViews } = require('../models');
const { withLock } = require('../db/mongo');
const { runAsSystem } = require('./tenantContext');
const days = require('./indiaDates');
const images = require('./platformImages');
const workspaceType = require('./workspaceType');

const sys = (fn) => runAsSystem(fn, 'announcements');
const AUDIENCES = ['all', 'full', 'api_only'];
const FREQUENCIES = ['login', 'once'];
const MAX_TIMES = 50;
const FIELDS = ['title', 'alt', 'link', 'starts_on', 'ends_on', 'audience', 'frequency', 'max_times'];

class AnnouncementError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
const invalid = (message) => new AnnouncementError(400, message, 'ANNOUNCEMENT_INVALID');

// ── Checking what staff send ────────────────────────────────

/** https:// or a path inside the panel ("/billing"). Empty means no link. */
function cleanLink(value) {
  if (value === null || value === '') return null;
  const bad = invalid('The link must start with https:// or be a page of the panel, such as /billing');
  if (typeof value !== 'string') throw bad;
  const link = value.trim();
  if (!link) return null;
  // No backslash, space or control character: browsers read some of them as "/".
  if (link.length > 500 || /[\\\s\p{C}]/u.test(link)) throw bad;
  if (link.startsWith('/')) {
    if (link.startsWith('//')) throw bad;
    return link;
  }
  let url;
  try { url = new URL(link); } catch { throw bad; }
  if (!/^https:\/\//i.test(link) || url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw bad;
  return url.href;
}

const text = (value, label, max, { required = false } = {}) => {
  const clean = typeof value === 'string' ? value.replace(/[\p{C}]/gu, ' ').trim() : null;
  if (clean === null || clean.length > max || (required && !clean)) throw invalid(`${label} must have ${required ? '1 to' : 'at most'} ${max} characters`);
  return clean;
};
const oneOf = (value, options, label) => {
  if (!options.includes(value)) throw invalid(`Unknown ${label}`);
  return value;
};
const CLEAN = {
  title: (v) => text(v, 'The title', 120, { required: true }),
  alt: (v) => text(v, 'The image description', 300),
  link: cleanLink,
  starts_on: (v) => { if (v !== null && !days.isDay(v)) throw invalid('The start date is not valid'); return v; },
  ends_on: (v) => { if (v !== null && !days.isDay(v)) throw invalid('The end date is not valid'); return v; },
  audience: (v) => oneOf(v, AUDIENCES, 'audience'),
  frequency: (v) => oneOf(v, FREQUENCIES, 'way to show it'),
  max_times: (v) => { if (!Number.isInteger(v) || v < 1 || v > MAX_TIMES) throw invalid(`The maximum per person must be a whole number from 1 to ${MAX_TIMES}`); return v; },
};

function validate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid('Send the announcement as an object');
  const set = {};
  for (const [key, value] of Object.entries(body)) {
    if (!FIELDS.includes(key)) throw invalid(`Unknown field: ${key}`);
    set[key] = CLEAN[key](value);
  }
  if (!Object.keys(set).length) throw invalid('Nothing to save');
  return set;
}

// ── Status and overlaps ─────────────────────────────────────

function statusOf(row, now = new Date()) {
  if (!row.published) return 'draft';
  const today = days.dayOf(now);
  if (row.stopped_at || row.ends_on < today) return 'ended';
  return row.starts_on > today ? 'scheduled' : 'live';
}

const sameAudience = (a, b) => a === 'all' || b === 'all' || a === b;

// Everything a published banner needs, now that `row` would be published.
async function assertPublishable(row, now) {
  if (!row.image) throw invalid('Add an image first');
  if (!row.alt) throw invalid('Describe the image for people who cannot see it');
  if (!row.starts_on || !row.ends_on) throw invalid('Choose a start and an end date');
  if (row.ends_on < row.starts_on) throw invalid('The end date is before the start date');
  if (row.ends_on < days.dayOf(now)) throw invalid('The end date has passed');
  const others = await sys(() => Announcements.find({
    id: { $ne: row.id }, published: true, stopped_at: null, starts_on: { $lte: row.ends_on }, ends_on: { $gte: row.starts_on },
  }, { _id: 0 }).lean());
  const clash = others.find((other) => sameAudience(other.audience, row.audience));
  if (clash) throw new AnnouncementError(409, `"${clash.title}" is already planned from ${clash.starts_on} to ${clash.ends_on} for the same people. Only one can be live at a time.`, 'ANNOUNCEMENT_OVERLAP');
}

// Changes are made one at a time, so two staff cannot publish into the same days.
const exclusive = (fn) => withLock('platform-announcements', fn, { ttlMs: 20000, waitMs: 10000 });

async function byId(id) {
  const row = /^\d{1,9}$/.test(String(id)) ? await sys(() => Announcements.findOne({ id: Number(id) }, { _id: 0 }).lean()) : null;
  if (!row) throw new AnnouncementError(404, 'Announcement not found', 'ANNOUNCEMENT_NOT_FOUND');
  return row;
}

const write = (id, set) => sys(() => Announcements.findOneAndUpdate({ id }, { $set: { ...set, updated_at: new Date() } }, { new: true, projection: { _id: 0 } }).lean());

// ── Staff ───────────────────────────────────────────────────

const publicImage = (image) => image && ({ small: images.publicPath(image.small), large: images.publicPath(image.large), small_width: image.small_width, width: image.width, height: image.height });

async function countsOf(ids) {
  const rows = await sys(() => AnnouncementViews.aggregate([
    { $match: { announcement_id: { $in: ids } } },
    { $group: { _id: { a: '$announcement_id', u: '$user_id' }, closed: { $max: '$closed_at' }, clicked: { $max: '$clicked_at' } } },
    { $group: { _id: '$_id.a', seen: { $sum: 1 }, closed: { $sum: { $cond: ['$closed', 1, 0] } }, clicked: { $sum: { $cond: ['$clicked', 1, 0] } } } },
  ]));
  return new Map(rows.map(({ _id, seen, closed, clicked }) => [_id, { seen, closed, clicked }]));
}

const NO_COUNTS = { seen: 0, closed: 0, clicked: 0 };
const forStaff = (row, counts = NO_COUNTS) => ({
  id: row.id, title: row.title, alt: row.alt, link: row.link, starts_on: row.starts_on, ends_on: row.ends_on, audience: row.audience,
  frequency: row.frequency, max_times: row.max_times, image: publicImage(row.image), version: row.version, status: statusOf(row), counts,
  created_at: row.created_at, updated_at: row.updated_at,
});

async function list() {
  const rows = await sys(() => Announcements.find({}, { _id: 0 }).sort({ id: -1 }).limit(200).lean());
  const counts = await countsOf(rows.map((r) => r.id));
  return rows.map((row) => forStaff(row, counts.get(row.id)));
}

async function detail(row) {
  return forStaff(row, (await countsOf([row.id])).get(row.id));
}

async function create(body, userId) {
  const set = validate(body);
  if (!set.title) throw invalid('Give the announcement a title');
  const row = await sys(() => Announcements.create({ ...set, created_by: userId, created_at: new Date(), updated_at: new Date() }));
  return forStaff(row.toObject());
}

async function update(id, body, now = new Date()) {
  const set = validate(body);
  return exclusive(async () => {
    const row = await byId(id);
    if (row.published && !row.stopped_at) await assertPublishable({ ...row, ...set }, now);
    return { before: Object.fromEntries(Object.keys(set).map((k) => [k, row[k] ?? null])), after: set, announcement: await detail(await write(row.id, set)) };
  });
}

async function setImage(id, buffer) {
  await byId(id);
  const image = await images.saveBanner(buffer);
  let saved;
  await images.replace([image.small, image.large], () => exclusive(async () => {
    const row = await byId(id);
    saved = await write(row.id, { image });
    return row.image ? [row.image.small, row.image.large] : [];
  }));
  return detail(saved);
}

async function publish(id, now = new Date()) {
  return exclusive(async () => {
    const row = await byId(id);
    if (['scheduled', 'live'].includes(statusOf(row, now))) throw new AnnouncementError(409, 'This announcement is already published', 'ANNOUNCEMENT_PUBLISHED');
    await assertPublishable(row, now);
    return detail(await write(row.id, { published: true, stopped_at: null }));
  });
}

const needRunning = (row, now) => {
  if (!['scheduled', 'live'].includes(statusOf(row, now))) throw new AnnouncementError(409, 'This announcement is not running', 'ANNOUNCEMENT_NOT_RUNNING');
};

async function stop(id, now = new Date()) {
  return exclusive(async () => {
    const row = await byId(id);
    needRunning(row, now);
    return detail(await write(row.id, { stopped_at: now }));
  });
}

async function showAgain(id, now = new Date()) {
  return exclusive(async () => {
    const row = await byId(id);
    needRunning(row, now);
    return detail(await write(row.id, { version: row.version + 1 }));
  });
}

// ── Customers ───────────────────────────────────────────────

/**
 * What stands for "this login": the session row, or for tokens from before
 * sessions were kept the moment the token ends (the same in every tab, new
 * after the next login).
 */
const sessionKey = (req) => (req.authSession ? `s:${req.authSession.id}` : `t:${req.authTokenExpiresAt ? req.authTokenExpiresAt.getTime() : 0}`);

async function liveFor(tenant, now) {
  const today = days.dayOf(now);
  const type = workspaceType.typeOf(tenant);
  return sys(() => Announcements.findOne({
    published: true, stopped_at: null, starts_on: { $lte: today }, ends_on: { $gte: today }, audience: { $in: ['all', type] },
  }, { _id: 0 }).sort({ id: -1 }).lean());
}

// May this person see it in this login? Not after closing it here, never after
// clicking the link, and in at most max_times logins.
async function allowed(row, userId, key) {
  const views = await AnnouncementViews.find({ announcement_id: row.id, version: row.version, user_id: userId }, { _id: 0, session_key: 1, closed_at: 1, clicked_at: 1 }).lean();
  if (views.some((v) => v.clicked_at)) return false;
  const here = views.find((v) => v.session_key === key);
  if (here) return !here.closed_at;
  return views.length < (row.frequency === 'once' ? 1 : row.max_times);
}

/** The banner to show this person now, or null. Runs in the tenant context. */
async function current(req, now = new Date()) {
  const row = await liveFor(req.tenant, now);
  if (!row || !(await allowed(row, req.user.id, sessionKey(req)))) return null;
  return { id: row.id, version: row.version, alt: row.alt, link: row.link, image: publicImage(row.image) };
}

const EVENTS = { closed: 'closed_at', clicked: 'clicked_at' };

/** Called just before the popup opens. Returns whether it may open. */
async function seen(req, { id, version }, now = new Date()) {
  const row = await liveFor(req.tenant, now);
  if (!row || row.id !== id || row.version !== version) return false;
  const key = sessionKey(req);
  if (!(await allowed(row, req.user.id, key))) return false;
  try {
    await AnnouncementViews.create({ announcement_id: id, version, user_id: req.user.id, session_key: key, seen_at: now });
  } catch (error) {
    if (error.code !== 11000) throw error; // the other tab of this login was first
  }
  return true;
}

/** Closed or clicked. Only for a banner this login has seen. */
async function record(req, { id, version }, event, now = new Date()) {
  const field = EVENTS[event];
  const result = await AnnouncementViews.updateOne(
    { announcement_id: id, version, user_id: req.user.id, session_key: sessionKey(req), [field]: null },
    { $set: { [field]: now } },
  );
  return result.modifiedCount === 1;
}

module.exports = { AnnouncementError, cleanLink, validate, statusOf, list, create, update, setImage, publish, stop, showAgain, sessionKey, current, seen, record };
