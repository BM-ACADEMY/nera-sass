#!/usr/bin/env node
/**
 * What each workspace would lose with PLAN_ACCESS_MODE=on. READ ONLY: it writes
 * nothing, whatever the mode is. Run it after migration 047 and before "on".
 *
 *   MONGODB_URI=... node scripts/plan-access-report.js                  # text
 *   MONGODB_URI=... node scripts/plan-access-report.js --json           # the same as JSON
 *   ... --tenant 12                                                    # one workspace
 *   ... --would-lose                                                   # only those that lose something
 *
 * "Uses" is what is in the workspace now or in the last 30 days: counts only,
 * no names, phone numbers or message texts of contacts.
 */
const path = require('path');

const DAY_MS = 24 * 60 * 60 * 1000;
const day = (value) => (value ? new Date(value).toISOString().slice(0, 10) : '-');

async function report({ tenantId = null, now = new Date() } = {}) {
  const models = require('../models');
  const { Appointments, BrainProfiles, Campaigns, Conversations, FollowupRules, GoogleCalendarCredentials, Leads, PlanAccessReports, Plans, SalesTasks, Templates, Tenants, Users, WalletLedger } = models;
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const { SECTION_LABELS } = require('../services/permissions');
  const planAccess = require('../services/planAccess');
  const plansService = require('../services/billing/plans');
  const workspaceType = require('../services/workspaceType');
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const system = (fn) => runAsSystem(fn, 'plan-access-report');

  const planRows = (await system(() => Plans.find({}, { _id: 0 }).sort({ sort_order: 1 }).lean())).map(plansService.publicPlan);
  const tenants = await system(() => Tenants.find({ status: { $ne: 'deleted' }, ...(tenantId ? { id: Number(tenantId) } : {}) }, { _id: 0, id: 1, name: 1, status: 1, workspace_type: 1, extra_sections: 1, ai_enabled: 1 }).sort({ id: 1 }).lean());

  const workspaces = [];
  for (const tenant of tenants) {
    const access = await planAccess.load({ tenant, now });
    const row = await runAsTenant(tenant.id, async () => {
      const [people, leads, chats, tasks, rules, followupsDue, templates, campaigns, scheduled, running, aiOn, calendar, upcoming, appointments, extraNumbers] = await Promise.all([
        Users.countDocuments({ is_active: { $ne: false } }),
        Leads.countDocuments({}),
        Conversations.countDocuments({ last_message_at: { $gte: since } }),
        SalesTasks.countDocuments({ created_at: { $gte: since }, deleted_at: null }),
        FollowupRules.countDocuments({}),
        Leads.countDocuments({ ai_followup_due: { $ne: null } }),
        Templates.countDocuments({}),
        Campaigns.countDocuments({ created_at: { $gte: since } }),
        Campaigns.countDocuments({ status: 'scheduled' }),
        Campaigns.countDocuments({ status: 'running' }),
        BrainProfiles.countDocuments({ ai_enabled: true }),
        GoogleCalendarCredentials.countDocuments({ refresh_token_encrypted: { $nin: [null, ''] } }),
        Leads.countDocuments({ call_booked_at: { $gt: now }, booking_status: 'confirmed' }),
        Appointments.countDocuments({ start_at: { $gt: now }, status: { $ne: 'cancelled' } }),
        // A purchase that failed was paid back at once (reason "refund").
        WalletLedger.find({ $or: [{ reason: 'extra_number' }, { reason: 'refund', reference_type: 'extra_undo', 'meta.kind': 'number' }] }, { _id: 0, reason: 1, amount_paise: 1, created_at: 1 }).lean(),
      ]);
      const uses = {
        leads: leads && `${leads} leads`,
        inbox: chats && `${chats} chats in 30 days`,
        sales_tasks: tasks && `${tasks} tasks in 30 days`,
        followups: (rules || followupsDue) && `${rules} rules, ${followupsDue} AI follow-ups waiting`,
        templates: templates && `${templates} templates`,
        campaigns: (campaigns || scheduled || running) && `${campaigns} campaigns in 30 days, ${scheduled} SCHEDULED, ${running} RUNNING`,
        ai_brain: aiOn && tenant.ai_enabled !== false && 'AI replies are ON',
        plugins: (calendar || upcoming || appointments) && `${calendar ? 'calendar CONNECTED' : 'no calendar connected'}, ${upcoming + appointments} upcoming meetings (these stay)`,
      };
      const bought = extraNumbers.filter((r) => r.reason === 'extra_number');
      const back = extraNumbers.filter((r) => r.reason === 'refund');
      const paise = (rows) => rows.reduce((sum, r) => sum + Math.abs(Number(r.amount_paise)), 0);
      const paid = paise(bought) - paise(back);
      return { people, uses, extraNumbers: paid > 0 ? { times: bought.length - back.length, inr: paid / 100, last: bought.map((r) => r.created_at).sort().at(-1) } : null };
    });
    const apiOnly = workspaceType.isApiOnly(tenant);
    const loses = apiOnly ? [] : plansService.PLAN_SECTIONS.filter((section) => !access.open.has(section));
    workspaces.push({
      id: tenant.id, name: tenant.name, status: tenant.status, type: workspaceType.typeOf(tenant), people: row.people,
      state: access.state, plan: access.plan?.name || access.subscription?.plan_name || null, ends: access.until || access.subscription?.current_period_end || null,
      no_plan: ['none', 'ended'].includes(access.state),
      uses: Object.fromEntries(Object.entries(row.uses).filter(([, text]) => text)),
      loses: loses.map((section) => ({ section, label: SECTION_LABELS[section], in_use: row.uses[section] || null })),
      extra_numbers_paid: row.extraNumbers,
    });
  }
  const noted = await system(() => PlanAccessReports.aggregate([
    ...(tenantId ? [{ $match: { tenant_id: Number(tenantId) } }] : []),
    { $group: { _id: { tenant_id: '$tenant_id', section: '$section', kind: '$kind', what: '$what' }, count: { $sum: '$count' }, last: { $max: '$last_at' } } }, { $sort: { count: -1 } }, { $limit: 200 },
  ]));
  return {
    at: now,
    mode: planAccess.mode(),
    plans: planRows.map((plan) => ({ code: plan.code, on_sale: plan.is_active, sections: plan.sections, ai_replies_month: plan.ai_replies_month })),
    plans_without_sections: planRows.filter((plan) => !plan.sections).map((plan) => plan.code),
    // An allowance of 0 blocks AI replies at once, in every mode.
    plans_with_zero_ai_replies: planRows.filter((plan) => plan.ai_replies_month === 0).map((plan) => plan.code),
    workspaces,
    noted_in_report_mode: noted.map((row) => ({ ...row._id, count: row.count, last: row.last })),
  };
}

