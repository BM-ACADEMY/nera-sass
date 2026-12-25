/**
 * Append-only audit log writer (plan T10; Full Scope p13 step 7).
 * Events always carry the tenant they concern (or null for platform events),
 * the actor and a time. Secrets are stripped from metadata.
 */
const { AuditEvents } = require('../models');
const { runAsSystem } = require('./tenantContext');
const { stripSecrets } = require('./clientSecrets');
const { notifyStaff } = require('./realtime');

const EVENTS = Object.freeze({
  TENANT_CREATED: 'TENANT_CREATED',
  TENANT_UPDATED: 'TENANT_UPDATED',
  TENANT_SUSPENDED: 'TENANT_SUSPENDED',
  TENANT_REINSTATED: 'TENANT_REINSTATED',
  MESSAGING_API_SETTINGS_CHANGED: 'MESSAGING_API_SETTINGS_CHANGED',
  MESSAGING_API_PLAN_GRANTED: 'MESSAGING_API_PLAN_GRANTED',
  MESSAGING_API_PLAN_EXTENDED: 'MESSAGING_API_PLAN_EXTENDED',
  OTP_LIMITS_CHANGED: 'OTP_LIMITS_CHANGED',
  WORKSPACE_TYPE_CHANGED: 'WORKSPACE_TYPE_CHANGED',
  TENANT_SENDING_PAUSED: 'TENANT_SENDING_PAUSED',
  TENANT_SENDING_RESUMED: 'TENANT_SENDING_RESUMED',
  TENANT_APPEAL_EXPORTED: 'TENANT_APPEAL_EXPORTED',
  TENANT_LIFECYCLE_CHANGED: 'TENANT_LIFECYCLE_CHANGED',
  TENANT_EXPORTED: 'TENANT_EXPORTED',
  TENANT_DATA_DELETED: 'TENANT_DATA_DELETED',
  BRAND_UPDATED: 'BRAND_UPDATED',
  TOKEN_UPDATED: 'TOKEN_UPDATED',
  WHATSAPP_CONNECTED: 'WHATSAPP_CONNECTED',
  // Getnera API keys (Settings > API keys).
  API_KEY_CREATED: 'API_KEY_CREATED',
  API_KEY_REVOKED: 'API_KEY_REVOKED',
  USER_INVITED: 'USER_INVITED',
  INVITATION_REVOKED: 'INVITATION_REVOKED',
  USER_JOINED: 'USER_JOINED',
  USER_ROLE_CHANGED: 'USER_ROLE_CHANGED',
  USER_DEACTIVATED: 'USER_DEACTIVATED',
  USER_REACTIVATED: 'USER_REACTIVATED',
  // Settings > Team (and the admin panel's workspace page): people in a
  // customer workspace managed by its Owner/Admin or by platform staff.
  TEAM_MEMBER_ADDED: 'TEAM_MEMBER_ADDED',
  TEAM_MEMBER_UPDATED: 'TEAM_MEMBER_UPDATED',
  TEAM_MEMBER_ROLE_CHANGED: 'TEAM_MEMBER_ROLE_CHANGED',
  TEAM_MEMBER_PASSWORD_RESET: 'TEAM_MEMBER_PASSWORD_RESET',
  TEAM_MEMBER_DISABLED: 'TEAM_MEMBER_DISABLED',
  TEAM_MEMBER_ENABLED: 'TEAM_MEMBER_ENABLED',
  TEAM_MEMBER_REMOVED: 'TEAM_MEMBER_REMOVED',
  SESSIONS_REVOKED: 'SESSIONS_REVOKED',
  SESSION_REVOKED: 'SESSION_REVOKED',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PASSWORD_RESET: 'PASSWORD_RESET',
  MFA_ENROLLED: 'MFA_ENROLLED',
  MFA_RESET: 'MFA_RESET',
  MFA_METHOD_DISABLED: 'MFA_METHOD_DISABLED',
  PROFILE_UPDATED: 'PROFILE_UPDATED',
  LOGIN_FAILED_LOCKOUT: 'LOGIN_FAILED_LOCKOUT',
  PAYMENT_VERIFIED: 'PAYMENT_VERIFIED',
  MANUAL_GRANT_AUTHORIZED: 'MANUAL_GRANT_AUTHORIZED',
  SUBSCRIPTION_ACTIVATED: 'SUBSCRIPTION_ACTIVATED',
  ENTITLEMENT_CHANGED: 'ENTITLEMENT_CHANGED',
  CROSS_TENANT_ACCESS_DENIED: 'CROSS_TENANT_ACCESS_DENIED',
  PLATFORM_MAINTENANCE: 'PLATFORM_MAINTENANCE',
  META_INVENTORY_SYNCED: 'META_INVENTORY_SYNCED',
  META_PHONE_LINKED: 'META_PHONE_LINKED',
  META_PHONE_UNLINKED: 'META_PHONE_UNLINKED',
  META_CACHE_CLEARED: 'META_CACHE_CLEARED',
  META_PHONE_REGISTERED: 'META_PHONE_REGISTERED',
  META_TEMPLATE_CREATED: 'META_TEMPLATE_CREATED',
  META_TEMPLATE_UPDATED: 'META_TEMPLATE_UPDATED',
  META_TEMPLATE_DELETED: 'META_TEMPLATE_DELETED',
  PLATFORM_CAMPAIGN_CREATED: 'PLATFORM_CAMPAIGN_CREATED',
  PLATFORM_CAMPAIGN_UPDATED: 'PLATFORM_CAMPAIGN_UPDATED',
  PLATFORM_CAMPAIGN_CANCELLED: 'PLATFORM_CAMPAIGN_CANCELLED',
  PLATFORM_CAMPAIGN_RETRIED: 'PLATFORM_CAMPAIGN_RETRIED',
  PLATFORM_CAMPAIGN_DELETED: 'PLATFORM_CAMPAIGN_DELETED',
  APPEARANCE_UPDATED: 'APPEARANCE_UPDATED',
  APPEARANCE_RESET: 'APPEARANCE_RESET',
  APPEARANCE_LOGO_CHANGED: 'APPEARANCE_LOGO_CHANGED',
  APPEARANCE_EFFECTS_CHANGED: 'APPEARANCE_EFFECTS_CHANGED',
  APPEARANCE_UNLOCK_FAILED: 'APPEARANCE_UNLOCK_FAILED',
  CALENDAR_CONNECTED: 'CALENDAR_CONNECTED',
  CALENDAR_DISCONNECTED: 'CALENDAR_DISCONNECTED',
  FACEBOOK_PAGE_CONNECTED: 'FACEBOOK_PAGE_CONNECTED',
  FACEBOOK_PAGE_DISCONNECTED: 'FACEBOOK_PAGE_DISCONNECTED',
  FACEBOOK_LEAD_RECEIVED: 'FACEBOOK_LEAD_RECEIVED',
  PLAN_UPDATED: 'PLAN_UPDATED',
  API_PLAN_UPDATED: 'API_PLAN_UPDATED',
  APP_LOCK_ENABLED: 'APP_LOCK_ENABLED',
  APP_LOCK_DISABLED: 'APP_LOCK_DISABLED',
  APP_LOCK_PASSWORD_CHANGED: 'APP_LOCK_PASSWORD_CHANGED',
  APP_LOCK_FAILED: 'APP_LOCK_FAILED',
  APP_LOCK_SESSION_ENDED: 'APP_LOCK_SESSION_ENDED',
  ANNOUNCEMENT_SAVED: 'ANNOUNCEMENT_SAVED',
  ANNOUNCEMENT_PUBLISHED: 'ANNOUNCEMENT_PUBLISHED',
  ANNOUNCEMENT_STOPPED: 'ANNOUNCEMENT_STOPPED',
  ANNOUNCEMENT_SHOWN_AGAIN: 'ANNOUNCEMENT_SHOWN_AGAIN',
  WALLET_ADJUSTED: 'WALLET_ADJUSTED',
  SUBSCRIPTION_GRANTED: 'SUBSCRIPTION_GRANTED',
  SUBSCRIPTION_EXTENDED: 'SUBSCRIPTION_EXTENDED',
  SUBSCRIPTION_TRIAL_STARTED: 'SUBSCRIPTION_TRIAL_STARTED',
  PLAN_SECTION_OPENED: 'PLAN_SECTION_OPENED',
  PAYMENT_REFUND_NOTED: 'PAYMENT_REFUND_NOTED',
  CONTACT_EXPORTED: 'CONTACT_EXPORTED',
  WORKSPACE_EXPORTED: 'WORKSPACE_EXPORTED',
  CONTACT_ERASED: 'CONTACT_ERASED',
  REPLY_WEBHOOK_UPDATED: 'REPLY_WEBHOOK_UPDATED',
  REPLY_WEBHOOK_SECRET_ROTATED: 'REPLY_WEBHOOK_SECRET_ROTATED',
  WORKSPACE_LOGIN_LINK_SENT: 'WORKSPACE_LOGIN_LINK_SENT',
});

