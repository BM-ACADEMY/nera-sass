/**
 * The signed-in person's own WhatsApp number (users.phone), where their support
 * ticket updates go (supportNotify.js). Without one they go to the workspace's
 * connected WhatsApp number. Not used to sign in or for codes.
 */
const { Users, Tenants } = require('../models');
const { runAsSystem } = require('./tenantContext');
const { SupportError } = require('./supportTickets');
const { toE164, peopleFor, phoneFor } = require('./supportNotify');
const audit = require('./audit');

const own = ({ tenantId, userId }) => ({ id: Number(userId), tenant_id: Number(tenantId) });

/** { phone: where updates go now, own: the person's own number, enabled }. */
async function get(who) {
  return runAsSystem(async () => {
    const tenantId = Number(who.tenantId);
    const tenant = await Tenants.findOne({ id: tenantId }, { _id: 0, owner_user_id: 1, support_whatsapp: 1 }).lean();
    const people = await peopleFor({ tenant_id: tenantId, created_by: Number(who.userId) }, tenant);
    const me = people.find((p) => p.id === Number(who.userId));
    return { phone: (await phoneFor(people, tenantId))?.to || null, own: toE164(me?.phone), enabled: tenant?.support_whatsapp !== false };
  }, 'support-phone');
}

/** An empty text removes the own number. */
async function set({ tenantId, userId, phone, req = null }) {
  if (typeof phone !== 'string') throw new SupportError(400, 'Enter a WhatsApp number.');
  const text = phone.trim();
  const value = text && /^[\d\s()+-]+$/.test(text) ? toE164(text) : null;
  if (text && !value) throw new SupportError(400, 'Enter a valid WhatsApp number, for example 98765 43210. Add the country code if it is not an Indian number.');
  await runAsSystem(() => Users.updateOne(own({ tenantId, userId }), { $set: { phone: value, updated_at: new Date() } }), 'support-phone');
  await audit.record(audit.EVENTS.TEAM_MEMBER_UPDATED, { tenantId, req, targetType: 'user', targetId: Number(userId), meta: { fields: ['phone'] } });
  return get({ tenantId, userId });
}

module.exports = { get, set };