function print(result, { onlyLosing = false } = {}) {
  const lines = [`Plan access report, ${result.at.toISOString()} (mode now: ${result.mode}). Nothing was changed.`, '', 'PLANS'];
  for (const plan of result.plans) lines.push(`  ${plan.code}${plan.on_sale ? '' : ' (not on sale)'}: ${plan.sections ? plan.sections.join(', ') : 'NO SECTIONS CHOSEN, opens everything'}; ${plan.ai_replies_month === -1 ? 'unlimited' : plan.ai_replies_month} AI replies a month`);
  lines.push(`  Plans with 0 AI replies today: ${result.plans_with_zero_ai_replies.join(', ') || 'none'}`);
  const shown = result.workspaces.filter((row) => !onlyLosing || row.loses.length);
  const without = result.workspaces.filter((row) => row.no_plan && row.type !== 'api_only');
  lines.push('', `WORKSPACES: ${result.workspaces.length}; without a running plan: ${without.length}; would lose something they use: ${result.workspaces.filter((row) => row.loses.some((item) => item.in_use)).length}`);
  for (const row of shown) {
    lines.push('', `${row.no_plan && row.type !== 'api_only' ? '!! NO PLAN  ' : ''}#${row.id} ${row.name} [${row.type}${row.status !== 'active' ? `, ${row.status}` : ''}] ${row.plan || 'no plan'} (${row.state}), ends ${day(row.ends)}, ${row.people} people`);
    if (Object.keys(row.uses).length) lines.push(`    uses:  ${Object.values(row.uses).join('; ')}`);
    if (row.loses.length) lines.push(`    loses: ${row.loses.map((item) => `${item.label}${item.in_use ? ` (IN USE: ${item.in_use})` : ''}`).join('; ')}`);
    if (row.extra_numbers_paid) lines.push(`    PAID FOR AN EXTRA WHATSAPP NUMBER: ₹${row.extra_numbers_paid.inr} in ${row.extra_numbers_paid.times} purchase(s), last ${day(row.extra_numbers_paid.last)}`);
  }
  if (result.noted_in_report_mode.length) {
    lines.push('', 'NOTED WHILE THE MODE WAS "report" (what "on" would have stopped)');
    for (const row of result.noted_in_report_mode) lines.push(`  #${row.tenant_id} ${row.section}: ${row.kind} ${row.what}, ${row.count}x, last ${day(row.last)}`);
  }
  return lines.join('\n');
}

module.exports = { report, print };

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
  const at = process.argv.indexOf('--tenant');
  (async () => {
    const { connectMongo, mongoose } = require('../db/mongo');
    // Read only: not even an index or an empty collection is created.
    mongoose.set('autoIndex', false);
    mongoose.set('autoCreate', false);
    await connectMongo();
    const result = await report({ tenantId: at > -1 ? process.argv[at + 1] : null });
    console.log(process.argv.includes('--json') ? JSON.stringify(result, null, 2) : print(result, { onlyLosing: process.argv.includes('--would-lose') }));
    await mongoose.disconnect();
  })().then(() => process.exit(0)).catch((error) => {
    console.error('[plan access report] failed:', error.message);
    process.exit(1);
  });
}
