/**
 * Platform admin API (/api/admin), platform staff only (plans A8, O1, U6, U12,
 * A1/A3/A6 for staff, T10 viewer). Mounted with staffAuth(), so every request
 * runs in the system context; tenant data is always read through
 * runAsTenant(tenantId) for the one tenant being managed.
 */
const express = require('express');
const { BillingOrders, Tenants, Users, Clients, Invitations, AuditEvents, WorkflowLogs, AiDecisions, Leads, Conversations, Messages, Campaigns, MetaWhatsappPhoneNumbers } = require('../models');
const { runAsSystem, runAsTenant } = require('../services/tenantContext');
const { can, describeUser } = require('../services/permissions');
const { computeLifecycle } = require('../services/lifecycle');
const { seatUsage } = require('../services/entitlements');
const { sanitizeClient } = require('../services/clientSecrets');
const { escapeRegex } = require('../db/mongo');
const provisioning = require('../services/provisioning');
const messagingApiGate = require('../services/messagingApiGate');
const { isPlatformPhoneId } = require('../services/platformInbox');
const workspaceType = require('../services/workspaceType');
const { confirmPassword } = require('../services/stepUp');
const messagingApiRules = require('../services/messagingApiRules');
const messagingApiUsage = require('../services/messagingApiUsage');
const billingSubscriptions = require('../services/billing/subscriptions');
const alerts = require('../services/alerts');
const otpLimits = require('../services/otpLimits');
const invitations = require('../services/invitations');
const userAdmin = require('../services/userAdmin');
const teamMembers = require('../services/teamMembers');
const tenantData = require('../services/tenantData');
const appealEvidence = require('../services/appealEvidence');
const audit = require('../services/audit');
const activity = require('../services/activity');
const authController = require('../controllers/authController');
const { assertPhoneNumberAvailable } = require('../services/whatsappIdentity');
const createMetaInventoryRouter = require('./adminMetaInventory');
const { logScope } = require('../services/workflowLog');
const n8nApi = require('../services/n8nApi');
const billing = require('../services/billing');
const paidPeriods = require('../services/billing/paidPeriods');
const launchOffers = require('../services/launchOffers');
const workspaceWelcome = require('../services/workspaceWelcome');
const assistant = require('../services/assistant');
const planAccess = require('../services/planAccess');

function fail(res, error) {
  if (error.status && error.status < 500) return res.status(error.status).json({ error: error.message, details: error.details, code: error.code });
  // Deliberate "temporarily unavailable" answers from our services (for
  // example the plan catalogue not being loaded) keep their message.
  if ((error.status === 503 && error instanceof provisioning.ProvisioningError) || error instanceof n8nApi.N8nApiError) {
    return res.status(503).json({ error: error.message });
  }
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || 'field';
    return res.status(409).json({ error: `A record with this ${field} already exists` });
  }
  console.error('[admin]', error.message);
  return res.status(500).json({ error: 'Server error' });
}

const permit = (permission) => (req, res, next) => (can(req.identity, permission)
  ? next()
  : res.status(403).json({ error: 'You do not have permission to do this', permission }));

const staffActor = (req) => ({ id: req.user.id, kind: 'staff', role: req.identity.staffRole, name: req.user.name });
const tenantIdParam = (req) => Number(req.params.id);

async function loadTenant(id) {
  return runAsSystem(() => Tenants.findOne({ id: Number(id) }, { _id: 0 }).lean(), 'admin');
}

async function tenantSummary(tenant) {
  const [seats, owner, brand] = await Promise.all([
    seatUsage(tenant.id),
    tenant.owner_user_id ? runAsSystem(() => Users.findOne({ id: tenant.owner_user_id }, { _id: 0, id: 1, name: 1, email: 1 }).lean(), 'admin') : null,
    runAsTenant(tenant.id, () => Clients.findOne({}, { _id: 0, id: 1, name: 1, whatsapp_status: 1, whatsapp_number: 1, phone_number_id: 1, wa_token_last4: 1, wa_access_token_enc: 1 }).lean()),
  ]);
  const lifecycle = computeLifecycle(tenant);
  return {
    id: tenant.id,
    name: tenant.name,
    status: tenant.status,
    lifecycle_state: lifecycle.state,
    access: lifecycle.access,
    owner: owner || null,
    users: { active: seats.activeUsers, pending_invitations: seats.pendingInvitations },
    brand: brand ? sanitizeClient(brand) : null,
    created_at: tenant.created_at,
  };
}

