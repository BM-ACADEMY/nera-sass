/**
 * #283: which leads are marked do-not-contact, and undo one that is wrong.
 *   node server/scripts/review-do-not-contact.js --since 2026-11-30T15:00:00+05:30 [--tenant 12]
 *       read only: each lead, why it was marked, its last message and what that answered
 *   node server/scripts/review-do-not-contact.js --undo <lead id> --tenant 12 [--apply]
 *       dry run unless --apply. Puts the contact back as it was before: marketing
 *       consent returns only if they had opted in. No follow-up is scheduled.
 */
const { connectMongo } = require('../db/mongo');
const { Leads, Conversations, Messages, WhatsappConsents } = require('../models');
const { runAsSystem, runAsTenant } = require('../services/tenantContext');
const { phoneKeyOf } = require('../services/consent');
const { phoneTailRegex } = require('../db/mongo');

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : null; };

async function list({ since, tenantId = null }) {
  const leads = await runAsSystem(() => Leads.find({
    ...(tenantId ? { tenant_id: Number(tenantId) } : {}),
    $or: [{ opted_out: true }, { whatsapp_opt_out: true }],
    $and: [{ $or: [{ opted_out_at: { $gte: since } }, { whatsapp_opt_out_at: { $gte: since } }] }],
  }, { _id: 0, id: 1, tenant_id: 1, name: 1, opted_out_at: 1, whatsapp_opt_out_at: 1, opt_out_reason: 1 }).sort({ tenant_id: 1, id: 1 }).lean(), 'review-do-not-contact');
  const rows = [];
  for (const lead of leads) {
    rows.push(await runAsTenant(lead.tenant_id, async () => {
      const at = lead.opted_out_at || lead.whatsapp_opt_out_at;
      const conversationIds = await Conversations.distinct('id', { lead_id: lead.id });
      const said = await Messages.findOne({ conversation_id: { $in: conversationIds }, direction: 'inbound', sent_at: { $lte: new Date(at.getTime() + 1000) } }, { _id: 0, id: 1, content: 1 }).sort({ id: -1 }).lean();
      const asked = said && await Messages.findOne({ conversation_id: { $in: conversationIds }, direction: 'outbound', id: { $lt: said.id } }, { _id: 0, content: 1 }).sort({ id: -1 }).lean();
      return { workspace: lead.tenant_id, lead: lead.id, name: lead.name, at: at.toISOString(), reason: lead.opt_out_reason || null, said: said?.content || null, answering: asked?.content?.slice(0, 160) || null };
    }));
  }
  return rows;
}

async function undo({ leadId, tenantId, apply = false, at = new Date() }) {
  return runAsTenant(Number(tenantId), async () => {
    const lead = await Leads.findOne({ id: Number(leadId) }, { _id: 0, id: 1, phone: 1, opted_out: 1, whatsapp_opt_out: 1, last_followup: 1 }).lean();
    if (!lead) throw new Error('Lead not found in this workspace');
    const key = phoneKeyOf(lead.phone);
    if (key.length < 10) throw new Error('The lead has no usable phone number');
    const row = await WhatsappConsents.findOne({ phone_key: key }, { _id: 0, status: 1, opt_in_at: 1 }).lean();
    if (!lead.opted_out && !lead.whatsapp_opt_out && row?.status !== 'opted_out') return { changed: false, reason: 'not marked do-not-contact' };
    const status = row?.opt_in_at ? 'opted_in' : 'none';
    if (apply) {
      if (row) {
        await WhatsappConsents.updateOne({ phone_key: key }, {
          $set: { status, updated_at: at },
          $push: { events: { type: 'opt_out_undone', source: 'staff_correction', text: 'Marked do-not-contact by mistake', at, by: null } },
        });
      }
      await Leads.updateMany({ phone: phoneTailRegex(key) }, {
        $set: { opted_out: false, whatsapp_opt_out: false, updated_at: at },
        $unset: { opted_out_at: '', whatsapp_opt_out_at: '', opt_out_reason: '' },
      });
      // cancelFollowups used up the allowance; give it back only if none was ever sent.
      if (!lead.last_followup) await Leads.updateOne({ id: lead.id }, { $set: { ai_followup_step: 0, ai_followups_sent: 0 } });
    }
    return { changed: apply, would_change: !apply, consent_after: status };
  });
}

module.exports = { list, undo };

if (require.main === module) {
  (async () => {
    const leadId = arg('undo');
    const tenantId = arg('tenant');
    const since = new Date(arg('since') || NaN);
    if (leadId ? !tenantId : Number.isNaN(since.getTime())) throw new Error('Use --since <date> [--tenant id], or --undo <lead id> --tenant <id> [--apply]');
    await connectMongo();
    const out = leadId ? await undo({ leadId, tenantId, apply: process.argv.includes('--apply') }) : await list({ since, tenantId });
    console.log(JSON.stringify(out, null, 2));
    process.exit(0);
  })().catch((err) => { console.error(err.message); process.exit(1); });
}
