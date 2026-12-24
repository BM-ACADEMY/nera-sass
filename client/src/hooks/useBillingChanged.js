import { useEffect } from 'react';
import { BILLING_CHANGED } from '../utils/renewals.js';

/** Loads a page again after a plan was paid from the renewal reminder. */
export function useBillingChanged(load) {
  useEffect(() => {
    window.addEventListener(BILLING_CHANGED, load);
    return () => window.removeEventListener(BILLING_CHANGED, load);
  }, [load]);
}
