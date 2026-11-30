/**
 * Brand labels: when the AI's brand rule decides which brand a chat is for
 * (services/brandRouter.js, or the fixed keyword rule of a one-brain shared
 * number), the lead gets that brand's label, so the inbox, campaigns and
 * reports can be split by brand.
 *
 * Rules:
 *   - only ever adds; never removes or replaces a label, so a label a person
 *     put on the lead always stands;
 *   - skipped when the lead already carries a label named after any brand of
 *     the workspace (a person has already chosen);
 *   - the label is found by name, ignoring case, spaces and punctuation
 *     ("BM TechX" = "Bmtechx"); created in the brand's name when it is missing;
 *   - each automatic label is written to the activity log.
 *
 * Tenant context required (called from the AI engine, inside the workspace).
 * Never throws: a failed label must not stop a reply.
 */
const { Labels, LeadLabelLinks, Clients, BrainProfiles } = require('../models');
const leadLabels = require('./leadLabels');
const activity = require('./activity');
const { currentTenantId } = require('./tenantContext');

const AUTO_COLOR = 'blue';

// "BM TechX", "Bmtechx" and "bm-techx" are the same brand name.
const key = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const cleanBrandName = (value) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, leadLabels.NAME_MAX);

/**
 * Puts the brand's label on the lead. Resolves to
 * { added, label?, created?, skipped? } and never rejects.
 */
async function tagLead({ leadId, brandName, why = 'brand rule' }) {
  try {
    const name = cleanBrandName(brandName);
    const wanted = key(name);
    if (!leadId || !wanted) return { added: false, skipped: 'no brand' };

    const [labels, clients, brains] = await Promise.all([
      Labels.find({}, { _id: 0, id: 1, name: 1, color: 1 }).lean(),
      Clients.find({}, { _id: 0, name: 1 }).lean(),
      BrainProfiles.find({}, { _id: 0, brand_name: 1, profile: 1 }).lean(),
    ]);
    const brandKeys = new Set([wanted, ...clients.map((c) => key(c.name)),
      ...brains.flatMap((b) => [key(b.brand_name), key(b.profile?.business_name)])].filter(Boolean));

    // A person (or an earlier run) already chose a brand for this lead.
    const brandLabelIds = labels.filter((l) => brandKeys.has(key(l.name))).map((l) => l.id);
    if (brandLabelIds.length && await LeadLabelLinks.exists({ lead_id: leadId, label_id: { $in: brandLabelIds } })) {
      return { added: false, skipped: 'already has a brand label' };
    }

    let label = labels.find((l) => key(l.name) === wanted) || null;
    let created = false;
    if (!label) {
      try {
        label = await leadLabels.create({ name, color: AUTO_COLOR });
        created = true;
      } catch (err) {
        if (err.code !== 'LABEL_EXISTS') throw err;
        label = await Labels.findOne({ name_key: name.toLowerCase() }, { _id: 0, id: 1, name: 1, color: 1 }).lean();
        if (!label) throw err;
      }
    }

    const result = await leadLabels.attach(leadId, label.id, null);
    if (result.added) {
      await activity.log(null, activity.EVENTS.LEAD_LABEL_ADDED, {
        tenantId: currentTenantId(),
        actor: { actor_type: 'system', actor_user_id: null, actor_name: 'Brand rule (automatic)' },
        targetType: 'lead', targetId: leadId,
        summary: `Added label "${label.name}" to lead #${leadId} automatically (${why})`,
        meta: { label_id: label.id, label_name: label.name, automatic: true, why, label_created: created },
      });
    }
    return { added: result.added, label, created };
  } catch (err) {
    console.error(`[brandLabels] could not label lead ${leadId}:`, err.message);
    return { added: false, skipped: 'error' };
  }
}

module.exports = { key, tagLead };
