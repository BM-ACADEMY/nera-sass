import { createContext, useContext } from 'react';
import { lockOf } from '../../utils/planAccess.js';

// { access: GET /api/tenant plan_access, manage: may this person pay }. Set by AppLayout.
export const PlanAccessContext = createContext({ access: null, manage: false });

export const usePlanAccess = () => useContext(PlanAccessContext);
/** The locked row of a section, or null when the plan opens it. */
export const usePlanLock = (section) => lockOf(useContext(PlanAccessContext).access, section);
