/**
 * Monthly usage counter of the Messaging API, per workspace.
 *
 * count() runs right after a send is claimed (messagingApiSend.claimSend) and
 * returns a function that gives the send back when Meta refused it, so the
 * counter moves only for messages that went out, never twice and never below
 * zero. Runs in the caller's tenant context (the API key's workspace).
 */
const { MessagingApiUsage } = require('../models');
const rules = require('./messagingApiRules');

const FIELDS = new Set(['otp', 'notification']);

class PlanLimitError extends Error {
  constructor(limit) {
    super(`This workspace has used all ${limit} messages of its Messaging API plan this month.`);
    this.code = 'PLAN_LIMIT';
    this.limit = limit;
  }
}

/**
 * Counts one send. With `limit` (the API plan's messages a month) the count
 * only moves while the month's total is under it, in one conditional update,
 * so parallel sends cannot pass the plan; otherwise it throws PlanLimitError.
 */
async function count(type, now = new Date(), { limit = null } = {}) {
  if (!FIELDS.has(type)) throw new Error(`Unknown usage type: ${type}`);
  const month = rules.indiaMonth(now);
  if (limit != null) {
    try {
      await MessagingApiUsage.updateOne({ month }, { $setOnInsert: { otp: 0, notification: 0, total: 0, created_at: now } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    const moved = await MessagingApiUsage.updateOne({ month, total: { $lt: limit } }, { $inc: { [type]: 1, total: 1 }, $set: { updated_at: now } });
    if ((moved.modifiedCount ?? moved.nModified ?? 0) !== 1) throw new PlanLimitError(limit);
    return () => MessagingApiUsage.updateOne(
      { month, [type]: { $gt: 0 }, total: { $gt: 0 } },
      { $inc: { [type]: -1, total: -1 }, $set: { updated_at: new Date() } },
    );
  }
  await MessagingApiUsage.updateOne(
    { month },
    { $inc: { [type]: 1, total: 1 }, $set: { updated_at: now }, $setOnInsert: { created_at: now } },
    { upsert: true },
  ).catch(async (error) => {
    // Two first sends of the month raced on the upsert: the row exists now.
    if (error.code !== 11000) throw error;
    await MessagingApiUsage.updateOne({ month }, { $inc: { [type]: 1, total: 1 }, $set: { updated_at: now } });
  });
  return () => MessagingApiUsage.updateOne(
    { month, [type]: { $gt: 0 }, total: { $gt: 0 } },
    { $inc: { [type]: -1, total: -1 }, $set: { updated_at: new Date() } },
  );
}

async function current(now = new Date()) {
  const month = rules.indiaMonth(now);
  const row = await MessagingApiUsage.findOne({ month }, { _id: 0 }).lean();
  return { month, row };
}

module.exports = { count, current, PlanLimitError };
