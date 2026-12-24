/**
 * #208 data fix (NOT run automatically). Safe to run again.
 *   node server/scripts/fix-208-refusals-and-followup-cap.js           dry run: only prints what it would change
 *   node server/scripts/fix-208-refusals-and-followup-cap.js --apply   writes
 *
 * 1. Leads whose LAST inbound message is a refusal ("No", "not interested", ...)
 *    and who are not yet opted out: opted_out + whatsapp_opt_out + timestamps,
 *    opt_out_reason 'refused', queued follow-up cleared, follow-up allowance used up.
 * 2. Leads that already got AI_FOLLOWUP_MAX_TOTAL (default 1) or more follow-ups
 *    (counted as ai_followups_sent, or ai_followup_step on old rows) but still have
 *    a queued ai_followup_due: due set to null, ai_followups_sent filled in.
 */
const { connectMongo } = require('../db/mongo');
const { Leads, Conversations, Messages } = require('../models');
const { runAsSystem } = require('../services/tenantContext');
const { optOutIntent } = require('../services/optOutKeywords');
const ai = require('../services/aiAutomation');

const APPLY = process.argv.includes('--apply');
const sys = (fn) => runAsSystem(fn, 'fix-208');

async function main() {
  await connectMongo();
  const cap = ai.followupCap();
  const stats = { checked: 0, refusals: 0, over_cap_cleared: 0 };
  const leads = await sys(() => Leads.find({ last_inbound_at: { $ne: null } }, { _id: 0, id: 1, tenant_id: 1, opted_out: 1, whatsapp_opt_out: 1, ai_followup_due: 1, ai_followup_step: 1, ai_followups_sent: 1 }).lean());
  for (const lead of leads) {
    stats.checked += 1;
    const used = ai.followupsUsed(lead);
    let refused = false;
    if (!ai.optedOut(lead)) {
      const conversationIds = await sys(() => Conversations.distinct('id', { lead_id: lead.id }));
      const last = conversationIds.length
        ? await sys(() => Messages.findOne({ conversation_id: { $in: conversationIds }, direction: 'inbound' }, { _id: 0, id: 1, content: 1 }).sort({ sent_at: -1, id: -1 }).lean())
        : null;
      const replyingTo = last ? await sys(() => ai.replyingTo({ leadId: lead.id, conversationIds, beforeId: last.id })) : null;
      refused = Boolean(last && optOutIntent(last.content, replyingTo));
    }
    if (refused) {
      stats.refusals += 1;
      console.log(`[refusal] lead ${lead.id} (tenant ${lead.tenant_id}) -> opted out, follow-ups cancelled`);
      if (APPLY) {
        const at = new Date();
        await sys(() => Leads.updateOne({ id: lead.id }, { $set: {
          opted_out: true, opted_out_at: at, whatsapp_opt_out: true, whatsapp_opt_out_at: at, opt_out_reason: 'refused',
          ai_followup_due: null, ai_followup_step: Math.max(cap, 1, used), ai_followups_sent: Math.max(cap, 1, used), updated_at: at,
        } }));
      }
    } else if (lead.ai_followup_due && used >= cap) {
      stats.over_cap_cleared += 1;
      console.log(`[cap] lead ${lead.id} (tenant ${lead.tenant_id}) has ${used} follow-up(s): queued one cleared`);
      if (APPLY) await sys(() => Leads.updateOne({ id: lead.id }, { $set: { ai_followup_due: null, ai_followups_sent: used } }));
    }
  }
  console.log(`${APPLY ? 'APPLIED' : 'DRY RUN (add --apply to write)'}:`, JSON.stringify(stats));
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
