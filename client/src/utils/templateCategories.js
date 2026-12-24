// Which template categories a workspace may use. The server sends the list for
// an API-only workspace (allowed_categories, one constant in
// server/services/workspaceType.js); null means every category.

export const LOCKED_TEXT = 'Not available in an API-only workspace';

const upper = (value) => String(value || '').toUpperCase();
export const isLocked = (category, allowed) => Array.isArray(allowed) && !allowed.map(upper).includes(upper(category));

/** The category a new template starts with. */
export const defaultCategory = (allowed, fallback) => (Array.isArray(allowed) && isLocked(fallback, allowed) ? allowed[0] || fallback : fallback);
