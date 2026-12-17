/**
 * Support chatbot conversations. The bot answers (supportBot.js) until it is
 * not sure, the customer presses 👎 or asks for the team: then the chat becomes a
 * support ticket (channel chatbot, first message = the transcript), the bot
 * stops, and both sides go on in the ticket. Runs in the customer's tenant
 * context; a chat is seen only by the person who started it.
 *
 *   CHATBOT_SUPPORT_ENABLED   'true' turns it on (default off)
 */
const { ChatSessions, Tickets, TicketMessages } = require('../models');
const { notifyStaff } = require('./realtime');
const tickets = require('./supportTickets');
const bot = require('./supportBot');

const { SupportError } = tickets;
const HOUR = 3600 * 1000;
const MESSAGES_PER_HOUR = 30;
const TICKETS_PER_HOUR = 10;
const ANSWER_TIMEOUT = 90 * 1000;
const MAX_MESSAGE = 2000;
const UNSURE = "I'm not sure, let me connect you to our team.";
const OFF_TOPIC = 'I can only help with questions about Getnera, like your plan, WhatsApp number, templates, team or AI Brain. What would you like to know?';
const NO_ID = { _id: 0 };

const enabled = () => String(process.env.CHATBOT_SUPPORT_ENABLED || '').trim().toLowerCase() === 'true';
const notFound = () => new SupportError(404, 'This chat was not found.', 'CHAT_NOT_FOUND');

const message = (messages, fields) => ({ id: (messages.at(-1)?.id || 0) + 1, at: new Date(), rating: null, ...fields });

// The chat as the customer sees it: after the handoff, the ticket's messages follow.
async function present(session) {
  const ticket = session.ticket_id ? await Tickets.findOne({ id: session.ticket_id }, NO_ID).lean() : null;
  const replies = ticket
    ? await TicketMessages.find({ ticket_id: ticket.id, internal: { $ne: true } }, NO_ID).sort({ created_at: 1, id: 1 }).skip(1).lean() // the first is the transcript
    : [];
  return {
    id: session.id,
    status: ticket?.status === 'closed' ? 'closed' : session.status,
    ticket: ticket ? { id: ticket.id, ticket_no: ticket.ticket_no, status: ticket.status } : null,
    messages: session.messages.map(({ id, from, body, kind, rating, at }) => ({ id, from, body, kind, rating, at })),
    replies: await tickets.presentMessages(replies),
  };
}

async function load(userId, sessionId) {
  const session = await ChatSessions.findOne({ id: Number(sessionId) || 0, user_id: userId }, NO_ID).lean();
  if (!session) throw notFound();
  return session;
}

/** The person's running chat, or null. */
async function current({ userId }) {
  const session = await ChatSessions.findOne({ user_id: userId }, NO_ID).sort({ id: -1 }).lean();
  return session && session.status !== 'closed' ? present(session) : null;
}

async function askedLastHour(userId) {
  const since = new Date(Date.now() - HOUR);
  const rows = await ChatSessions.find({ user_id: userId, updated_at: { $gte: since } }, { _id: 0, messages: 1 }).lean();
  return rows.flatMap((s) => s.messages).filter((m) => m.from === 'user' && m.at >= since).length;
}

function transcript(session) {
  const lines = session.messages.map((m) => {
    const mark = { up: ' [👍]', down: ' [👎]' }[m.rating] || '';
    return `${m.from === 'user' ? 'Customer' : 'Assistant'}: ${m.body}${mark}`;
  });
  return `Chat with the support assistant\n\n${lines.join('\n\n')}`;
}

/** Makes the ticket. Only one caller can win, so a chat never gets two tickets. */
async function handOff({ session, userId, reason }) {
  if (session.status !== 'bot') return session;
  const now = new Date();
  const recent = await ChatSessions.countDocuments({ user_id: userId, handed_off_at: { $gte: new Date(now.getTime() - HOUR) } });
  if (recent >= TICKETS_PER_HOUR) {
    throw new SupportError(429, 'You already passed many chats to our team in the last hour. Please reply on one of your open tickets.', 'CHAT_TICKET_LIMIT');
  }
  const taken = await ChatSessions.findOneAndUpdate(
    { id: session.id, user_id: userId, status: 'bot' },
    { $set: { status: 'handed_off', handoff_reason: reason, handed_off_at: now, answering_until: null, updated_at: now } },
    { new: true, projection: NO_ID },
  ).lean();
  if (!taken) return load(userId, session.id);
  try {
    const question = taken.messages.find((m) => m.from === 'user').body;
    const ticket = await tickets.createFromChat({ userId, question, transcript: transcript(taken) });
    await ChatSessions.updateOne({ id: taken.id }, { $set: { ticket_id: ticket.id } });
    return { ...taken, ticket_id: ticket.id };
  } catch (error) {
    await ChatSessions.updateOne({ id: taken.id, ticket_id: null }, { $set: { status: 'bot', handoff_reason: null, handed_off_at: null } });
    throw error;
  }
}

