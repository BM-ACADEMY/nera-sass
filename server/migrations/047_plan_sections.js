#!/usr/bin/env node
/**
 * Migration 047 — which sections each plan opens. Only adds data; nothing locks
 * until PLAN_ACCESS_MODE=on.
 *
 * Written as a file only: the server never runs it.
 *
 *   MONGODB_URI=... node migrations/047_plan_sections.js            # dry run (report only, the default)
 *   MONGODB_URI=... node migrations/047_plan_sections.js --apply    # write
 *
 * 1. `sections` on the plans desk, whatsapp and complete, where the field is
 *    missing. Another plan (custom) is left alone: it opens everything, and
 *    the admin panel shows a warning.
 * 2. The same sections on what customers already bought: running periods
 *    (also cancelled ones that still run) and unpaid orders, where missing.
 *    Rows from before periods were kept get their period written first, with
 *    the plan's allowances of today.
 *
 * Changes no price, no allowance and no existing value. Safe to run again.
 */
const path = require('path');

const TAG = '[047]';

async function migrate({ apply = false, now = new Date(), log = console.log } = {}) {
  const { Plans, Subscriptions } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const plansService = require('../services/billing/plans');
  const report = { apply, plans: [], left_alone: [] };

  const rows = await runAsSystem(() => Plans.find({}, { _id: 0 }).sort({ id: 1 }).lean(), 'migration-047');
  for (const row of rows) {
    const known = plansService.DEFAULT_PLANS.find((plan) => plan.code === row.code);
    if (!known) { report.left_alone.push(row.code); continue; }
    const missing = !Array.isArray(row.sections);
    const sections = missing ? known.sections : plansService.publicPlan(row).sections;
    const withoutPeriods = await runAsSystem(() => Subscriptions.countDocuments({
      plan_id: row.id, status: { $in: ['active', 'cancelled'] }, current_period_end: { $gt: now }, 'periods.0': { $exists: false },
    }), 'migration-047');
    // The customers first: if this stops half way, a second run does the rest.
    if (apply) await plansService.keepRunning({ ...plansService.publicPlan(row), sections }, now);
    const filled = await plansService.fillSections(row.id, sections, { now, apply });
    if (apply && missing) await runAsSystem(() => Plans.updateOne({ id: row.id, sections: { $exists: false } }, { $set: { sections } }), 'migration-047');
    report.plans.push({ code: row.code, sections_added: missing, sections, periods_written: withoutPeriods, periods_filled: filled.periods, unpaid_orders_filled: filled.orders });
  }
  for (const plan of report.plans) {
    log(`${TAG} ${plan.code}: sections ${plan.sections_added ? (apply ? 'added' : 'would be added') : 'already there'} (${plan.sections.join(', ')}); running periods without a record ${plan.periods_written}, periods without sections ${plan.periods_filled}, unpaid orders ${plan.unpaid_orders_filled}`);
  }
  if (report.left_alone.length) log(`${TAG} left alone (opens everything until someone ticks its sections): ${report.left_alone.join(', ')}`);
  log(`${TAG} ${apply ? 'applied' : 'dry run, nothing written'}`);
  return report;
}

module.exports = { migrate };

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
  (async () => {
    const { connectMongo, mongoose } = require('../db/mongo');
    if (!process.argv.includes('--apply')) { mongoose.set('autoIndex', false); mongoose.set('autoCreate', false); }
    await connectMongo();
    await migrate({ apply: process.argv.includes('--apply') });
    await mongoose.disconnect();
  })().then(() => process.exit(0)).catch((error) => {
    console.error(`${TAG} failed:`, error.message);
    process.exit(1);
  });
}
