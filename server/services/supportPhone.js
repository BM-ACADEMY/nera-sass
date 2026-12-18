/**
 * The signed-in person's own WhatsApp number (users.phone), where their support
 * ticket updates go (supportNotify.js). Not used to sign in or for codes.
 */
const { Users, Tenants } = require('../models');
const { runAsSystem } = require('./tenantContext');
const { SupportError } = require('./supportTickets');
const { toE164 } = require('./supportNotify');
const audit = require('./audit');

const own = ({ tenantId, userId }) => ({ id: Number(userId), tenant_id: Number(tenantId) });

async function get(who) {
  const [user, tenant] = await runAsSystem(() => Promise.all([
    Users.findOne(own(who), { _id: 0, phone: 1 }).lean(),
    Tenants.findOne({ id: Number(who.tenantId) }, { _id: 0, support_whatsapp: 1 }).lean(),
  ]), 'support-phone');
  return { phone: toE164(user?.phone), enabled: tenant?.support_whatsapp !== false };
}

/** An empty text removes the number. */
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
