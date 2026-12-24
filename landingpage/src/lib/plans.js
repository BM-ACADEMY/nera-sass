import { useEffect, useState } from 'react'

// The price lists, as sold now: { plans, api_plans } from the Getnera API. No
// price is written in this site. The build puts the live list into the page
// (scripts/prerender.mjs) and the browser reads it again, so a price changed in
// the admin panel shows without a new deploy.
export const PLANS_API = import.meta.env.VITE_PLANS_API || 'https://api.getnera.in/api/public/plans'

const EMPTY = { plans: [], api_plans: [] }
let builtIn = null
export const setBuiltInPlans = (data) => { builtIn = data }

const clean = (data) => ({
  plans: Array.isArray(data?.plans) ? data.plans : [],
  api_plans: Array.isArray(data?.api_plans) ? data.api_plans : [],
})

let request = null
// One request for the whole page, however many sections ask.
const load = () => (request ||= fetch(PLANS_API).then((r) => (r.ok ? r.json() : Promise.reject(new Error('No price list')))).then(clean))

/** { plans, apiPlans, failed }. The lists are empty until a price is known. */
export function usePlans() {
  const [data, setData] = useState(() => clean(builtIn || (typeof window === 'undefined' ? null : window.__PLANS__) || EMPTY))
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    load().then((d) => { if (alive) setData(d) }, () => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [])
  return { plans: data.plans, apiPlans: data.api_plans, failed }
}

export const rupees = (inr) => `₹${Number(inr).toLocaleString('en-IN', { minimumFractionDigits: Number(inr) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`
