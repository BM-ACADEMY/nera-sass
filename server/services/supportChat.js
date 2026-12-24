/**
 * Support chatbot conversations. The bot answers (supportBot.js) until it is
 * not sure, the customer presses 👎 or asks for the team. Then it asks a few short
 * questions (supportIntake.js) and shows a summary. Only when the customer presses
 * "Raise ticket" does the chat become a support ticket (channel chatbot, first
 * message = the details and the transcript); both sides go on in the ticket. Runs in the customer's tenant
 * context; a chat is seen only by the person who started it.
 *
 *   CHATBOT_SUPPORT_ENABLED   'true' turns it on (default off)
 */
const { ChatSessions, Tickets, TicketMessages } = require('../models');
const { notifyStaff } = require('./realtime');
const tickets = require('./supportTickets');
const bot = require('./supportBot');
const intake = require('./supportIntake');
const { saveFiles, removeFiles, MAX_FILES } = require('./supportFiles');

const { SupportError } = tickets;
const HOUR = 3600 * 1000;
const MESSAGES_PER_HOUR = 30;
const TICKETS_PER_HOUR = 10;
const ANSWER_TIMEOUT = 90 * 1000;
const MAX_MESSAGE = 2000;
const UNSURE = "I'm not sure about this one, so our team will help you. A few short questions first, so they can solve it faster.";
const SOLVED = 'Good to hear. Ask me any time if you need something else.';
const CANCELLED = 'Okay, I did not raise a ticket. What else can I help with?';
const OFF_TOPIC = 'I can only help with questions about Getnera, like your plan, WhatsApp number, templates, team or AI Brain. What would you like to know?';
const NO_ID = { _id: 0 };

const enabled = () => String(process.env.CHATBOT_SUPPORT_ENABLED || '').trim().toLowerCase() === 'true';
const notFound = () => new SupportError(404, 'This chat was not found.', 'CHAT_NOT_FOUND');

const message = (messages, fields) => ({ id: (messages.at(-1)?.id || 0) + 1, at: new Date(), rating: null, ...fields });
// The bot's lines during the questions, numbered on from `messages`.
const botLines = (messages, bodies) => bodies.map((body, i) => ({ ...message(messages, { from: 'bot', kind: 'intake', body }), id: (messages.at(-1)?.id || 0) + 1 + i }));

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
    intake: session.status === 'bot' ? intake.present(session.intake) : null,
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
  return rows.flatMap((s) => s.messages).filter((m) => m.from === 'user' && m.kind !== 'intake' && m.at >= since).length;
}

function transcript(session) {
  const lines = session.messages.map((m) => {
    const mark = { up: ' [👍]', down: ' [👎]' }[m.rating] || '';
    return `${m.from === 'user' ? 'Customer' : 'Assistant'}: ${m.body}${mark}`;
  });
  return `Chat with the support assistant\n\n${lines.join('\n\n')}`;
}

/** Makes the ticket. Only one caller can win, so a chat never gets two tickets. */
async function raise({ session, userId, draft }) {
  const now = new Date();
  const recent = await ChatSessions.countDocuments({ user_id: userId, handed_off_at: { $gte: new Date(now.getTime() - HOUR) } });
  if (recent >= TICKETS_PER_HOUR) {
    throw new SupportError(429, 'You already passed many chats to our team in the last hour. Please reply on one of your open tickets.', 'CHAT_TICKET_LIMIT');
  }
  const taken = await ChatSessions.findOneAndUpdate(
    { id: session.id, user_id: userId, status: 'bot', 'intake.v': session.intake.v },
    { $set: { status: 'handed_off', handoff_reason: session.intake.reason, handed_off_at: now, answering_until: null, updated_at: now } },
    { new: true, projection: NO_ID },
  ).lean();
  if (!taken) return load(userId, session.id);
  try {
    const ticket = await tickets.createFromChat({ userId, ...draft, transcript: transcript(taken), attachments: taken.intake.files });
    await ChatSessions.updateOne({ id: taken.id }, { $set: { ticket_id: ticket.id, intake: null } });
    return { ...taken, ticket_id: ticket.id, intake: null };
  } catch (error) {
    await ChatSessions.updateOne({ id: taken.id, ticket_id: null }, { $set: { status: 'bot', handoff_reason: null, handed_off_at: null } });
    throw error;
  }
}

