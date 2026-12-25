// What a workspace's plan opens and locks, from GET /api/tenant `plan_access`:
//   { enforced, state, open: [section], extras: [section], locked: [{ section, label, plan }], next_change_at }
// `plan` is the cheapest plan on sale that opens the section, or null. The
// panel has no plan list of its own, and the server checks every request again.
// No browser or Vite dependencies, so `node --test` can load it.

const DAY = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' };
export const planDate = (value) => new Date(value).toLocaleDateString('en-IN', DAY);

// One line on what each section does, for the page that is shown when it is locked.
export const SECTION_TEXT = {
  leads: 'Every enquiry in one list, with its status, source and the person who handles it.',
  sales_tasks: 'Calls and follow-ups your team has to do today, with reminders.',
  inbox: 'Answer your WhatsApp customers together, from one shared inbox.',
  followups: 'Automatic follow-ups to leads who stopped answering.',
  templates: 'Create WhatsApp message templates and send them to Meta for approval.',
  campaigns: 'Send approved WhatsApp messages to many contacts at once and see who read them.',
  ai_brain: 'Teach the AI about your business, so it answers customers for you.',
  reports: 'See where your leads and revenue come from.',
  plugins: 'Connect Google Calendar, so meetings are booked and remembered for you.',
};

/** The locked row of a section, or null when it is open. */
export const lockOf = (access, section) => (section && access?.enforced && (access.locked || []).find((row) => row.section === section)) || null;

export const lockHint = (lock) => (lock?.plan ? `Included in the ${lock.plan.name} plan` : 'Not included in your plan');

/** The sidebar item an address belongs to. */
export function menuItemOf(menu, pathname) {
  for (const group of menu) {
    const item = group.items.find(({ path }) => pathname === path || pathname.startsWith(`${path}/`));
    if (item) return item;
  }
  return null;
}

/** True when the page at this address is locked by the plan. */
export const pageLocked = (menu, pathname, access) => Boolean(lockOf(access, menuItemOf(menu, pathname)?.section));

/** No page with leads is open: the dashboard has no numbers to show. */
export const dashboardLocked = (access) => Boolean(lockOf(access, 'leads') && lockOf(access, 'reports'));

const opens = (plan, section) => !Array.isArray(plan?.sections) || plan.sections.includes(section);

/**
 * The names of the sections that lock when `plan` is bought: the ones open now
 * (or, when the plan has ended, the ones of the last plan) that it does not
 * include. Sections opened by Getnera stay.
 */
export function willLock({ plan, plans = [], subscription = null, access, labels }) {
  if (!access?.enforced) return [];
  const running = (access.open || []).filter((key) => key !== 'dashboard');
  const last = plans.find((row) => row.code === subscription?.plan_code);
  const held = access.state === 'ended' && last ? labels.map((row) => row.key).filter((key) => opens(last, key)) : running;
  return labels.filter(({ key }) => key !== 'dashboard' && held.includes(key) && !opens(plan, key) && !(access.extras || []).includes(key)).map((row) => row.label);
}
