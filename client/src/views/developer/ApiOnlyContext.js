import { createContext, useContext } from 'react';

// True inside the app when this workspace is API only (Messaging API
// customers). Set by AppLayout from GET /api/tenant.
export const ApiOnlyContext = createContext(false);

export const useApiOnly = () => useContext(ApiOnlyContext);

// The last known type per workspace, so the first paint after a reload shows
// the right dashboard and menu instead of flashing the full app. The server
// answer always wins; this is display only (the server blocks the routes).
const key = (tenantId) => `getnera_api_only_${tenantId ?? 'none'}`;

export function readCachedApiOnly(tenantId) {
  try {
    const v = localStorage.getItem(key(tenantId));
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

export function writeCachedApiOnly(tenantId, value) {
  try { localStorage.setItem(key(tenantId), value ? '1' : '0'); } catch { /* storage blocked */ }
}
