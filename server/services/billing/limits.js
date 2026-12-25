/**
 * Seat and WhatsApp-number limits of a workspace: what the plan includes plus
 * extras bought from the wallet for the current period. Without an active
 * plan a workspace keeps the original one-login rule (1 seat, 1 number).
 */
const { Clients, MetaWhatsappPhoneNumbers } = require('../../models');
const { runAsSystem, runAsTenant } = require('../tenantContext');
const subscriptions = require('./subscriptions');

const DEFAULT_SEATS = 1;
const DEFAULT_NUMBERS = 1;

async function limits(tenantId = null, now = new Date()) {
  const live = await subscriptions.active(tenantId, now);
  if (!live?.plan) return { seats: DEFAULT_SEATS, numbers: DEFAULT_NUMBERS, plan: null, subscription: null };
  return {
    seats: Number(live.plan.seats_included) + Number(live.subscription.extra_seats || 0),
    numbers: Number(live.plan.numbers_included) + Number(live.subscription.extra_numbers || 0),
    plan: live.plan,
    subscription: live.subscription,
  };
}

const seatLimit = async (tenantId = null, now) => (await limits(tenantId, now)).seats;
const numberLimit = async (tenantId = null, now) => (await limits(tenantId, now)).numbers;

/** WhatsApp numbers the current workspace has connected. `except`: phone number ids left out. */
async function numbersInUse({ except = [] } = {}) {
  const brand = await Clients.findOne({}, { _id: 0, id: 1, phone_number_id: 1 }).lean();
  const linked = await runAsSystem(() => MetaWhatsappPhoneNumbers.distinct('phone_number_id', { client_id: brand?.id ?? -1, platform_inbox: { $ne: true } }), 'billing');
  const own = new Set([...linked, brand?.phone_number_id].filter(Boolean).map(String));
  for (const id of except) own.delete(String(id));
  return own.size;
}

/**
 * Refuses one more WhatsApp number than the plan includes. Only for a number
 * that is being connected now: one that is already connected is never touched.
 * `replaces`: the number this one takes the place of.
 */
async function assertNumberAllowed({ tenantId, phoneNumberId, replaces = null }) {
  const [others, allowed] = await runAsTenant(Number(tenantId), () => Promise.all([
    numbersInUse({ except: [phoneNumberId, replaces].filter(Boolean) }), numberLimit(),
  ]));
  if (others + 1 <= allowed) return;
  throw Object.assign(new Error(`This plan includes ${allowed} WhatsApp ${allowed === 1 ? 'number' : 'numbers'}, and ${others} ${others === 1 ? 'is' : 'are'} already connected.`), { status: 409, code: 'NUMBER_LIMIT_REACHED' });
}

module.exports = { DEFAULT_SEATS, DEFAULT_NUMBERS, limits, seatLimit, numberLimit, numbersInUse, assertNumberAllowed };
