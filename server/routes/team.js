/**
 * Customer workspace administration. Every route here requires a customer
 * login (`auth`): it re-reads the user and tenant and runs the request in that
 * tenant's context. Platform staff use /api/admin instead.
 *   /api/tenant        workspace summary and tenant-level settings
 *   /api/team/...      users, invitations, roles, deactivation (plans A1, A3, A6, B10)
 * The tenant always comes from the signed-in user, never from the request.
 */
const express = require('express');
const { platformNumber } = require('../services/platformInbox');
const supportChat = require('../services/supportChat');
const assistant = require('../services/assistant');
const { Tenants, Invitations } = require('../models');
const { runAsSystem } = require('../services/tenantContext');
const { requirePermission, can, grantableSections, SECTIONS } = require('../services/permissions');
const { auth } = require('../middleware/authMiddleware');
const { seatUsage } = require('../services/entitlements');
const billingLimits = require('../services/billing/limits');
const billingSubscriptions = require('../services/billing/subscriptions');
const invitations = require('../services/invitations');
const userAdmin = require('../services/userAdmin');
const teamMembers = require('../services/teamMembers');
const audit = require('../services/audit');
const messagingApiGate = require('../services/messagingApiGate');
const workspaceType = require('../services/workspaceType');

const planAccess = require('../services/planAccess');

const router = express.Router();

// This router is mounted on /api, so authentication is limited to its own
// prefixes (/tenant, /tenant/*, /team/*) and leaves every other /api route alone.
router.use(['/tenant', '/team'], auth);

function fail(res, error) {
  if (error.status && error.status < 500) return res.status(error.status).json({ error: error.message, details: error.details });
  console.error('[team]', error.message);
  return res.status(500).json({ error: 'Server error' });
}

const actorOf = (req) => ({ id: req.user.id, kind: 'tenant', role: req.identity.role, sections: req.identity.sections, name: req.user.name });

// Workspace summary for any signed-in member. tenant.ai_enabled is false only
// when the workspace turned its AI off (AI Brain toggle); missing means on.
router.get('/tenant', async (req, res) => {
  try {
    const tenantId = req.identity.tenantId;
    const [tenant, seats, limits, subscription, supportNumber, planAccessNow] = await Promise.all([
      runAsSystem(() => Tenants.findOne({ id: tenantId }, { _id: 0, id: 1, name: 1, status: 1, language: 1, currency: 1, tax_treatment: 1, timezone: 1, owner_user_id: 1, created_at: 1, ai_enabled: 1, messaging_api: 1, workspace_type: 1, support_whatsapp: 1 }).lean(), 'team'),
      seatUsage(tenantId),
      billingLimits.limits(null),
      billingSubscriptions.current(),
      platformNumber(),
      // Which sections the plan opens, and the plan that opens each locked one.
      // Not readable: the panel shows its error screen with "Try again", never
      // a lock.
      planAccess.forPanel(req).catch((error) => {
        console.error('[team] plan access:', error.message);
        return { ...planAccess.UNAVAILABLE, enforced: true, unavailable: true, open: [], locked: [], next_change_at: null };
      }),
    ]);
    // Only the switch leaves the server, never the approved sending numbers.
    const messagingApiEnabled = messagingApiGate.isEnabled(tenant);
    if (tenant) delete tenant.messaging_api;
    return res.json({
      tenant: tenant && { ...tenant, workspace_type: workspaceType.typeOf(tenant), messaging_api_enabled: messagingApiEnabled },
      support_chat_enabled: supportChat.enabled(),
      assistant_enabled: assistant.enabled(),
      support_number: supportNumber, // Getnera's own WhatsApp number, for its logo in WhatsApp Chat
      lifecycle: { state: req.lifecycle.state, access: req.lifecycle.access },
      // Seats come from the plan (plus extra seats from the wallet); a
      // workspace without a plan keeps its single login.
      usage: { users: seats.activeUsers, pending_invitations: seats.pendingInvitations, max_users: limits.seats },
      subscription: billingSubscriptions.publicSubscription(subscription),
      plan_access: planAccessNow,
      permissions: {
        view_team: can(req.identity, 'team.view'),
        manage_team: can(req.identity, 'team.manage'),
        manage_settings: can(req.identity, 'tenant.settings'),
        manage_whatsapp: can(req.identity, 'whatsapp.manage'),
        view_billing: can(req.identity, 'billing.view'),
        manage_billing: can(req.identity, 'billing.manage'),
        view_activity: can(req.identity, 'activity.view'),
        export_workspace: can(req.identity, 'workspace.export'),
        manage_integrations: can(req.identity, 'integrations.manage'),
        manage_api_keys: can(req.identity, 'api_keys.manage'),
      },
      // The sidebar sections this person can open (the server refuses the rest).
      role: req.identity.role,
      sections: req.identity.sections,
    });
  } catch (error) {
    return fail(res, error);
  }
});