function createAdminRouter({ verifyClientWhatsApp, metaInventory } = {}) {
  const router = express.Router();

  router.get('/me', (req, res) => res.json({ user: req.user, assistant_enabled: assistant.enabled() && can(req.identity, 'platform.tenants.view'), permissions: Object.fromEntries(
    ['platform.tenants.view', 'platform.tenants.manage', 'platform.tenants.export', 'platform.tenants.delete', 'platform.tenants.create', 'platform.users.manage', 'platform.staff.manage', 'platform.audit.view', 'platform.meta', 'platform.meta.admin', 'platform.inbox', 'platform.campaigns', 'platform.billing.view', 'platform.billing.manage', 'platform.openrouter.view', 'platform.appearance.manage', 'platform.announcements.manage', 'platform.support']
      .map((p) => [p, can(req.identity, p)]),
  ) }));

  // Getnera AI, the assistant in the admin panel.
  router.post('/assistant/ask', permit('platform.tenants.view'), assistant.handler('admin'));

  // Platform Meta WhatsApp inventory (founder/ops; registration and cache
  // clearing founder only). Never writes a brand's number or credentials.
  if (metaInventory) router.use('/meta/whatsapp', createMetaInventoryRouter({ ...metaInventory, permit, fail }));
  // A workspace's WhatsApp Business profile (synced with Meta).
  require('./adminWhatsappProfile')(router, { permit, fail, metaGraphVersion: metaInventory?.metaGraphVersion });
  // The platform's own WhatsApp inbox (admin panel WhatsApp Chat).
  require('./adminInbox')(router, { permit, fail });
  // Customer support tickets.
  require('./adminSupport')(router, { permit, fail });
  require('./adminCampaigns')(router, { permit, fail });
  // Theme of the Customer and Admin panels (Customization).
  require('./adminAppearance')(router, { permit, fail });
  require('./adminPlans')(router, { permit, fail });
  require('./adminAnnouncements')(router, { permit, fail });
  // Sidebar numbers and dots: each only for staff who may open that page.
  require('../services/navCounts').register(router);
  require('./adminTemplates')(router, { permit, fail, metaGraphVersion: metaInventory?.metaGraphVersion });

  // ── Tenants ───────────────────────────────────────────────
  // Waitlist sign-ups from getnera.in (#515), newest first.
  router.get('/waitlist', permit('platform.tenants.view'), async (req, res) => {
    try {
      const { WaitlistSignups } = require('../models');
      const rows = await WaitlistSignups.find({}, { _id: 0 }).sort({ created_at: -1 }).limit(500).lean();
      res.json({ signups: rows, total: await WaitlistSignups.countDocuments({}), offers: await launchOffers.summary() });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/waitlist/:id/whatsapp-prepaid', permit('platform.billing.manage'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1 || req.body?.confirmed !== true) return res.status(400).json({ error: 'Confirm the six-month prepayment first.' });
    try {
      const row = await require('../models').WaitlistSignups.findOne({ id, opt_in: true }).lean();
      if (!row) return res.status(404).json({ error: 'Waitlist entry not found.' });
      if (!await launchOffers.record(row, req.user.id)) return res.status(409).json({ error: 'This business is already counted or all 50 places are taken.' });
      res.status(201).json({ ok: true });
    } catch (error) { return fail(res, error); }
  });

  router.get('/tenants', permit('platform.tenants.view'), async (req, res) => {
    try {
      const filter = { status: { $ne: 'deleted' } };
      if (req.query.include_deleted === 'true') delete filter.status;
      if (req.query.search) filter.name = { $regex: escapeRegex(String(req.query.search)), $options: 'i' };
      const tenants = await Tenants.find(filter, { _id: 0 }).sort({ created_at: -1 }).limit(500).lean();
      let rows = await Promise.all(tenants.map(tenantSummary));
      if (req.query.state) rows = rows.filter((row) => row.lifecycle_state === req.query.state);
      return res.json({ tenants: rows, total: rows.length });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Creating a workspace: Admin (Owner) only. There are no plans; the
  // workspace has full access with no expiry and no limits.
  router.post('/tenants', permit('platform.tenants.create'), async (req, res) => {
    try {
      const body = req.body || {};
      // Staff set the owner's password here and hand it over themselves; the
      // admin panel never sends an invitation email.
      if (typeof body.owner_password !== 'string' || !body.owner_password) {
        return res.status(400).json({ error: 'Owner password is required' });
      }
      const result = await provisioning.provisionTenant({
        business_name: body.business_name,
        owner_email: body.owner_email,
        owner_name: body.owner_name,
        owner_password: body.owner_password,
        settings: body.settings || {},
        brand: body.brand || {},
        alerts_whatsapp: body.alerts_whatsapp || null,
      }, { req, actorUserId: req.user.id, actorName: req.user.name });
      return res.status(201).json(result);
    } catch (error) {
      return fail(res, error);
    }
  });

  router.get('/tenants/:id', permit('platform.tenants.view'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      const [summary, users, pending, events, seatLimit] = await Promise.all([
        tenantSummary(tenant),
        userAdmin.listTenantUsers(tenant.id),
        runAsTenant(tenant.id, () => Invitations.find({ accepted_at: null, revoked_at: null }, { _id: 0 }).sort({ created_at: -1 }).lean()),
        AuditEvents.find({ tenant_id: tenant.id }, { _id: 0 }).sort({ created_at: -1 }).limit(50).lean(),
        billing.seatLimit(tenant.id).catch(() => null),
      ]);
      const brand = await runAsTenant(tenant.id, () => Clients.findOne({}, { _id: 0 }).lean());
      const count = (model) => runAsTenant(tenant.id, () => model.countDocuments({})).catch(() => null);
      const [leads, conversations, messages, campaigns, metaPhone] = await Promise.all([
        count(Leads), count(Conversations), count(Messages), count(Campaigns),
        brand?.phone_number_id
          ? MetaWhatsappPhoneNumbers.findOne({ phone_number_id: brand.phone_number_id }, { _id: 0, raw_data: 0 }).lean()
          : null,
      ]);
      // Names for everyone who appears in this workspace's history.
      const personIds = [...new Set([
        ...events.map((e) => e.actor_user_id),
        tenant.created_by, tenant.suspended_by,
      ].filter((id) => id != null))];
      const people = personIds.length
        ? await Users.find({ id: { $in: personIds } }, { _id: 0, id: 1, name: 1, email: 1, staff_role: 1, is_platform_staff: 1 }).lean()
        : [];
      const nameOf = new Map(people.map((u) => [u.id, u.name || u.email]));
      return res.json({
        tenant: { ...tenant, created_by_name: nameOf.get(tenant.created_by) || null, suspended_by_name: nameOf.get(tenant.suspended_by) || null },
        summary,
        brand: brand ? sanitizeClient(brand) : null,
        whatsapp: metaPhone ? {
          display_phone_number: metaPhone.display_phone_number, verified_name: metaPhone.verified_name, waba_id: metaPhone.waba_id,
          connection_status: metaPhone.connection_status, quality_rating: metaPhone.quality_rating, profile_picture_url: metaPhone.profile_picture_url || null,
        } : null,
        usage: { leads, conversations, messages, campaigns },
        users,
        invitations: pending.map(invitations.publicInvitation),
        seats: { used: (summary?.users?.active ?? 0) + (summary?.users?.pending_invitations ?? 0), limit: seatLimit },
        audit: events.map((e) => ({ ...e, actor_name: nameOf.get(e.actor_user_id) || null })),
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Workspace activity log: who in the workspace did what (same filters as
  // the customer's Settings > Activity: user_id, group, from, to, page, limit).
  router.get('/tenants/:id/activity', permit('platform.tenants.view'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      return res.json(await activity.list(tenant.id, req.query, { audience: 'admin' }));
    } catch (error) {
      return fail(res, error);
    }
  });

  const TENANT_FIELDS = ['name', 'language', 'currency', 'tax_treatment', 'timezone'];
  router.patch('/tenants/:id', permit('platform.tenants.manage'), async (req, res) => {
    try {
      const changes = {};
      for (const field of TENANT_FIELDS) {
        if (req.body?.[field] === undefined) continue;
        changes[field] = String(req.body[field]).trim();
        if (!changes[field]) return res.status(400).json({ error: `Invalid ${field}` });
      }
      if (!Object.keys(changes).length) return res.status(400).json({ error: 'Nothing to update' });
      const tenant = await Tenants.findOneAndUpdate({ id: tenantIdParam(req), status: { $ne: 'deleted' } }, { $set: { ...changes, updated_at: new Date() } }, { new: true, projection: { _id: 0 } }).lean();
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      await audit.record(audit.EVENTS.TENANT_UPDATED, { tenantId: tenant.id, req, targetType: 'tenant', targetId: tenant.id, meta: { changes } });
      return res.json({ tenant });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Brand profile (never tokens; those go through PUT /whatsapp).
  const BRAND_FIELDS = ['name', 'industry', 'city', 'phone', 'contact_person', 'wa_category', 'wa_description', 'wa_address', 'wa_email', 'wa_website', 'brand_voice', 'target_audience'];
  router.patch('/tenants/:id/brand', permit('platform.tenants.manage'), async (req, res) => {
    try {
      const changes = Object.fromEntries(BRAND_FIELDS.filter((f) => req.body?.[f] !== undefined).map((f) => [f, req.body[f] === '' ? null : req.body[f]]));
      if (!Object.keys(changes).length) return res.status(400).json({ error: 'Nothing to update' });
      if (changes.name !== undefined && !String(changes.name || '').trim()) return res.status(400).json({ error: 'Brand name is required' });
      const brand = await runAsTenant(tenantIdParam(req), () => Clients.findOneAndUpdate({}, { $set: { ...changes, updated_at: new Date() } }, { new: true, projection: { _id: 0 } }).lean());
      if (!brand) return res.status(404).json({ error: 'Brand profile not found' });
      await audit.record(audit.EVENTS.BRAND_UPDATED, { tenantId: tenantIdParam(req), req, targetType: 'client', targetId: brand.id, meta: { fields: Object.keys(changes) } });
      return res.json({ brand: sanitizeClient(brand) });
    } catch (error) {
      return fail(res, error);
    }
  });

  // WhatsApp credentials for the tenant's own WhatsApp Business account.
  // The token is encrypted by the clients model and never returned.
  router.put('/tenants/:id/whatsapp', permit('platform.tenants.manage'), async (req, res) => {
    try {
      const body = req.body || {};
      const changes = {};
      for (const field of ['whatsapp_number', 'phone_number_id', 'wa_business_id']) {
        if (body[field] !== undefined) changes[field] = String(body[field] || '').trim() || null;
      }
      if (body.wa_access_token) changes.wa_access_token = String(body.wa_access_token).trim();
      if (!Object.keys(changes).length) return res.status(400).json({ error: 'Nothing to update' });
      const tenantId = tenantIdParam(req);
      if (changes.phone_number_id) {
        const current = await runAsTenant(tenantId, () => Clients.findOne({}, { _id: 0, id: 1 }).lean());
        await assertPhoneNumberAvailable(changes.phone_number_id, { exceptClientId: current?.id ?? null });
      }
      const brand = await runAsTenant(tenantId, () => Clients.findOneAndUpdate(
        {},
        { $set: { ...changes, whatsapp_status: 'not_configured', whatsapp_verified_at: null, whatsapp_verification_error: null, whatsapp_webhook_subscribed: null, whatsapp_webhook_error: null, updated_at: new Date() } },
        { new: true, projection: { _id: 0 } },
      ).lean());
      if (!brand) return res.status(404).json({ error: 'Brand profile not found' });
      await audit.record(changes.wa_access_token ? audit.EVENTS.TOKEN_UPDATED : audit.EVENTS.BRAND_UPDATED, {
        tenantId, req, targetType: 'client', targetId: brand.id, meta: { fields: Object.keys(changes).filter((f) => f !== 'wa_access_token'), token_updated: Boolean(changes.wa_access_token) },
      });
      return res.json({ brand: sanitizeClient(brand) });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/tenants/:id/whatsapp/verify', permit('platform.tenants.manage'), async (req, res) => {
    if (!verifyClientWhatsApp) return res.status(501).json({ error: 'WhatsApp verification is not available' });
    try {
      const brand = await runAsTenant(tenantIdParam(req), async () => {
        const client = await Clients.findOne({}, { _id: 0 }).lean();
        if (!client) throw Object.assign(new Error('Brand profile not found'), { status: 404 });
        return verifyClientWhatsApp(client);
      });
      return res.json({ success: true, brand: sanitizeClient(brand) });
    } catch (error) {
      if (error.status) return fail(res, error);
      return res.status(400).json({ error: error.response?.data?.error?.message || error.message || 'WhatsApp verification failed' });
    }
  });

  // ── Lifecycle ─────────────────────────────────────────────
  router.post('/tenants/:id/suspend', permit('platform.tenants.manage'), async (req, res) => {
    try {
      const reason = String(req.body?.reason || '').trim();
      if (!reason) return res.status(400).json({ error: 'A reason is required' });
      const tenant = await Tenants.findOneAndUpdate(
        { id: tenantIdParam(req), status: 'active' },
        { $set: { status: 'suspended', suspended_at: new Date(), suspended_reason: reason, suspended_by: req.user.id, updated_at: new Date() } },
        { new: true, projection: { _id: 0 } },
      ).lean();
      if (!tenant) return res.status(409).json({ error: 'Tenant is not active' });
      await audit.record(audit.EVENTS.TENANT_SUSPENDED, { tenantId: tenant.id, req, targetType: 'tenant', targetId: tenant.id, meta: { reason } });
      return res.json({ tenant });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/tenants/:id/reinstate', permit('platform.tenants.manage'), async (req, res) => {
    try {
      const tenant = await Tenants.findOneAndUpdate(
        { id: tenantIdParam(req), status: 'suspended' },
        { $set: { status: 'active', updated_at: new Date() }, $unset: { suspended_at: '', suspended_reason: '', suspended_by: '' } },
        { new: true, projection: { _id: 0 } },
      ).lean();
      if (!tenant) return res.status(409).json({ error: 'Tenant is not suspended' });
      await audit.record(audit.EVENTS.TENANT_REINSTATED, { tenantId: tenant.id, req, targetType: 'tenant', targetId: tenant.id });
      return res.json({ tenant });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Messaging API switch ──────────────────────────────────
  // Off by default. Founder only. Each workspace also needs its sending numbers
  // listed; a number not on the list can never send through the API.
  // What staff see on the workspace page: the switch as stored, plus this
  // India-time month's usage against the API plan and the included OTPs.
  // The workspace's connected WhatsApp numbers (its brands with a phone
  // number id): offered as the sending numbers, and used when the switch is
  // turned on with none listed.
  const connectedNumbers = (tenantId) => runAsTenant(tenantId, async () => {
    const rows = await Clients.find({ phone_number_id: { $nin: [null, ''] } }, { _id: 0, phone_number_id: 1, whatsapp_number: 1, name: 1 }).lean();
    return rows.map((r) => ({ phone_number_id: String(r.phone_number_id), whatsapp_number: r.whatsapp_number || null, name: r.name || null }));
  });

  // Where the stored API plan came from: 'paid' (the latest payment for it is
  // newer than any staff grant), 'granted' (staff, with an end date), 'staff'
  // (picked in the settings, no end date) or null for no plan.
  const apiPlanSource = async (tenant) => {
    const raw = tenant.messaging_api || {};
    if (!raw.api_plan) return null;
    if (!raw.api_plan_until) return 'staff';
    const order = await runAsTenant(tenant.id, () => BillingOrders.findOne({ purpose: 'api_plan', status: 'fulfilled' }, { _id: 0, plan_code: 1, fulfilled_at: 1 }).sort({ fulfilled_at: -1, id: -1 }).lean());
    const paid = order && order.plan_code === raw.api_plan
      && (!raw.api_plan_granted_at || new Date(order.fulfilled_at) > new Date(raw.api_plan_granted_at));
    return paid ? 'paid' : 'granted';
  };

  router.get('/tenants/:id/messaging-api', permit('platform.messaging_api.manage'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      const usage = await runAsTenant(tenant.id, async () => {
        const { month, row } = await messagingApiUsage.current();
        const live = await billingSubscriptions.active(tenant.id).catch(() => null);
        return messagingApiRules.usageSummary({ row, month, apiPlan: billing.apiPlans.held(messagingApiGate.settingsOf(tenant)), basePlanCode: live?.plan?.code || null });
      });
      const raw = tenant.messaging_api || {};
      const changer = raw.changed_by != null
        ? await runAsSystem(() => Users.findOne({ id: raw.changed_by }, { _id: 0, id: 1, name: 1, email: 1 }).lean(), 'admin')
        : null;
      return res.json({
        messaging_api: { ...messagingApiGate.settingsOf(tenant), changed_at: raw.changed_at || null, changed_by: raw.changed_by ?? null, changed_by_name: changer?.name || changer?.email || null },
        api_plan_source: await apiPlanSource(tenant),
        usage,
        api_plans: Object.values(await billing.apiPlans.load()),
        connected_numbers: await connectedNumbers(tenant.id),
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.put('/tenants/:id/messaging-api', permit('platform.messaging_api.manage'), async (req, res) => {
    try {
      const settings = messagingApiGate.sanitizeSettings(req.body);
      if (!settings) return res.status(400).json({ error: 'Send { enabled, approved_phone_number_ids }' });
      if (settings.enabled && settings.approved_phone_number_ids.length === 0) {
        // None listed: use the workspace's connected WhatsApp number(s).
        const exists = await Tenants.exists({ id: tenantIdParam(req), status: 'active' });
        const connected = exists ? await connectedNumbers(tenantIdParam(req)) : [];
        settings.approved_phone_number_ids = [...new Set(connected.map((n) => n.phone_number_id))].filter((id) => !isPlatformPhoneId(id)).slice(0, messagingApiGate.MAX_NUMBERS);
        if (settings.approved_phone_number_ids.length === 0) {
          return res.status(400).json({ error: 'Connect a WhatsApp number to this workspace, or list an approved sending number, before turning the Messaging API on' });
        }
      }
      // A running plan with an end date (paid or granted) keeps it while staff
      // leave the same plan in place; choosing another plan, or one that has
      // ended, makes it a staff plan with no end date.
      const before = await Tenants.findOne({ id: tenantIdParam(req) }, { _id: 0, status: 1, messaging_api: 1 }).lean();
      // Approved numbers must be connected to this workspace, and never Afra's
      // own number. While the API is off, numbers saved earlier may stay, so
      // switching off always works.
      if (before?.status === 'active') {
        const saved = settings.enabled ? [] : messagingApiGate.settingsOf(before).approved_phone_number_ids;
        const added = settings.approved_phone_number_ids.filter((id) => !saved.includes(id));
        const platform = added.filter(isPlatformPhoneId);
        if (platform.length) {
          return res.status(400).json({ error: `This is Afra's own WhatsApp number and cannot be a Messaging API sender: ${platform.join(', ')}`, code: 'PLATFORM_NUMBER' });
        }
        const own = new Set((await connectedNumbers(tenantIdParam(req))).map((n) => n.phone_number_id));
        const foreign = added.filter((id) => !own.has(id));
        if (foreign.length) {
          return res.status(400).json({ error: `Not connected to this workspace: ${foreign.join(', ')}. Use a WhatsApp number that is connected here.`, code: 'NUMBER_NOT_IN_WORKSPACE' });
        }
      }
      const paidUntil = before?.messaging_api?.api_plan_until || null;
      const keepUntil = paidUntil && new Date(paidUntil) > new Date() && settings.api_plan && settings.api_plan === before.messaging_api.api_plan;
      const tenant = await Tenants.findOneAndUpdate(
        { id: tenantIdParam(req), status: 'active' },
        { $set: { messaging_api: { ...settings, ...(keepUntil ? { api_plan_until: paidUntil, api_plan_granted_at: before.messaging_api.api_plan_granted_at || null, api_plan_periods: before.messaging_api.api_plan_periods || [] } : {}), changed_at: new Date(), changed_by: req.user.id }, updated_at: new Date() } },
        { new: true, projection: { _id: 0 } },
      ).lean();
      if (!tenant) return res.status(404).json({ error: 'Tenant not found or not active' });
      await audit.record(audit.EVENTS.MESSAGING_API_SETTINGS_CHANGED, { tenantId: tenant.id, req, targetType: 'tenant', targetId: tenant.id, meta: { enabled: settings.enabled, numbers: settings.approved_phone_number_ids.length } });
      return res.json({ messaging_api: tenant.messaging_api });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Shared checks of the two API plan actions: whole days and a written note.
  const readPlanAction = (body) => {
    const days = Number(body?.days);
    if (!Number.isInteger(days) || days < 1 || days > 366) return { error: 'days must be a whole number from 1 to 366' };
    const note = String(body?.note || '').trim();
    if (note.length < 3 || note.length > 300) return { error: 'A note of 3 to 300 characters is required' };
    return { days, note };
  };
  const planAnswer = async (tenant) => {
    const { api_plan, api_plan_until } = messagingApiGate.settingsOf(tenant);
    return { api_plan, api_plan_until, api_plan_source: await apiPlanSource(tenant) };
  };

  // The plan's price and messages of today, kept with the days staff give.
  const planToday = async (code) => {
    const plan = (await billing.apiPlans.load())[code];
    return { price_paise: billing.plans.toPaise(plan.price_inr), terms: billing.apiPlans.termsOf(plan) };
  };

  // Gives an API plan for a number of days from now. No payment, no invoice.
  // Replaces whatever plan and end date were there.
  router.post('/tenants/:id/messaging-api/plan/grant', permit('platform.messaging_api.manage'), async (req, res) => {
    try {
      const planCode = req.body?.plan_code;
      if (!messagingApiGate.API_PLAN_CODES.includes(planCode)) return res.status(400).json({ error: 'Unknown API plan' });
      const { days, note, error } = readPlanAction(req.body);
      if (error) return res.status(400).json({ error });
      const before = await loadTenant(tenantIdParam(req));
      if (!before || before.status !== 'active') return res.status(404).json({ error: 'Tenant not found or not active' });
      const now = new Date();
      const until = new Date(now.getTime() + days * billingSubscriptions.DAY_MS);
      const periods = [{ from: now, until, ...(await planToday(planCode)) }];
      const tenant = await Tenants.findOneAndUpdate(
        { id: before.id, status: 'active', 'messaging_api.enabled': true },
        { $set: { 'messaging_api.api_plan': planCode, 'messaging_api.api_plan_until': until, 'messaging_api.api_plan_periods': periods, 'messaging_api.api_plan_granted_at': now, 'messaging_api.changed_at': now, 'messaging_api.changed_by': req.user.id, updated_at: now } },
        { new: true, projection: { _id: 0 } },
      ).lean();
      if (!tenant) return res.status(409).json({ error: 'Switch the Messaging API on for this workspace first', code: 'MESSAGING_API_NOT_ENABLED' });
      await audit.record(audit.EVENTS.MESSAGING_API_PLAN_GRANTED, { tenantId: tenant.id, req, targetType: 'messaging_api_plan', targetId: tenant.id, meta: { api_plan: planCode, days, note, until, previous_plan: before.messaging_api?.api_plan || null, previous_until: before.messaging_api?.api_plan_until || null } });
      return res.json(await planAnswer(tenant));
    } catch (error) {
      return fail(res, error);
    }
  });

  // Adds days to an API plan that has an end date: to what is left, or from
  // now when it has already ended.
  router.post('/tenants/:id/messaging-api/plan/extend', permit('platform.messaging_api.manage'), async (req, res) => {
    try {
      const { days, note, error } = readPlanAction(req.body);
      if (error) return res.status(400).json({ error });
      const before = await loadTenant(tenantIdParam(req));
      if (!before || before.status !== 'active') return res.status(404).json({ error: 'Tenant not found or not active' });
      const raw = before.messaging_api || {};
      if (!raw.api_plan) return res.status(409).json({ error: 'This workspace has no API plan to extend', code: 'NO_API_PLAN' });
      if (!raw.api_plan_until) return res.status(409).json({ error: 'This API plan has no end date, so there is nothing to extend', code: 'API_PLAN_NO_END_DATE' });
      const now = new Date();
      const until = new Date(Math.max(now.getTime(), new Date(raw.api_plan_until).getTime()) + days * billingSubscriptions.DAY_MS);
      const periods = paidPeriods.extended(raw.api_plan_periods, { until, now, fallback: await planToday(raw.api_plan) });
      // Only if the plan is still as read above, so a payment or a second
      // click landing in between is never overwritten.
      const tenant = await Tenants.findOneAndUpdate(
        { id: before.id, status: 'active', 'messaging_api.api_plan': raw.api_plan, 'messaging_api.api_plan_until': raw.api_plan_until },
        { $set: { 'messaging_api.api_plan_until': until, 'messaging_api.api_plan_periods': periods, 'messaging_api.changed_at': now, 'messaging_api.changed_by': req.user.id, updated_at: now } },
        { new: true, projection: { _id: 0 } },
      ).lean();
      if (!tenant) return res.status(409).json({ error: 'The API plan changed just now. Reload and try again.', code: 'API_PLAN_CHANGED' });
      await audit.record(audit.EVENTS.MESSAGING_API_PLAN_EXTENDED, { tenantId: tenant.id, req, targetType: 'messaging_api_plan', targetId: tenant.id, meta: { api_plan: raw.api_plan, days, note, previous_until: raw.api_plan_until, until } });
      return res.json(await planAnswer(tenant));
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Workspace type ────────────────────────────────────────
  // 'full' or 'api_only' (Messaging API customers). Same permission as the
  // Messaging API switch.
  router.put('/tenants/:id/workspace-type', permit('platform.messaging_api.manage'), async (req, res) => {
    try {
      const type = workspaceType.cleanType(req.body && req.body.workspace_type);
      if (!type) return res.status(400).json({ error: "Send { workspace_type: 'full' | 'api_only' }" });
      // Changing the type hides or brings back whole parts of a customer's
      // app, so the staff member confirms with their own password (counted
      // toward their sign-in lockout).
      const staffUser = await runAsSystem(() => Users.findOne({ id: req.user.id }, { _id: 0 }).lean());
      const refused = staffUser ? await confirmPassword(staffUser, req.body || {}, req) : { status: 403, body: { error: 'Enter your password to continue.', code: 'PASSWORD_REQUIRED' } };
      if (refused) return res.status(refused.status).json(refused.body);
      const before = await Tenants.findOne({ id: tenantIdParam(req), status: 'active' }, { _id: 0, id: 1, workspace_type: 1 }).lean();
      if (!before) return res.status(404).json({ error: 'Tenant not found or not active' });
      const tenant = await Tenants.findOneAndUpdate(
        { id: before.id },
        { $set: { workspace_type: type, updated_at: new Date() } },
        { new: true, projection: { _id: 0, id: 1, workspace_type: 1 } },
      ).lean();
      await audit.record(audit.EVENTS.WORKSPACE_TYPE_CHANGED, { tenantId: tenant.id, req, targetType: 'tenant', targetId: tenant.id, summary: `Workspace type set to ${type}`, meta: { from: workspaceType.typeOf(before), to: type } });
      return res.json({ workspace_type: workspaceType.typeOf(tenant) });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Send pause ────────────────────────────────────────────
  // Stops every WhatsApp message of one workspace (campaigns, AI replies,
  // manual sends, queued rows) while its people can still sign in and read
  // their data. Queued rows wait and send after a resume, unless staff cancel
  // them first.
  router.post('/tenants/:id/pause-sending', permit('platform.tenants.manage'), async (req, res) => {
    try {
      const reason = String(req.body?.reason || '').trim();
      if (!reason) return res.status(400).json({ error: 'A reason is required' });
      const tenant = await Tenants.findOneAndUpdate(
        { id: tenantIdParam(req), status: 'active', sending_paused: { $ne: true } },
        { $set: { sending_paused: true, sending_paused_reason: reason, sending_paused_at: new Date(), sending_paused_by: req.user.id, updated_at: new Date() } },
        { new: true, projection: { _id: 0 } },
      ).lean();
      if (!tenant) return res.status(409).json({ error: 'Tenant is not active, or sending is already paused' });
      await audit.record(audit.EVENTS.TENANT_SENDING_PAUSED, { tenantId: tenant.id, req, targetType: 'tenant', targetId: tenant.id, meta: { reason } });
      return res.json({ tenant });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/tenants/:id/resume-sending', permit('platform.tenants.manage'), async (req, res) => {
    try {
      const tenant = await Tenants.findOneAndUpdate(
        { id: tenantIdParam(req), sending_paused: true },
        { $set: { sending_paused: false, updated_at: new Date() }, $unset: { sending_paused_reason: '', sending_paused_at: '', sending_paused_by: '' } },
        { new: true, projection: { _id: 0 } },
      ).lean();
      if (!tenant) return res.status(409).json({ error: 'Sending is not paused for this tenant' });
      await audit.record(audit.EVENTS.TENANT_SENDING_RESUMED, { tenantId: tenant.id, req, targetType: 'tenant', targetId: tenant.id, meta: { reason: String(req.body?.reason || '').trim() || null } });
      return res.json({ tenant });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Evidence for a Meta appeal: consent, STOP handling, sends, number quality,
  // staff actions. No message text, names or full phone numbers.
  router.get('/tenants/:id/appeal-evidence', permit('platform.tenants.export'), async (req, res) => {
    try {
      const evidence = await appealEvidence.buildAppealEvidence(tenantIdParam(req), { days: req.query.days, sampleSize: req.query.sample });
      if (!evidence) return res.status(404).json({ error: 'Tenant not found' });
      await audit.record(audit.EVENTS.TENANT_APPEAL_EXPORTED, { tenantId: tenantIdParam(req), req, targetType: 'tenant', targetId: tenantIdParam(req), meta: { days: evidence.window.days } });
      res.setHeader('Content-Disposition', `attachment; filename="tenant-${tenantIdParam(req)}-appeal-evidence.json"`);
      return res.json(evidence);
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/lifecycle/run', permit('platform.tenants.manage'), async (req, res) => {
    try {
      return res.json({ changes: await tenantData.runLifecycleSweep() });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.get('/tenants/:id/export', permit('platform.tenants.export'), async (req, res) => {
    try {
      const data = await tenantData.exportTenant(tenantIdParam(req));
      if (!data) return res.status(404).json({ error: 'Tenant not found' });
      await audit.record(audit.EVENTS.TENANT_EXPORTED, { tenantId: tenantIdParam(req), req, targetType: 'tenant', targetId: tenantIdParam(req), meta: { collections: Object.keys(data.collections) } });
      res.setHeader('Content-Disposition', `attachment; filename="tenant-${tenantIdParam(req)}-export.json"`);
      return res.json(data);
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/tenants/:id/delete-data', permit('platform.tenants.delete'), async (req, res) => {
    try {
      const result = await tenantData.deleteTenantData(tenantIdParam(req), {
        writtenRequestReference: req.body?.written_request_reference,
        confirmName: req.body?.confirm_name,
        req,
      });
      return res.json({ success: true, ...result });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Users of a tenant ─────────────────────────────────────
  router.post('/tenants/:id/invitations', permit('platform.users.manage'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant || tenant.status === 'deleted') return res.status(404).json({ error: 'Tenant not found' });
      const result = await invitations.createInvitation({
        tenantId: tenant.id, email: req.body?.email, name: req.body?.name, role: String(req.body?.role || 'staff').toLowerCase(), sections: Array.isArray(req.body?.sections) ? req.body.sections : undefined,
        invitedBy: { id: req.user.id, name: req.user.name }, req,
      });
      return res.status(201).json({ invitation: result.invitation, delivery: result.delivery }); // never the raw token
    } catch (error) {
      return fail(res, error);
    }
  });

  // Adds a person to a workspace: method 'invite' emails a link, method
  // 'password' creates the login with a temporary password that they must
  // change at first sign-in. Same rules and seat check as Settings > Team.
  router.post('/tenants/:id/users', permit('platform.users.manage'), async (req, res) => {
    try {
      const body = req.body || {};
      const result = await teamMembers.createMember({
        tenantId: tenantIdParam(req), actor: staffActor(req),
        name: body.name, email: body.email, phone: body.phone, role: body.role, sections: body.sections, method: body.method, password: body.password, req,
      });
      return res.status(201).json(result); // never the password or an invitation token
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/tenants/:id/invitations/:invitationId/resend', permit('platform.users.manage'), async (req, res) => {
    try {
      return res.json(await invitations.resendInvitation({ invitationId: req.params.invitationId, tenantId: tenantIdParam(req), invitedBy: { id: req.user.id, name: req.user.name }, req }));
    } catch (error) {
      return fail(res, error);
    }
  });

  router.delete('/tenants/:id/invitations/:invitationId', permit('platform.users.manage'), async (req, res) => {
    try {
      return res.json({ invitation: await invitations.revokeInvitation({ invitationId: req.params.invitationId, tenantId: tenantIdParam(req), revokedBy: req.user.id, req }) });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── "Send to client": sign-in details on WhatsApp ─────────
  // Staff send the owner a one-time set-password link and where to sign in,
  // from the platform number with an approved utility template. Never the
  // password, never automatic (services/workspaceWelcome.js).
  const welcomeFail = (res, error) => (error instanceof workspaceWelcome.WelcomeError
    ? res.status(error.status).json({ error: error.message, code: error.code })
    : fail(res, error));

  router.get('/tenants/:id/welcome-message', permit('platform.users.manage'), async (req, res) => {
    try {
      return res.json(await workspaceWelcome.preview(tenantIdParam(req), { staffRole: req.identity.staffRole }));
    } catch (error) {
      return welcomeFail(res, error);
    }
  });

  router.post('/tenants/:id/welcome-message', permit('platform.users.manage'), async (req, res) => {
    try {
      const result = await workspaceWelcome.send({
        tenantId: tenantIdParam(req), phone: req.body?.phone, phoneConfirm: req.body?.phone_confirm,
        confirmOptIn: req.body?.confirm_opt_in === true,
        staff: { id: req.user.id, name: req.user.name, role: req.identity.staffRole }, req,
      });
      return res.status(201).json(result);
    } catch (error) {
      return welcomeFail(res, error);
    }
  });

  // ── All users (search) and per-user actions ───────────────
  router.get('/users', permit('platform.tenants.view'), async (req, res) => {
    try {
      const filter = {};
      if (req.query.tenant_id) filter.tenant_id = Number(req.query.tenant_id);
      if (req.query.search) {
        const re = { $regex: escapeRegex(String(req.query.search)), $options: 'i' };
        filter.$or = [{ name: re }, { email: re }];
      }
      const users = await Users.find(filter, userAdmin.PUBLIC_FIELDS).sort({ created_at: -1 }).limit(500).lean();
      const tenantIds = [...new Set(users.map((u) => u.tenant_id).filter((id) => id != null))];
      const names = new Map((await Tenants.find({ id: { $in: tenantIds } }, { _id: 0, id: 1, name: 1 }).lean()).map((t) => [t.id, t.name]));
      return res.json({ users: users.map((u) => ({ ...userAdmin.presentUser(u), tenant_name: names.get(u.tenant_id) || null })) });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Adds a user to an existing workspace by invitation (plan A3). The person
  // sets their own password from the emailed one-time link; staff never choose
  // or see it. A workspace must be named: there is no default workspace.
  router.post('/users', permit('platform.users.manage'), async (req, res) => {
    try {
      const body = req.body || {};
      if (body.password !== undefined) {
        return res.status(400).json({ error: 'Passwords cannot be set by staff. The invited user sets their own password from the invitation email.' });
      }
      const tenantId = Number(body.tenant_id);
      if (!Number.isInteger(tenantId) || tenantId <= 0) {
        return res.status(400).json({ error: 'tenant_id is required: choose the workspace this user belongs to' });
      }
      const tenant = await loadTenant(tenantId);
      if (!tenant || tenant.status === 'deleted') return res.status(404).json({ error: 'Workspace not found' });
      const result = await invitations.createInvitation({
        tenantId: tenant.id,
        email: body.email,
        name: body.name,
        role: String(body.role || 'staff').toLowerCase(),
        sections: Array.isArray(body.sections) ? body.sections : undefined,
        invitedBy: { id: req.user.id, name: req.user.name },
        req,
      });
      return res.status(201).json({ invitation: result.invitation, delivery: result.delivery }); // never the raw token
    } catch (error) {
      return fail(res, error);
    }
  });

  async function tenantOfUser(userId) {
    const user = await Users.findOne({ id: Number(userId) }, { _id: 0, id: 1, tenant_id: 1, is_platform_staff: 1, role: 1 }).lean();
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
    if (describeUser(user)?.kind !== 'tenant') throw Object.assign(new Error('Use the staff endpoints for platform staff accounts'), { status: 400 });
    return user.tenant_id;
  }

  router.patch('/users/:userId/role', permit('platform.users.manage'), async (req, res) => {
    try {
      const tenantId = await tenantOfUser(req.params.userId);
      return res.json({ user: await userAdmin.changeRole({ tenantId, userId: req.params.userId, newRole: req.body?.role, sections: req.body?.sections, actor: staffActor(req), req }) });
    } catch (error) {
      return fail(res, error);
    }
  });

  for (const [action, active] of [['deactivate', false], ['reactivate', true]]) {
    router.post(`/users/:userId/${action}`, permit('platform.users.manage'), async (req, res) => {
      try {
        const tenantId = await tenantOfUser(req.params.userId);
        return res.json({ user: await userAdmin.setActive({ tenantId, userId: req.params.userId, active, actor: staffActor(req), req }) });
      } catch (error) {
          return fail(res, error);
      }
    });
  }

  // A new temporary password for a workspace user: they must choose their own
  // at the next sign-in, and every session they have ends now.
  router.post('/users/:userId/reset-password', permit('platform.users.manage'), async (req, res) => {
    try {
      const tenantId = await tenantOfUser(req.params.userId);
      return res.json({ user: await teamMembers.resetPassword({ tenantId, userId: req.params.userId, actor: staffActor(req), password: req.body?.password, req }) });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/users/:userId/revoke-sessions', permit('platform.users.manage'), async (req, res) => {
    try {
      const tenantId = await tenantOfUser(req.params.userId);
      return res.json(await userAdmin.revokeSessions({ tenantId, userId: req.params.userId, actor: staffActor(req), req }));
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/users/:userId/reset-mfa', permit('platform.users.manage'), async (req, res) => {
    try {
      return res.json(await userAdmin.resetMfa({ userId: req.params.userId, actor: staffActor(req), req }));
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Platform staff ────────────────────────────────────────
  router.get('/staff', permit('platform.tenants.view'), async (req, res) => {
    try {
      const staff = await Users.find({ tenant_id: null }, userAdmin.PUBLIC_FIELDS).sort({ created_at: 1 }).lean();
      const pending = await Invitations.find({ tenant_id: null, accepted_at: null, revoked_at: null }, { _id: 0 }).sort({ created_at: -1 }).lean();
      const inviterNames = new Map(staff.map((u) => [u.id, u.name || u.email]));
      return res.json({
        staff: staff.filter((u) => describeUser(u)?.kind === 'staff').map(userAdmin.presentUser),
        invitations: pending.map((inv) => ({ ...invitations.publicInvitation(inv), invited_by_name: inviterNames.get(inv.invited_by) || null })),
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/staff/invitations', permit('platform.staff.manage'), async (req, res) => {
    try {
      const result = await invitations.createInvitation({
        tenantId: null, email: req.body?.email, name: req.body?.name, staffRole: String(req.body?.staff_role || 'ops').toLowerCase(), password: req.body?.password,
        invitedBy: { id: req.user.id, name: req.user.name }, req,
      });
      return res.status(201).json({ invitation: result.invitation, delivery: result.delivery }); // never the raw token
    } catch (error) {
      return fail(res, error);
    }
  });

  router.delete('/staff/invitations/:invitationId', permit('platform.staff.manage'), async (req, res) => {
    try {
      return res.json({ invitation: await invitations.revokeInvitation({ invitationId: req.params.invitationId, tenantId: null, revokedBy: req.user.id, req }) });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/staff/invitations/:invitationId/resend', permit('platform.staff.manage'), async (req, res) => {
    try {
      return res.json(await invitations.resendInvitation({ invitationId: req.params.invitationId, tenantId: null, invitedBy: { id: req.user.id, name: req.user.name }, req }));
    } catch (error) {
      return fail(res, error);
    }
  });

  router.post('/staff/:userId/revoke-sessions', permit('platform.staff.manage'), async (req, res) => {
    try {
      return res.json(await userAdmin.revokeStaffSessions({ userId: req.params.userId, req }));
    } catch (error) {
      return fail(res, error);
    }
  });

  router.patch('/staff/:userId', permit('platform.staff.manage'), async (req, res) => {
    try {
      return res.json({ user: await userAdmin.setStaffRole({ userId: req.params.userId, staffRole: String(req.body?.staff_role || '').toLowerCase(), actor: staffActor(req), req }) });
    } catch (error) {
      return fail(res, error);
    }
  });

  for (const [action, active] of [['deactivate', false], ['reactivate', true]]) {
    router.post(`/staff/:userId/${action}`, permit('platform.staff.manage'), async (req, res) => {
      try {
        return res.json({ user: await userAdmin.setStaffActive({ userId: req.params.userId, active, actor: staffActor(req), req }) });
      } catch (error) {
        return fail(res, error);
      }
    });
  }

  // ── Audit viewer (read-only) ──────────────────────────────
  router.get('/audit', permit('platform.audit.view'), async (req, res) => {
    try {
      const filter = {};
      if (req.query.tenant_id) filter.tenant_id = Number(req.query.tenant_id);
      if (req.query.event) filter.event = String(req.query.event);
      const limit = Math.min(Number(req.query.limit) || 100, 500);
      const events = await AuditEvents.find(filter, { _id: 0 }).sort({ created_at: -1 }).limit(limit).lean();
      return res.json({ events });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Clients Management ────────────────────────────────────
  router.get('/clients', permit('platform.tenants.view'), async (req, res) => {
    try {
      const filter = {};
      if (req.query.tenant_id) filter.tenant_id = Number(req.query.tenant_id);
      if (req.query.search) {
        const re = { $regex: escapeRegex(String(req.query.search)), $options: 'i' };
        filter.$or = [{ name: re }, { city: re }, { whatsapp_number: re }];
      }
      const clients = await Clients.find(filter, { _id: 0 }).sort({ created_at: -1 }).limit(200).lean();
      const tenantIds = [...new Set(clients.map((c) => c.tenant_id).filter((id) => id != null))];
      const tenantMap = new Map((await Tenants.find({ id: { $in: tenantIds } }, { _id: 0, id: 1, name: 1, status: 1 }).lean()).map((t) => [t.id, t]));
      return res.json({
        clients: clients.map((c) => ({
          ...sanitizeClient(c),
          tenant_name: tenantMap.get(c.tenant_id)?.name || 'Unknown',
          tenant_status: tenantMap.get(c.tenant_id)?.status || 'active',
        })),
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.patch('/clients/:id', permit('platform.tenants.manage'), async (req, res) => {
    try {
      const clientId = Number(req.params.id);
      const client = await Clients.findOne({ id: clientId }).lean();
      if (!client) return res.status(404).json({ error: 'Client not found' });
      const allowed = ['name', 'city', 'phone', 'contact_person', 'whatsapp_number', 'phone_number_id', 'wa_business_id', 'status', 'industry', 'wa_category', 'wa_description', 'wa_address', 'wa_email', 'wa_website'];
      const update = {};
      for (const key of allowed) {
        if (req.body[key] !== undefined) update[key] = req.body[key];
      }
      if (update.phone_number_id != null && String(update.phone_number_id).trim()) {
        update.phone_number_id = String(update.phone_number_id).trim();
        await assertPhoneNumberAvailable(update.phone_number_id, { exceptClientId: clientId });
      }
      update.updated_at = new Date();
      const updated = await Clients.findOneAndUpdate({ id: clientId }, { $set: update }, { new: true, projection: { _id: 0 } }).lean();
      return res.json({ client: sanitizeClient(updated) });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Workflows Management ──────────────────────────────────
  // Every row is labelled: scope "platform" (WF06/WF07, no workspace) or
  // "tenant" (WF00–WF05, with the workspace it belongs to).
  router.get('/workflows/logs', permit('platform.tenants.view'), async (req, res) => {
    try {
      const filter = {};
      if (req.query.workflow && req.query.workflow !== 'ALL') filter.workflow = { $regex: escapeRegex(String(req.query.workflow)), $options: 'i' };
      if (req.query.status && req.query.status !== 'ALL') filter.status = String(req.query.status).toLowerCase();
      if (req.query.scope === 'platform') filter.tenant_id = null;
      if (req.query.scope === 'tenant') filter.tenant_id = { $ne: null };
      if (req.query.tenant_id) filter.tenant_id = Number(req.query.tenant_id);
      const logs = await WorkflowLogs.find(filter, { _id: 0 }).sort({ created_at: -1 }).limit(500).lean();
      const tenantIds = [...new Set(logs.map((l) => l.tenant_id).filter((id) => id != null))];
      const names = new Map((await Tenants.find({ id: { $in: tenantIds } }, { _id: 0, id: 1, name: 1 }).lean()).map((t) => [t.id, t.name]));
      return res.json({
        logs: logs.map((l) => ({ ...l, scope: logScope(l), tenant_name: l.tenant_id == null ? null : (names.get(l.tenant_id) ?? null) })),
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Computed from the stored logs only; nothing is assumed when there are none.
  router.get('/workflows/telemetry', permit('platform.tenants.view'), async (req, res) => {
    try {
      const weekAgo = new Date(Date.now() - 7 * 86400000);
      const [totalExecutions, successCount, failedCount, platformExecutions, aiInterventions, recentWorkflows] = await Promise.all([
        WorkflowLogs.countDocuments(),
        WorkflowLogs.countDocuments({ status: 'success' }),
        WorkflowLogs.countDocuments({ status: 'failed' }),
        WorkflowLogs.countDocuments({ tenant_id: null }),
        AiDecisions.countDocuments(),
        WorkflowLogs.distinct('workflow', { created_at: { $gte: weekAgo } }),
      ]);
      return res.json({
        telemetry: {
          totalExecutions,
          successCount,
          failedCount,
          // null when nothing has run: there is no rate to report yet.
          successRate: totalExecutions > 0 ? Math.round((successCount / totalExecutions) * 100) : null,
          aiInterventions,
          // Workflows that logged at least once in the last 7 days.
          activeWorkflows: recentWorkflows.length,
          platformExecutions,
          tenantExecutions: totalExecutions - platformExecutions,
        },
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.delete('/workflows/logs/:id', permit('platform.tenants.manage'), async (req, res) => {
    try {
      const result = await WorkflowLogs.deleteOne({ id: Number(req.params.id) });
      return res.json({ success: true, deleted: result.deletedCount });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── n8n (live, read-only) ─────────────────────────────────
  // Published state and run history straight from n8n, next to workflow_logs.
  router.get('/n8n/workflows', permit('platform.tenants.view'), async (req, res) => {
    try {
      return res.json({ workflows: await n8nApi.listWorkflows() });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.get('/n8n/executions', permit('platform.tenants.view'), async (req, res) => {
    try {
      const executions = await n8nApi.listExecutions({
        workflowId: req.query.workflow_id ? String(req.query.workflow_id) : undefined,
        status: ['success', 'error', 'running', 'waiting', 'canceled'].includes(req.query.status) ? req.query.status : undefined,
        limit: req.query.limit,
      });
      const tenantIds = [...new Set(executions.map((e) => e.tenant_id).filter(Number.isFinite))];
      const names = new Map((await Tenants.find({ id: { $in: tenantIds } }, { _id: 0, id: 1, name: 1 }).lean()).map((t) => [t.id, t.name]));
      return res.json({ executions: executions.map((e) => ({ ...e, tenant_name: names.get(e.tenant_id) ?? null })) });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.get('/n8n/executions/:id', permit('platform.tenants.view'), async (req, res) => {
    try {
      const execution = await n8nApi.getExecution(req.params.id);
      const tenant = Number.isFinite(execution.tenant_id) ? await Tenants.findOne({ id: execution.tenant_id }, { _id: 0, name: 1 }).lean() : null;
      return res.json({ execution: { ...execution, tenant_name: tenant?.name ?? null } });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Needs your attention ──────────────────────────────────
  // Every open customer notice across workspaces (template rejected, wallet
  // low, number quality drop, setup unfinished, payment failed), worst first.
  router.get('/attention', permit('platform.tenants.view'), async (req, res) => {
    try {
      return res.json(await alerts.attentionList({ limit: req.query.limit }));
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Founder Reports ───────────────────────────────────────
  router.get('/usages/openrouter', permit('platform.openrouter.view'), async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const days = Number(req.query.days ?? 30);
    if (![1, 7, 30, 90].includes(days)) return res.status(400).json({ error: 'Invalid reporting period' });
    try {
      return res.json(await require('../services/openRouterUsage').snapshot(days));
    } catch (error) {
      return fail(res, error);
    }
  });

  router.get('/reports/founder-dashboard', permit('platform.tenants.view'), async (req, res) => {
    try {
      const [totalWorkspaces, totalUsers, totalLeads, wf06Logs] = await Promise.all([
        Tenants.countDocuments({ status: { $ne: 'deleted' } }),
        Users.countDocuments({ is_active: { $ne: false } }),
        Leads.countDocuments(),
        // Platform founder reports only; a workspace cannot appear here.
        WorkflowLogs.find({ workflow: 'WF06', tenant_id: null }, { _id: 0 }).sort({ created_at: -1 }).limit(50).lean(),
      ]);

      return res.json({
        snapshot: { totalWorkspaces, totalUsers, totalLeads },
        reports: wf06Logs,
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── Platform Settings ─────────────────────────────────────
  router.get('/settings', permit('platform.staff.manage'), async (req, res) => {
    try {
      return res.json({
        system: {
          nodeVersion: process.version,
          environment: process.env.NODE_ENV || 'development',
          mfaEnforced: process.env.MFA_ENFORCED === 'true',
          emailDelivery: require('../services/notify').deliveryMode(),
          port: process.env.PORT || 3601,
          uptimeSeconds: Math.round(process.uptime()),
        },
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  // ── OTP limits (#651): staff change them here, no release needed ──────
  router.get('/otp-limits', permit('platform.staff.manage'), async (req, res) => {
    try {
      return res.json({ limits: await otpLimits.describeSettings() });
    } catch (error) {
      return fail(res, error);
    }
  });

  router.put('/otp-limits', permit('platform.staff.manage'), async (req, res) => {
    try {
      await otpLimits.updateSettings(req.body, { by: req.user.id });
      await audit.record(audit.EVENTS.OTP_LIMITS_CHANGED, { req, targetType: 'otp_limits', summary: `OTP limits changed: ${Object.keys(req.body).join(', ')}`, meta: { changes: req.body } });
      return res.json({ limits: await otpLimits.describeSettings() });
    } catch (error) {
      if (error instanceof otpLimits.OtpLimitError) return res.status(error.status).json({ error: error.message, code: error.code });
      return fail(res, error);
    }
  });

  // ── Billing: payments and per-workspace plan / wallet (price list: adminPlans.js) ──
  // Razorpay payments of every workspace, filtered and paged. Read only.
  router.get('/billing/payments', permit('platform.billing.view'), async (req, res) => {
    try {
      return res.json(await billing.paymentsList.listPayments(req.query));
    } catch (error) {
      return fail(res, error);
    }
  });

  // One invoice of any workspace as a printable page (open it, Save as PDF).
  router.get('/billing/invoices/:invoiceId', permit('platform.billing.view'), async (req, res) => {
    try {
      if (!/^\d{1,15}$/.test(req.params.invoiceId)) return res.status(404).json({ error: 'Invoice not found' });
      const invoice = await billing.invoices.getInvoiceForStaff(req.params.invoiceId);
      return res.set(billing.invoices.PAGE_HEADERS).send(billing.invoices.renderHtml(invoice));
    } catch (error) {
      return fail(res, error);
    }
  });

  router.get('/tenants/:id/billing', permit('platform.billing.view'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      const data = await runAsTenant(tenant.id, async () => {
        const [sub, balance, ledger, orders, alerts, gate] = await Promise.all([
          billing.subscriptions.current(),
          billing.wallet.balancePaise(),
          billing.wallet.ledger({ limit: 50 }),
          billing.orders.listOrdersForStaff(req.query.orders_limit),
          billing.alerts.recent(20),
          billing.aiAllowance.check(tenant),
        ]);
        return {
          subscription: billing.subscriptions.publicSubscription(sub),
          wallet: { balance_paise: balance, balance_inr: balance / 100 },
          ledger: ledger.map((row) => ({ id: row.id, direction: row.direction, amount_paise: row.amount_paise, reason: row.reason, description: row.description, reference_type: row.reference_type, created_by: row.created_by, created_at: row.created_at })),
          orders,
          alerts,
          ai: { allowed: gate.allowed, reason: gate.reason, allowance: gate.allowance, used: gate.used, left: gate.left, source: gate.source },
        };
      });
      return res.json({ tenant_id: tenant.id, trial_used_at: tenant.trial_used_at || null, ...data });
    } catch (error) {
      return fail(res, error);
    }
  });

  // "Plan access" card: every section, open or locked and why, and what changed last.
  router.get('/tenants/:id/plan-access', permit('platform.billing.view'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      return res.json({ access: await planAccess.explain(tenant), history: await planAccess.history(tenant.id), can_open: can(req.identity, 'platform.plan_access.manage') });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Opens one more section for this workspace until a date. It never closes one.
  router.post('/tenants/:id/plan-access/extra', permit('platform.plan_access.manage'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      const { section, until, reason } = req.body || {};
      const row = await planAccess.openExtra({ tenantId: tenant.id, section, until, reason, staffId: req.user.id });
      await audit.record(audit.EVENTS.PLAN_SECTION_OPENED, { tenantId: tenant.id, req, targetType: 'tenant', targetId: tenant.id, summary: `Opened ${row.section} until ${row.until.toISOString().slice(0, 10)}`, meta: { section: row.section, until: row.until, note: row.reason } });
      planAccess.announce(tenant.id, 'section_opened');
      return res.status(201).json({ access: await planAccess.explain(await loadTenant(tenant.id)), history: await planAccess.history(tenant.id), can_open: true });
    } catch (error) {
      return fail(res, error);
    }
  });

  // One invoice of this workspace as a printable page (open it, Save as PDF).
  router.get('/tenants/:id/billing/invoices/:invoiceId', permit('platform.billing.view'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      if (!/^\d{1,15}$/.test(req.params.invoiceId)) return res.status(404).json({ error: 'Invoice not found' });
      const invoice = await runAsTenant(tenant.id, () => billing.invoices.getInvoice(req.params.invoiceId));
      return res.set(billing.invoices.PAGE_HEADERS).send(billing.invoices.renderHtml(invoice));
    } catch (error) {
      return fail(res, error);
    }
  });

  // Manual wallet correction (refund, goodwill, chargeback). A new ledger row,
  // never an edit; the reason is required and the change is audited.
  router.post('/tenants/:id/billing/wallet/adjust', permit('platform.billing.manage'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      const direction = req.body?.direction === 'debit' ? 'debit' : 'credit';
      const amountPaise = Math.round(Number(req.body?.amount_inr) * 100);
      const note = String(req.body?.note || '').trim();
      if (!Number.isInteger(amountPaise) || amountPaise <= 0 || amountPaise > 100000000) return res.status(400).json({ error: 'amount_inr must be a positive amount' });
      if (note.length < 3 || note.length > 300) return res.status(400).json({ error: 'A note of 3 to 300 characters is required' });
      const reference = `staff:${req.user.id}:${Date.now()}`;
      const result = await runAsTenant(tenant.id, () => billing.wallet[direction]({
        amountPaise, reason: req.body?.reason === 'refund' ? 'refund' : 'adjustment', referenceType: 'staff_adjustment', referenceId: reference,
        description: note, createdBy: req.user.id, meta: { staff_role: req.identity.staffRole },
      }));
      await audit.record(audit.EVENTS.WALLET_ADJUSTED, { tenantId: tenant.id, req, targetType: 'wallet_ledger', targetId: result.row?.id, meta: { direction, amount_paise: amountPaise, note } });
      return res.json({ balance_paise: result.balance_paise, entry_id: result.row?.id });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Puts a workspace on a plan without a payment (trial, offline invoice).
  router.post('/tenants/:id/billing/grant', permit('platform.billing.manage'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      const plan = await billing.plans.planByCode(req.body?.plan_code);
      if (!plan) return res.status(400).json({ error: 'Unknown plan' });
      const note = String(req.body?.note || '').trim();
      if (note.length < 3 || note.length > 300) return res.status(400).json({ error: 'A note of 3 to 300 characters is required' });
      const { subscription, renewal } = await runAsTenant(tenant.id, () => billing.subscriptions.activate({ plan, source: `staff:${req.user.id}` }));
      await audit.record(audit.EVENTS.SUBSCRIPTION_GRANTED, { tenantId: tenant.id, req, targetType: 'subscription', targetId: subscription.id, meta: { plan_code: plan.code, note, renewal } });
      planAccess.announce(tenant.id, 'plan_granted');
      return res.json({ subscription: billing.subscriptions.publicSubscription(subscription) });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Starts the one free trial (#526): the Complete plan for 7 days, AI replies capped
  // for the trial, no payment. Once per workspace (tenants.trial_used_at), never over a live paid plan.
  router.post('/tenants/:id/billing/trial', permit('platform.billing.manage'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      const note = String(req.body?.note || '').trim();
      if (note.length < 3 || note.length > 300) return res.status(400).json({ error: 'A note of 3 to 300 characters is required' });
      if (tenant.trial_used_at) return res.status(409).json({ error: 'This workspace has already had its free trial', code: 'TRIAL_ALREADY_USED' });
      const now = new Date();
      const existing = await runAsTenant(tenant.id, () => billing.subscriptions.current());
      if (billing.subscriptions.isLive(existing, now) && !existing.trial) {
        return res.status(409).json({ error: 'This workspace already has a paid plan running', code: 'PLAN_ALREADY_ACTIVE' });
      }
      const plan = await billing.plans.planByCode(billing.subscriptions.TRIAL_PLAN_CODE);
      if (!plan) return res.status(500).json({ error: 'The trial plan is missing' });
      // Claim the marker first, so two clicks cannot start two trials.
      const claimed = await runAsSystem(() => Tenants.updateOne({ id: tenant.id, trial_used_at: null }, { $set: { trial_used_at: now } }), 'admin:trial');
      if (!claimed.modifiedCount) return res.status(409).json({ error: 'This workspace has already had its free trial', code: 'TRIAL_ALREADY_USED' });
      const subscription = await runAsTenant(tenant.id, () => billing.subscriptions.startTrial({ plan, now, source: `staff:${req.user.id}:trial` }));
      await audit.record(audit.EVENTS.SUBSCRIPTION_TRIAL_STARTED, { tenantId: tenant.id, req, targetType: 'subscription', targetId: subscription.id, meta: { plan_code: plan.code, note, days: billing.subscriptions.TRIAL_DAYS, ai_reply_cap: subscription.ai_reply_cap, period_end: subscription.current_period_end } });
      planAccess.announce(tenant.id, 'trial_started');
      return res.json({ subscription: billing.subscriptions.publicSubscription(subscription, now), trial_used_at: now });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Makes good with extra validity instead of a refund: adds whole days to the paid period.
  router.post('/tenants/:id/billing/extend', permit('platform.billing.manage'), async (req, res) => {
    try {
      const tenant = await loadTenant(tenantIdParam(req));
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      const days = Number(req.body?.days);
      if (!Number.isInteger(days) || days < 1 || days > 365) return res.status(400).json({ error: 'days must be a whole number from 1 to 365' });
      const note = String(req.body?.note || '').trim();
      if (note.length < 3 || note.length > 300) return res.status(400).json({ error: 'A note of 3 to 300 characters is required' });
      const subscription = await runAsTenant(tenant.id, () => billing.subscriptions.extendDays({ days }));
      if (!subscription) return res.status(409).json({ error: 'This workspace has no subscription to extend' });
      await audit.record(audit.EVENTS.SUBSCRIPTION_EXTENDED, { tenantId: tenant.id, req, targetType: 'subscription', targetId: subscription.id, meta: { days, note, new_period_end: subscription.current_period_end } });
      planAccess.announce(tenant.id, 'plan_extended');
      return res.json({ subscription: billing.subscriptions.publicSubscription(subscription) });
    } catch (error) {
      return fail(res, error);
    }
  });

  // Changes the signed-in staff member's own password. Uses the shared
  // change-password handler: password rules, every other session revoked
  // (token_version + 1), audit event, and a fresh token for this session.
  router.post('/settings/password', (req, res) => {
    req.body = { current: req.body?.currentPassword ?? req.body?.current, newPassword: req.body?.newPassword };
    return authController.changePassword(req, res);
  });

  return router;
}

module.exports = createAdminRouter;
