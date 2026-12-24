import { createContext, useContext } from 'react';

export const NoticesContext = createContext(null);
export const useNotices = () => useContext(NoticesContext);
