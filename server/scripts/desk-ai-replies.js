#!/usr/bin/env node
/**
 * Desk without AI replies. Run it when PLAN_ACCESS_MODE is switched to "on",
 * after migration 047; not before, or new Desk customers lose their AI replies
 * while nothing is locked yet.
 *
 *   MONGODB_URI=... node scripts/desk-ai-replies.js            # dry run (the default)
 *   MONGODB_URI=... node scripts/desk-ai-replies.js --apply    # write
 *   MONGODB_URI=... node scripts/desk-ai-replies.js --undo     # put the plan back (add --apply to write)
 *
 * --apply, in this order:
 *   1. running Desk periods and unpaid Desk orders keep today's AI replies and
 *      get AI Brain, until they end;
 *   2. the plan gets 0 AI replies a month and loses its AI line on the card.
 *      The values it had are kept on the plan for --undo.
 * --undo puts back the plan's AI replies and features. What customers were
 * given in step 1 stays: it only ever gives more.
 *
 * Never changes a price. Safe to run again.
 */
const path = require('path');

const CODE = 'desk';
const TAG = '[desk AI replies]';
const isAiLine = (text) => /\bAI repl(y|ies)\b/i.test(text);

async function run({ apply = false, undo = false, now = new Date(), log = console.log } = {}) {
  const { BillingOrders, Plans, Subscriptions } = require('../models');
  const { runAsSystem } = require('../services/tenantContext');
  const plansService = require('../services/billing/plans');
  const system = (fn) => runAsSystem(fn, 'desk-ai-replies');
  const mark = apply ? '' : ' (dry run, nothing written)';

  const row = await system(() => Plans.findOne({ code: CODE }, { _id: 0 }).lean());
  if (!row) throw new Error('There is no plan with the code "desk"');

  if (undo) {
    const saved = row.before_ai_removed;
    if (!saved) { log(`${TAG} nothing to undo`); return { undone: false }; }
    // Only the AI line comes back; other edits of the features since then stay.
    const features = [...row.features, ...saved.features.filter((line) => isAiLine(line) && !row.features.includes(line))];
    log(`${TAG} plan back to ${saved.ai_replies_month} AI replies a month; features: ${features.join(' | ')}${mark}`);
    if (apply) await system(() => Plans.updateOne({ id: row.id }, { $set: { ai_replies_month: saved.ai_replies_month, features, updated_at: now }, $unset: { before_ai_removed: '' } }));
    return { undone: true, ai_replies_month: saved.ai_replies_month };
  }

  if (!Array.isArray(row.sections)) throw new Error('Run migration 047 first: the Desk plan has no sections yet');
  const replies = Number(row.ai_replies_month);
  const running = { plan_id: row.id, status: { $in: ['active', 'cancelled'] }, current_period_end: { $gt: now } };
  const unpaid = { purpose: 'subscription', plan_id: row.id, status: { $in: ['created', 'failed', 'paid'] }, 'meta.terms': { $type: 'object' } };
  const [customers, orders] = await system(() => Promise.all([Subscriptions.countDocuments(running), BillingOrders.countDocuments(unpaid)]));
  if (replies === 0) {
    log(`${TAG} the plan already has 0 AI replies; nothing to do`);
    return { changed: false, customers, orders };
  }
  if (row.sections.includes('ai_brain')) throw new Error('The Desk plan includes AI Brain. Untick it in Plans & prices first, or keep its AI replies.');

  const features = row.features.filter((line) => !isAiLine(line));
  log(`${TAG} ${customers} running Desk ${customers === 1 ? 'customer keeps' : 'customers keep'} ${replies} AI replies and AI Brain until the period ends; ${orders} unpaid ${orders === 1 ? 'order' : 'orders'} too${mark}`);
  log(`${TAG} plan: ${replies} -> 0 AI replies a month; features: ${row.features.join(' | ')} -> ${features.join(' | ')}${mark}`);
  if (!apply) return { changed: true, customers, orders };

  const plan = plansService.publicPlan(row);
  await plansService.keepRunning(plan, now);
  await plansService.fillSections(row.id, plan.sections, { now });
  await system(async () => {
    await Subscriptions.updateMany(running, { $addToSet: { 'periods.$[p].terms.sections': 'ai_brain' }, $max: { 'periods.$[p].terms.ai_replies_month': replies } }, { arrayFilters: [{ 'p.until': { $gt: now }, 'p.terms': { $type: 'object' } }] });
    await BillingOrders.updateMany(unpaid, { $addToSet: { 'meta.terms.sections': 'ai_brain' }, $max: { 'meta.terms.ai_replies_month': replies } });
    // Last, so a stop half way leaves customers with more, never with less.
    const saved = await Plans.updateOne({ id: row.id, updated_at: row.updated_at, ai_replies_month: row.ai_replies_month }, { $set: { ai_replies_month: 0, features, before_ai_removed: { ai_replies_month: replies, features: row.features, at: now }, updated_at: now } });
    if (!saved.modifiedCount) throw new Error('Someone changed the Desk plan meanwhile. Run this again.');
  });
  log(`${TAG} done`);
  return { changed: true, customers, orders };
}

module.exports = { run };

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
  (async () => {
    const { connectMongo, mongoose } = require('../db/mongo');
    if (!process.argv.includes('--apply')) { mongoose.set('autoIndex', false); mongoose.set('autoCreate', false); }
    await connectMongo();
    await run({ apply: process.argv.includes('--apply'), undo: process.argv.includes('--undo') });
    await mongoose.disconnect();
  })().then(() => process.exit(0)).catch((error) => {
    console.error(`${TAG} failed:`, error.message);
    process.exit(1);
  });
}