function actorFrom(req) {
  if (!req) return { actor_type: 'system', actor_user_id: null, ip: null };
  const identity = req.identity;
  let actorType = 'system';
  if (identity?.kind === 'staff') actorType = 'staff';
  else if (identity?.kind === 'tenant') actorType = 'user';
  else if (identity?.kind === 'service') actorType = 'service';
  return {
    actor_type: actorType,
    actor_user_id: req.user?.id ?? null,
    // Name and role at the time of the action, so the activity log still
    // reads right after the person is renamed or removed.
    actor_name: req.user?.name || null,
    actor_role: identity?.kind === 'staff' ? (identity.staffRole || 'staff') : (identity?.role || null),
    ip: req.ip || null,
  };
}

/**
 * record(event, { tenantId, req, targetType, targetId, summary, meta })
 * `summary` is a short plain-English line for the activity log (no secrets,
 * passwords, codes or message text).
 * Never throws: a failed audit write is logged, the caller continues, unless
 * `strict: true` (exports and deletions refuse to proceed without their log).
 */
async function record(event, { tenantId = null, req = null, actor = null, targetType = null, targetId = null, summary = null, meta = {}, strict = false } = {}) {
  const who = actor || actorFrom(req);
  try {
    await runAsSystem(() => AuditEvents.create({
      tenant_id: tenantId == null ? null : Number(tenantId),
      event,
      actor_type: who.actor_type,
      actor_user_id: who.actor_user_id ?? null,
      actor_name: who.actor_name ?? null,
      actor_role: who.actor_role ?? null,
      target_type: targetType,
      target_id: targetId == null ? null : String(targetId),
      ip: who.ip ?? null,
      summary: summary ? String(summary).slice(0, 300) : null,
      meta: stripSecrets(meta),
      created_at: new Date(),
    }), 'audit');
    // Every audited change is something the admin panel shows: tell open
    // admin sessions to refresh (event name and ids only, no details).
    notifyStaff('admin:changed', { event, tenant_id: tenantId == null ? null : Number(tenantId), target_type: targetType });
  } catch (error) {
    console.error(`[audit] Failed to record ${event}:`, error.message);
    // strict: the caller must not go on without the log entry (data exports).
    if (strict) throw error;
  }
}

module.exports = { EVENTS, record, actorFrom };
