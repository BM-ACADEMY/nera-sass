/**
 * Sidebar counts and dots of both panels, in one request each
 * (GET /api/admin/nav/counts, GET /api/nav/counts).
 *
 * counts: a number of things that wait for an answer; it falls only when the
 *         work is done.
 * dots:   something new on a page this person has not opened since. Opening
 *         the page stores the time on the user (nav_seen.<page>), so the dot
 *         clears on every device. The first request ever starts from now: old
 *         payments and templates are not "new".
 *
 * Only pages this person may open are in the answer.
 */
const {
  BillingOrders, Clients, Conversations, Leads, MetaWhatsappTemplates, PlatformWaContacts, SalesTasks, Templates, Users, WaitlistSignups,
} = require('../models');
const { phoneTailRegex } = require('../db/mongo');
const { runAsSystem } = require('./tenantContext');
const { can, hasSection } = require('./permissions');
const workspaceType = require('./workspaceType');
const planAccess = require('./planAccess');
const supportTickets = require('./supportTickets');
const { notifyStaff, notifyWorkspace } = require('./realtime');

const MAX_UNLINKED = 200;

// ── Admin panel ─────────────────────────────────────────────

const STAFF_COUNTS = {
  inbox: ['platform.inbox', () => PlatformWaContacts.countDocuments({ unread_count: { $gt: 0 } })],
  support: ['platform.support', () => supportTickets.openCount()],
};
const STAFF_DOTS = {
  waitlist: ['platform.tenants.view', (since) => WaitlistSignups.exists({ created_at: { $gt: since } })],
  payments: ['platform.billing.view', (since) => BillingOrders.exists({ fulfilled_at: { $gt: since } })],
};

// ── Customer panel (tenant context) ─────────────────────────

/** Chats with unread messages, counted like the chat list: one per lead. */
async function unreadChats() {
  const rows = await Conversations.find({ unread_count: { $gt: 0 } }, { _id: 0, lead_id: 1, phone: 1 }).lean();
  const ids = [...new Set(rows.map((r) => r.lead_id).filter((id) => id != null))];
  // Chats without a lead id belong to the lead with that phone number.
  const phones = [...new Set(rows.filter((r) => r.lead_id == null && r.phone).map((r) => r.phone))].slice(0, MAX_UNLINKED);
  const wanted = [...(ids.length ? [{ id: { $in: ids } }] : []), ...phones.map((phone) => ({ phone: phoneTailRegex(phone) }))];
  return wanted.length ? Leads.countDocuments({ $or: wanted }) : 0;
}

/** A template that Meta approved or rejected after `since`. */
async function templateDecided(since) {
  const own = await Templates.exists({ $or: [{ status: 'approved', approved_at: { $gt: since } }, { status: 'rejected', rejected_at: { $gt: since } }] });
  if (own) return true;
  // Made on the Meta side: only in the shared cache, by this workspace's accounts.
  const wabas = (await Clients.distinct('wa_business_id')).filter(Boolean);
  if (!wabas.length) return false;
  return runAsSystem(() => MetaWhatsappTemplates.exists({ waba_id: { $in: wabas }, status: { $in: ['APPROVED', 'REJECTED'] }, reviewed_at: { $gt: since } }), 'nav-counts');
}

const WORKSPACE_COUNTS = {
  tasks: ['sales_tasks', () => SalesTasks.countDocuments({ unread: true, status: { $ne: 'completed' }, deleted_at: null })],
  inbox: ['inbox', unreadChats],
};
const WORKSPACE_DOTS = { templates: ['templates', templateDecided] };

// ── Both ────────────────────────────────────────────────────

const PANELS = {
  staff: { counts: STAFF_COUNTS, dots: STAFF_DOTS, allowed: (req, permission) => can(req.identity, permission) },
  workspace: { counts: WORKSPACE_COUNTS, dots: WORKSPACE_DOTS, allowed: (req, section) => workspaceType.sectionsAllowed(req.tenant, [section]) && hasSection(req.identity, section) },
};
const panelOf = (req) => (req.identity.kind === 'staff' ? PANELS.staff : PANELS.workspace);

async function seenTimes(userId, pages, now) {
  const user = await Users.findOne({ id: userId }, { _id: 0, nav_seen: 1 }).lean();
  const seen = { ...(user?.nav_seen || {}) };
  for (const page of pages.filter((p) => !seen[p])) {
    seen[page] = now;
    await Users.updateOne({ id: userId, [`nav_seen.${page}`]: { $exists: false } }, { $set: { [`nav_seen.${page}`]: now } });
  }
  return seen;
}

async function counts(req, now = new Date()) {
  const panel = panelOf(req);
  // No number and no dot on a section the plan does not include.
  const open = panel === PANELS.workspace ? await planAccess.openSections(req) : null;
  const pick = (defs) => Object.entries(defs).filter(([, [need]]) => panel.allowed(req, need) && (!open || open.has(need)));
  const dots = pick(panel.dots);
  const seen = await seenTimes(req.user.id, dots.map(([page]) => page), now);
  const [numbers, news] = await Promise.all([
    Promise.all(pick(panel.counts).map(async ([page, [, count]]) => [page, await count()])),
    Promise.all(dots.map(async ([page, [, isNew]]) => [page, Boolean(await isNew(new Date(seen[page])))])),
  ]);
  return { counts: Object.fromEntries(numbers), dots: Object.fromEntries(news) };
}

/** The person opened a page: its dot clears, on their other devices too. False when the page has no dot for them. */
async function markSeen(req, page, now = new Date()) {
  const panel = panelOf(req);
  if (typeof page !== 'string' || !Object.hasOwn(panel.dots, page) || !panel.allowed(req, panel.dots[page][0])) return false;
  await Users.updateOne({ id: req.user.id }, { $max: { [`nav_seen.${page}`]: now } });
  (panel === PANELS.staff ? notifyStaff : notifyWorkspace)('nav:changed', { user_id: req.user.id });
  return true;
}

/** The two routes, for a router that already checked the login. */
function register(router) {
  const handle = (fn) => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await fn(req, res);
    } catch (error) {
      console.error('[nav counts]', error.message);
      res.status(500).json({ error: 'The counts could not be loaded.' });
    }
  };
  router.get('/nav/counts', handle(async (req, res) => { res.json(await counts(req)); }));
  router.post('/nav/seen', handle(async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (Object.keys(body).length !== 1 || !(await markSeen(req, body.page))) return res.status(400).json({ error: 'Unknown page' });
    return res.json({ ok: true });
  }));
}

module.exports = { counts, markSeen, register };
