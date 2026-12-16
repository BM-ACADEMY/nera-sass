import { createContext, useContext } from 'react';

// True inside the app when this workspace is API only (Messaging API
// customers). Set by AppLayout from GET /api/tenant.
export const ApiOnlyContext = createContext(false);

export const useApiOnly = () => useContext(ApiOnlyContext);