// What the person last asked the bot, for the first question.
const lastQuestion = (session) => session.messages.findLast((m) => m.from === 'user' && m.kind !== 'intake')?.body || null;

/**
 * Starts the questions. `before`: bot messages to show first. `solved`: the
 * knowledge base already answered, so ask whether that was it.
 */
async function startIntake({ session, userId, identity, reason, before = [], solved = false }) {
  if (session.status !== 'bot' || session.intake) return session;
  const state = { ...intake.begin({ reason, issue: lastQuestion(session) }), user_id: userId };
  let lines = ['Did this fix it?'];
  if (solved) state.stage = 'fix';
  else lines = await intake.advance(state, identity);
  const talk = [...session.messages, ...before];
  const started = await ChatSessions.findOneAndUpdate(
    { id: session.id, user_id: userId, status: 'bot', intake: null },
    { $push: { messages: { $each: [...before, ...botLines(talk, lines)] } }, $set: { intake: state, updated_at: new Date(), answering_until: null } },
    { new: true, projection: NO_ID },
  ).lean();
  return started || load(userId, session.id);
}

/**
 * One step of the questions. input.action:
 *   answer (body, files) | skip | fixed (value yes/no) | remove_file (file_id) |
 *   raise (type, subject, details as edited) | cancel
 */
async function intakeStep({ tenantId, userId, identity, sessionId, input, files = [] }) {
  const session = await load(userId, sessionId);
  if (session.status !== 'bot' || !session.intake) throw new SupportError(409, 'This question was already answered. Please reopen the chat.', 'CHAT_BUSY');
  const state = structuredClone(session.intake);
  const action = input?.action;
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (body.length > MAX_MESSAGE) throw new SupportError(400, `A message can be at most ${MAX_MESSAGE} characters.`);
  if (files.length && (action !== 'answer' || state.stage !== 'ask')) throw new SupportError(400, 'Add files when I ask for a screenshot.');
  if (state.files.length + files.length > MAX_FILES) throw new SupportError(400, `You can attach at most ${MAX_FILES} files.`);

  if (action === 'raise') {
    if (state.stage !== 'review') throw new SupportError(409, 'Please answer the questions first.', 'INTAKE_OPEN');
    return present(await raise({ session, userId, draft: tickets.checkDraft({ ...state.draft, ...input }) }));
  }

  const said = []; // the person's side of this step
  let lines = [];
  let next = state;
  let drop = [];
  if (action === 'cancel') {
    [next, lines, drop] = [null, [CANCELLED], state.files];
  } else if (action === 'remove_file' && state.files.some((file) => file.id === input.file_id)) {
    drop = state.files.filter((file) => file.id === input.file_id);
    state.files = state.files.filter((file) => file.id !== input.file_id);
  } else if (action === 'fixed' && state.stage === 'fix' && ['yes', 'no'].includes(input.value)) {
    said.push(intake.FIX_PICKS[input.value === 'yes' ? 0 : 1]);
    if (input.value === 'yes') [next, lines] = [null, [SOLVED]];
    else lines = await intake.advance(state, identity);
  } else if (action === 'skip' && state.stage === 'ask') {
    said.push('Skip');
    lines = await intake.advance(state, identity);
  } else if (action === 'answer' && (body || files.length)) {
    const saved = await saveFiles(files, tenantId);
    state.files.push(...saved);
    said.push([body, ...saved.map((file) => `[File: ${file.name}]`)].filter(Boolean).join('\n'));
    if (state.stage === 'review') state.draft.details += `\n${body}`;
    else {
      intake.answer(state, body);
      lines = await intake.advance(state, identity);
    }
  } else {
    throw new SupportError(400, 'Type an answer or press Skip.');
  }

  const now = new Date();
  const mine = said.map((text) => message(session.messages, { from: 'user', kind: 'intake', body: text }));
  if (next) next.v += 1;
  const saved = await ChatSessions.findOneAndUpdate(
    { id: session.id, user_id: userId, status: 'bot', 'intake.v': session.intake.v }, // two clicks count once
    { $push: { messages: { $each: [...mine, ...botLines([...session.messages, ...mine], lines)] } }, $set: { intake: next, updated_at: now } },
    { new: true, projection: NO_ID },
  ).lean();
  if (!saved) {
    const stored = new Set(session.intake.files.map((file) => file.id));
    await removeFiles(state.files.filter((file) => !stored.has(file.id)));
    throw new SupportError(409, 'One moment please, I am still working on your last answer.', 'CHAT_BUSY');
  }
  await removeFiles(drop);
  return present(saved);
}