// Tenant-level settings (Full Scope standing rule 6). Customers change only
// the language; name, currency, timezone and tax treatment are set by the
// Getnera team (admin panel) and are read-only here.
const SETTING_FIELDS = ['language'];
const PLATFORM_FIELDS = ['name', 'currency', 'tax_treatment', 'timezone', 'status'];
router.patch('/tenant/settings', requirePermission('tenant.settings'), async (req, res) => {
  try {
    if (PLATFORM_FIELDS.some((field) => req.body?.[field] !== undefined)) {
      return res.status(400).json({ error: 'Workspace name, currency, timezone and tax treatment are set by the Getnera team. Contact support to change them.', code: 'SETTING_MANAGED_BY_PLATFORM' });
    }
    const changes = {};
    for (const field of SETTING_FIELDS) {
      if (req.body?.[field] === undefined) continue;
      const value = String(req.body[field]).trim();
      if (!value || value.length > 40) return res.status(400).json({ error: 'Choose a language from the list.' });
      changes[field] = value;
    }
    if (req.body?.support_whatsapp !== undefined) {
      if (typeof req.body.support_whatsapp !== 'boolean') return res.status(400).json({ error: 'support_whatsapp must be true or false.' });
      changes.support_whatsapp = req.body.support_whatsapp;
    }
    if (!Object.keys(changes).length) return res.status(400).json({ error: 'Nothing to update' });
    const tenantId = req.identity.tenantId;
    const tenant = await runAsSystem(() => Tenants.findOneAndUpdate({ id: tenantId }, { $set: { ...changes, updated_at: new Date() } }, { new: true, projection: { _id: 0, extra_sections: 0 } }).lean(), 'team');
    await audit.record(audit.EVENTS.TENANT_UPDATED, { tenantId, req, targetType: 'tenant', targetId: tenantId, summary: `Changed workspace settings: ${Object.entries(changes).map(([field, value]) => `${field} to "${value}"`).join(', ')}`, meta: { changes } });
    return res.json({ tenant });
  } catch (error) {
    return fail(res, error);
  }
});

router.get('/team/users', requirePermission('team.view'), async (req, res) => {
  try {
    const tenantId = req.identity.tenantId;
    const [users, pending, seats, limit] = await Promise.all([
      userAdmin.listTenantUsers(tenantId),
      Invitations.find({ accepted_at: null, revoked_at: null }, { _id: 0 }).sort({ created_at: -1 }).lean(),
      seatUsage(tenantId),
      billingLimits.seatLimit(null),
    ]);
    return res.json({
      // status: active | disabled; must_change_password: still on a temporary password.
      users,
      invitations: pending.map(invitations.publicInvitation),
      seats: { used: seats.used, limit, max_users: limit, active_users: seats.activeUsers, pending_invitations: seats.pendingInvitations },
      can_manage: can(req.identity, 'team.manage'),
      // Every section, and the ones this person may tick for someone else.
      sections: SECTIONS,
      grantable_sections: can(req.identity, 'team.manage') ? grantableSections(actorOf(req)) : [],
    });
  } catch (error) {
    return fail(res, error);
  }
});

