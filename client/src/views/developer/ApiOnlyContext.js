import { createContext, useContext } from 'react';

// True inside the app when this workspace is API only (Messaging API
// customers). Set once by AppLayout from GET /api/tenant; false until then.
export const ApiOnlyContext = createContext(false);

export const useApiOnly = () => useContext(ApiOnlyContext);