/**
 * A message typed in the chat. `team: true`: the person wants our team, not the
 * bot: it answers only when the knowledge base has it, then asks the questions.
 * In a handed-off chat it is a reply on the ticket.
 */
async function say({ tenantId, userId, role, identity, sessionId, input }) {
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

  if (session?.intake) return intakeStep({ tenantId, userId, identity, sessionId, input: { action: 'answer', body } });

  const overLimit = await askedLastHour(userId) >= MESSAGES_PER_HOUR;
  if (!team && overLimit) {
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
    const reason = team ? 'talk_to_team' : 'bot_unsure';
    const result = team && overLimit ? { kind: 'unsure' } : await bot.answer({ messages: asked.messages, role });
    // Asked for the team: only an answer from our knowledge base may come first, never small talk.
    const solved = team && result.kind === 'answer' && result.sources.length > 0;
    if (solved) {
      const before = [message(asked.messages, { from: 'bot', kind: 'answer', sources: result.sources, body: result.reply })];
      return await present(await startIntake({ session: asked, userId, identity, reason, before, solved }));
    }
    if (team || result.kind === 'unsure') {
      const before = team ? [] : [message(asked.messages, { from: 'bot', kind: 'handoff', sources: [], body: UNSURE })];
      return await present(await startIntake({ session: asked, userId, identity, reason, before }));
    }
    const answered = await ChatSessions.findOneAndUpdate(
      { id: asked.id, status: 'bot', intake: null }, // not if the person went to the team meanwhile
      {
        $push: {
          messages: message(asked.messages, {
            from: 'bot', kind: result.kind, sources: result.sources, body: result.reply || OFF_TOPIC,
          }),
        },
        $set: { updated_at: new Date(), answering_until: null },
      },
      { new: true, projection: NO_ID },
    ).lean();
    return await present(answered || await load(userId, asked.id));
  } catch (error) {
    await ChatSessions.updateOne({ id: asked.id }, { $set: { answering_until: null } });
    throw error;
  }
}

/** 👍 or 👎 on one answer. 👎 starts the questions for our team. */
async function rate({ userId, identity, sessionId, input }) {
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
  return present(rating === 'down' ? await startIntake({ session: rated, userId, identity, reason: 'thumbs_down' }) : rated);
}

async function talkToTeam({ userId, identity, sessionId }) {
  return present(await startIntake({ session: await load(userId, sessionId), userId, identity, reason: 'talk_to_team' }));
}

/** "New chat": ends a bot chat. A handed-off one lives on in its ticket. */
async function close({ userId, sessionId }) {
  const session = await load(userId, sessionId);
  const closed = await ChatSessions.findOneAndUpdate({ id: session.id, status: 'bot' }, { $set: { status: 'closed', closed_at: new Date(), updated_at: new Date(), intake: null } }, { projection: NO_ID }).lean();
  await removeFiles(closed?.intake?.files);
  return null;
}

module.exports = { enabled, current, say, rate, talkToTeam, intakeStep, close, MESSAGES_PER_HOUR, UNSURE };