// Adds a person: method 'password' creates the login now with a temporary
// password (they choose their own at first sign-in) and emails them how to
// sign in; method 'invite' emails an invitation link. delivery.delivered says
// whether the email went out. The password is never returned, logged or
// emailed.
router.post('/team/users', requirePermission('team.manage'), async (req, res) => {
  try {
    const body = req.body || {};
    const result = await teamMembers.createMember({
      tenantId: req.identity.tenantId,
      actor: actorOf(req),
      name: body.name,
      email: body.email,
      phone: body.phone,
      role: body.role,
      sections: body.sections,
      method: body.method,
      password: body.password,
      req,
    });
    return res.status(201).json(result);
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/team/invitations', requirePermission('team.manage'), async (req, res) => {
  try {
    const actor = actorOf(req);
    const role = teamMembers.cleanRole(req.body?.role || 'staff');
    if (['owner', 'admin'].includes(role) && req.identity.role !== 'owner') return res.status(403).json({ error: 'Only an Owner can invite an Owner or Admin' });
    const sections = teamMembers.resolveSections(actor, { role, rawRole: req.body?.role || 'staff', requested: req.body?.sections });
    const result = await invitations.createInvitation({
      tenantId: req.identity.tenantId,
      email: req.body?.email,
      name: req.body?.name,
      phone: typeof req.body?.phone === 'string' ? req.body.phone : null,
      role,
      sections: sections || undefined,
      invitedBy: { id: req.user.id, name: req.user.name },
      req,
    });
    return res.status(201).json({ invitation: result.invitation, delivery: result.delivery }); // never the raw token
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/team/invitations/:id/resend', requirePermission('team.manage'), async (req, res) => {
  try {
    return res.json(await invitations.resendInvitation({ invitationId: req.params.id, tenantId: req.identity.tenantId, invitedBy: { id: req.user.id, name: req.user.name }, req }));
  } catch (error) {
    return fail(res, error);
  }
});

router.delete('/team/invitations/:id', requirePermission('team.manage'), async (req, res) => {
  try {
    return res.json({ invitation: await invitations.revokeInvitation({ invitationId: req.params.id, tenantId: req.identity.tenantId, revokedBy: req.user.id, req }) });
  } catch (error) {
    return fail(res, error);
  }
});

// Name, phone, role and sections (any of them).
router.patch('/team/users/:id', requirePermission('team.manage'), async (req, res) => {
  try {
    const { name, phone, role, sections } = req.body || {};
    return res.json({ user: await teamMembers.updateMember({ tenantId: req.identity.tenantId, userId: req.params.id, actor: actorOf(req), changes: { name, phone, role, sections }, req }) });
  } catch (error) {
    return fail(res, error);
  }
});

router.patch('/team/users/:id/role', requirePermission('team.manage'), async (req, res) => {
  try {
    return res.json({ user: await teamMembers.updateMember({ tenantId: req.identity.tenantId, userId: req.params.id, actor: actorOf(req), changes: { role: req.body?.role ?? '' }, req }) });
  } catch (error) {
    return fail(res, error);
  }
});

// A new temporary password: they must choose their own at the next sign-in,
// and every session they have ends now.
router.post('/team/users/:id/reset-password', requirePermission('team.manage'), async (req, res) => {
  try {
    return res.json({ user: await teamMembers.resetPassword({ tenantId: req.identity.tenantId, userId: req.params.id, actor: actorOf(req), password: req.body?.password, req }) });
  } catch (error) {
    return fail(res, error);
  }
});

// Removes a person from the workspace (soft: the login is switched off and
// hidden; the record stays for the history).
router.delete('/team/users/:id', requirePermission('team.manage'), async (req, res) => {
  try {
    return res.json(await teamMembers.removeMember({ tenantId: req.identity.tenantId, userId: req.params.id, actor: actorOf(req), req }));
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/team/users/:id/deactivate', requirePermission('team.manage'), async (req, res) => {
  try {
    return res.json({ user: await teamMembers.setActive({ tenantId: req.identity.tenantId, userId: req.params.id, active: false, actor: actorOf(req), req }) });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/team/users/:id/reactivate', requirePermission('team.manage'), async (req, res) => {
  try {
    return res.json({ user: await teamMembers.setActive({ tenantId: req.identity.tenantId, userId: req.params.id, active: true, actor: actorOf(req), req }) });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/team/users/:id/revoke-sessions', requirePermission('team.manage'), async (req, res) => {
  try {
    return res.json(await userAdmin.revokeSessions({ tenantId: req.identity.tenantId, userId: req.params.id, actor: actorOf(req), req }));
  } catch (error) {
    return fail(res, error);
  }
});

module.exports = router;
