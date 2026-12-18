/**
 * Customer support tickets (/api/support). Every member of a workspace may
 * raise and follow its tickets; the tenant comes from the signed-in user.
 */
const express = require('express');
const { auth } = require('../middleware/authMiddleware');
const { rateLimit } = require('../utils/rateLimit');
const support = require('../services/supportTickets');
const phone = require('../services/supportPhone');
const chat = require('../services/supportChat');
const { acceptFiles, sendFile } = require('../services/supportFiles');

const router = express.Router();
router.use(auth);

const perUser = (max, message) => rateLimit({ windowMs: 60 * 60 * 1000, max, key: (req) => req.user.id, message });
const createLimit = perUser(10, 'You have opened many tickets in the last hour. Please wait a while, or reply on an open ticket.');
const intakeLimit = perUser(120, 'You have sent many answers in the last hour. Please wait a while and try again.');
const phoneLimit = perUser(20, 'You have changed your number many times in the last hour. Please wait a while and try again.');
const replyLimit = perUser(60, 'You have sent many messages in the last hour. Please wait a while and try again.');

const handle = (fn) => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (error) {
    if (error.status && error.status < 500) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('[support]', error.message);
    return res.status(500).json({ error: 'Server error' });
  }
};

router.post('/tickets', createLimit, acceptFiles, handle(async (req, res) => res.status(201).json({
  ticket: await support.createTicket({ tenantId: req.identity.tenantId, userId: req.user.id, input: req.body, files: req.files }),
})));

router.get('/tickets', handle(async (req, res) => res.json(await support.listOwnTickets(req.query))));

router.get('/tickets/:id', handle(async (req, res) => res.json(await support.getOwnTicket(req.params.id))));

router.post('/tickets/:id/messages', replyLimit, acceptFiles, handle(async (req, res) => res.status(201).json(
  await support.replyAsCustomer({ ticketId: req.params.id, tenantId: req.identity.tenantId, userId: req.user.id, input: req.body, files: req.files }),
)));

router.get('/tickets/:id/files/:fileId', handle(async (req, res) => sendFile(res, await support.findAttachment({ ticketId: req.params.id, fileId: req.params.fileId }))));

// The signed-in person's own WhatsApp number for ticket updates.
router.get('/phone', handle(async (req, res) => res.json(await phone.get({ tenantId: req.identity.tenantId, userId: req.user.id }))));
router.post('/phone', phoneLimit, handle(async (req, res) => res.json(await phone.set({ tenantId: req.identity.tenantId, userId: req.user.id, phone: req.body?.phone, req }))));

// ── Chatbot (services/supportChat.js) ─────────────────────
router.use('/chat', (req, res, next) => (chat.enabled() ? next() : res.status(404).json({ error: 'The support chat is not available.', code: 'CHAT_OFF' })));
const withChat = (fn) => handle(async (req, res) => res.json({
  session: await fn({ tenantId: req.identity.tenantId, userId: req.user.id, role: req.identity.role, identity: req.identity, sessionId: req.params.id, input: req.body, files: req.files }),
}));

router.get('/chat', withChat(chat.current));
router.post('/chat/messages', replyLimit, withChat(chat.say));
router.post('/chat/:id/messages', replyLimit, withChat(chat.say));
router.post('/chat/:id/rating', withChat(chat.rate));
router.post('/chat/:id/handoff', withChat(chat.talkToTeam));
// The questions before a ticket; a form, because an answer may carry a screenshot.
router.post('/chat/:id/intake', intakeLimit, acceptFiles, withChat(chat.intakeStep));
router.post('/chat/:id/close', withChat(chat.close));

module.exports = router;
