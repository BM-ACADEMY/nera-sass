// API-only workspaces (GET /api/tenant tenant.workspace_type): customers who
// buy only the Messaging API see a short menu. The server refuses the other
// sections too (code WORKSPACE_API_ONLY); this only shapes the screens.

// Sidebar pages an api_only workspace keeps (and everything under them).
export const API_ONLY_PATHS = ['/dashboard', '/whatsapp', '/templates', '/team', '/developer', '/support'];

/** True only when the server says this workspace is api_only. */
export const isApiOnly = (tenantData) => tenantData?.tenant?.workspace_type === 'api_only';

const under = (pathname, base) => pathname === base || String(pathname).startsWith(`${base}/`);
const keptForApiOnly = (path) => API_ONLY_PATHS.some((base) => under(path, base));

/** The sidebar groups for this workspace: unchanged unless api_only. */
export function menuForWorkspace(menu, apiOnly) {
  if (!apiOnly) return menu;
  return menu
    .map((group) => ({ ...group, items: group.items.filter((item) => keptForApiOnly(item.path)) }))
    .filter((group) => group.items.length > 0);
}

/**
 * True when an api_only workspace must leave this page: it is a sidebar page
 * (in `menu`) that its menu hides. Pages outside the sidebar (Settings,
 * Billing, My sessions) stay open.
 */
export function hiddenForWorkspace(pathname, menu, apiOnly) {
  if (!apiOnly || keptForApiOnly(pathname)) return false;
  return menu.some((group) => group.items.some((item) => under(pathname, item.path)));
}
