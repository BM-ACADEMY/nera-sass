#!/usr/bin/env node
/**
 * Migration 046 — label existing leads with their brand (one-time sweep).
 *
 * Written as a file only: the server never runs it.
 *
 *   MONGODB_URI=... node migrations/046_brand_labels.js            # dry run (report only, the default)
 *   MONGODB_URI=... node migrations/046_brand_labels.js --apply    # write
 *   ... --tenant 12                                                # one workspace only
 *
 * Why: from now on the AI puts the brand's label on a lead as soon as the
 * brand rule decides the brand (services/brandLabels.js). Leads that chatted
 * before that have no label. This applies the same fixed rules to them, once.
 *
 * Which brand a lead gets (no model call, same rules as the AI):
 *   1. the brand already fixed for the chat (leads.brand_client_id);
 *   2. a workspace with one brain and a keyword rule (brand_skip_keywords):
 *      the customer's own messages, or the ad the lead came from, name the
 *      brain's brand (keep words / ad words), the same test the AI uses.
 *   Anything else is left alone: nothing is guessed.
 *
 * Only adds a label; skips a lead that already has any brand label; safe to
 * run again (changes nothing the second time). Each label is written to the
 * workspace's activity log as automatic.
 */
const path = require('path');

const TAG = '[046]';

async function migrate({ apply = false, tenantId = null, log = console.log } = {}) {
  const { Tenants, Leads, Conversations, Messages, Clients, BrainProfiles } = require('../models');
  const { runAsSystem, runAsTenant } = require('../services/tenantContext');
  const brandRouter = require('../services/brandRouter');
  const prompts = require('../services/brainPrompt');
  const brandLabels = require('../services/brandLabels');

  const tenantIds = (await runAsSystem(() => Tenants.find(tenantId ? { id: Number(tenantId) } : {}, { _id: 0, id: 1 }).sort({ id: 1 }).lean(), 'migration-046'))
    .map((t) => t.id);
  const report = { apply, workspaces: 0, leads_checked: 0, would_label: 0, labelled: 0, left_alone: 0, by_brand: {} };

  for (const id of tenantIds) {
    await runAsTenant(id, async () => {
      const { brains, client, brands } = await brandRouter.loadBrands();
      if (!brains.length) return;
      report.workspaces += 1;
      const single = brands.length === 1 ? brands[0] : null;
      const byId = new Map(brands.map((b) => [b.client_id, b]));
      const clientNames = new Map((await Clients.find({}, { _id: 0, id: 1, name: 1 }).lean()).map((c) => [c.id, c.name]));

      const leads = await Leads.find({}, { _id: 0, id: 1, brand_client_id: 1, campaign_name: 1, ad_name: 1 }).lean();
      for (const lead of leads) {
        report.leads_checked += 1;
        let brandName = null;
        if (lead.brand_client_id != null) {
          brandName = byId.get(lead.brand_client_id)?.name || clientNames.get(lead.brand_client_id) || null;
        } else if (single?.brain?.profile?.brand_skip_keywords?.length) {
          const conversationIds = await Conversations.distinct('id', { lead_id: lead.id });
          const inbound = (await Messages.find({ conversation_id: { $in: conversationIds }, direction: 'inbound' }, { _id: 0, content: 1 }).lean()).map((m) => m.content || '');
          const decision = prompts.brandDecision(single.brain.profile, {
            message: '', earlierInbound: inbound, adText: [lead.campaign_name, lead.ad_name].filter(Boolean).join(' '),
          });
          if (decision === 'answer') brandName = single.name;
        }
        if (!brandName) { report.left_alone += 1; continue; }
        if (!apply) {
          report.would_label += 1;
          report.by_brand[brandName] = (report.by_brand[brandName] || 0) + 1;
          continue;
        }
        const result = await brandLabels.tagLead({ leadId: lead.id, brandName, why: 'one-time sweep' });
        if (result.added) {
          report.labelled += 1;
          report.by_brand[brandName] = (report.by_brand[brandName] || 0) + 1;
        }
      }
      log(`${TAG} workspace ${id}: ${client?.name || ''} ${apply ? 'done' : 'checked'}`);
    });
  }

  log(`${TAG} ${apply ? 'applied' : 'dry run'}: ${JSON.stringify(report)}`);
  return report;
}

module.exports = { migrate };

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
  const apply = process.argv.includes('--apply');
  const at = process.argv.indexOf('--tenant');
  const tenantId = at > -1 ? process.argv[at + 1] : null;
  (async () => {
    const { connectMongo, mongoose } = require('../db/mongo');
    await connectMongo();
    await migrate({ apply, tenantId });
    await mongoose.disconnect();
  })().then(() => process.exit(0)).catch((error) => {
    console.error(`${TAG} failed:`, error.message);
    process.exit(1);
  });
}