/**
 * A message typed in the chat. `team: true`: the person wants our team, not the
 * bot. In a handed-off chat it is a reply on the ticket.
 */
async function say({ tenantId, userId, role, sessionId, input }) {
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (!body) throw new SupportError(400, 'Write a message first.');
  if (body.length > MAX_MESSAGE) throw new SupportError(400, `A message can be at most ${MAX_MESSAGE} characters.`);
  const team = input.team === true;

  let session = sessionId ? await load(userId, sessionId) : null;
  if (session?.status === 'closed') throw new SupportError(409, 'This chat is closed. Please start a new chat.', 'CHAT_CLOSED');
  if (session?.status === 'handed_off') {
    if (!session.ticket_id) throw new SupportError(409, 'Your ticket is being created. Please try again in a moment.', 'CHAT_BUSY');
    await tickets.replyAsCustomer({ ticketId: session.ticket_id, tenantId, userId, input: { body }, files: [] });
    return present(session);
  }

  if (!team && await askedLastHour(userId) >= MESSAGES_PER_HOUR) {
    throw new SupportError(429, 'You have asked many questions in the last hour. Please try again a little later, or press "Talk to team".', 'CHAT_LIMIT');
  }
  if (!session) session = (await ChatSessions.create({ user_id: userId, status: 'bot' })).toObject();

  const now = new Date();
  // Taken with one conditional update, so two messages are never answered at once.
  const asked = await ChatSessions.findOneAndUpdate(
    { id: session.id, user_id: userId, status: 'bot', 'messages.id': { $ne: (session.messages.at(-1)?.id || 0) + 1 }, $or: [{ answering_until: null }, { answering_until: { $lt: now } }] },
    { $push: { messages: message(session.messages, { from: 'user', body }) }, $set: { updated_at: now, answering_until: new Date(now.getTime() + ANSWER_TIMEOUT) } },
    { new: true, projection: NO_ID },
  ).lean();
  if (!asked) throw new SupportError(409, 'I am still answering your last message. One moment please.', 'CHAT_BUSY');
  notifyStaff('support:changed', {}); // the chat numbers on the Tickets page

  try {
    if (team) return await present(await handOff({ session: asked, userId, reason: 'talk_to_team' }));
    const result = await bot.answer({ messages: asked.messages, role });
    const unsure = result.kind === 'unsure';
    const answered = await ChatSessions.findOneAndUpdate(
      { id: asked.id, status: 'bot' }, // not if the person went to the team meanwhile
      {
        $push: {
          messages: message(asked.messages, {
            from: 'bot', kind: unsure ? 'handoff' : result.kind, sources: result.sources, body: unsure ? UNSURE : result.reply || OFF_TOPIC,
          }),
        },
        $set: { updated_at: new Date(), answering_until: null },
      },
      { new: true, projection: NO_ID },
    ).lean();
    if (!answered) return await present(await load(userId, asked.id));
    return await present(unsure ? await handOff({ session: answered, userId, reason: 'bot_unsure' }) : answered);
  } catch (error) {
    await ChatSessions.updateOne({ id: asked.id }, { $set: { answering_until: null } });
    throw error;
  }
}

/** 👍 or 👎 on one answer. 👎 passes the chat to the team. */
async function rate({ userId, sessionId, input }) {
  const { message_id: messageId, rating } = input || {};
  if (!['up', 'down'].includes(rating)) throw new SupportError(400, 'rating must be up or down.');
  const session = await load(userId, sessionId);
  const rated = await ChatSessions.findOneAndUpdate(
    { id: session.id, user_id: userId, messages: { $elemMatch: { id: Number(messageId), from: 'bot', kind: 'answer' } } },
    { $set: { 'messages.$.rating': rating, updated_at: new Date() } },
    { new: true, projection: NO_ID },
  ).lean();
  if (!rated) throw new SupportError(404, 'This answer was not found.');
  notifyStaff('support:changed', {});
  return present(rating === 'down' ? await handOff({ session: rated, userId, reason: 'thumbs_down' }) : rated);
}

async function talkToTeam({ userId, sessionId }) {
  return present(await handOff({ session: await load(userId, sessionId), userId, reason: 'talk_to_team' }));
}

/** "New chat": ends a bot chat. A handed-off one lives on in its ticket. */
async function close({ userId, sessionId }) {
  const session = await load(userId, sessionId);
  await ChatSessions.updateOne({ id: session.id, status: 'bot' }, { $set: { status: 'closed', closed_at: new Date(), updated_at: new Date() } });
  return null;
}

module.exports = { enabled, current, say, rate, talkToTeam, close, MESSAGES_PER_HOUR, UNSURE };
