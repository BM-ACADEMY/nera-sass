/**
 * Workspace type: 'full' (the whole app) or 'api_only' (customers who buy only
 * the Messaging API: OTP and notifications).
 *
 * Stored on the tenant as `workspace_type`. Missing or unknown means 'full', so
 * every existing workspace is unchanged. Only platform staff set it (admin
 * panel, PUT /api/admin/tenants/:id/workspace-type).
 *
 * An api_only workspace keeps Dashboard, WhatsApp Number, Templates, Team and
 * the Developer pages. Every other section is refused by requireSection
 * (services/permissions.js) with code WORKSPACE_API_ONLY.
 */
const WORKSPACE_TYPES = ['full', 'api_only'];
// Sections (permissions.SECTIONS) an api_only workspace may still use.
const API_ONLY_SECTIONS = ['dashboard', 'templates'];

// Template categories an api_only workspace may create, edit and submit. The
// Messaging API sends OTPs with AUTHENTICATION templates. UTILITY templates made
// before this rule stay visible, can be deleted, and approved ones keep working
// on the notifications endpoint (messagingApiRules.templateAllowed).
// The first one is preselected. The panel gets this list from the server, so
// this is the only place to change it.
const API_ONLY_TEMPLATE_CATEGORIES = ['AUTHENTICATION'];

const typeOf = (tenant) => (tenant && tenant.workspace_type === 'api_only' ? 'api_only' : 'full');
const isApiOnly = (tenant) => typeOf(tenant) === 'api_only';
const cleanType = (value) => (WORKSPACE_TYPES.includes(value) ? value : null);

/** True when this workspace may use at least one of the sections. */
const sectionsAllowed = (tenant, sections) => !isApiOnly(tenant) || sections.some((s) => API_ONLY_SECTIONS.includes(s));

/** The categories this workspace may use, or null for all of them. */
const templateCategories = (tenant) => (isApiOnly(tenant) ? API_ONLY_TEMPLATE_CATEGORIES : null);
/** False when one of the categories is locked. A missing category is locked too. */
const templateCategoryAllowed = (tenant, ...categories) => {
  const allowed = templateCategories(tenant);
  return !allowed || categories.every((c) => allowed.includes(String(c || '').trim().toUpperCase()));
};
const CATEGORY_NOT_ALLOWED = Object.freeze({
  error: 'This template category is not available in an API-only workspace. Use Authentication.', code: 'CATEGORY_NOT_ALLOWED',
});

module.exports = {
  WORKSPACE_TYPES, API_ONLY_SECTIONS, API_ONLY_TEMPLATE_CATEGORIES, CATEGORY_NOT_ALLOWED,
  typeOf, isApiOnly, cleanType, sectionsAllowed, templateCategories, templateCategoryAllowed,
};
