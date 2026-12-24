/**
 * Support tickets in the admin panel (/api/admin/support/*), founder and ops
 * staff (platform.support). One table for every workspace's tickets.
 */
const support = require('../services/supportTickets');
const { acceptFiles, sendFile } = require('../services/supportFiles');

module.exports = function registerAdminSupportRoutes(router, { permit, fail }) {
  const can = permit('platform.support');
  const handle = (fn) => async (req, res) => {
    try {
      return await fn(req, res);
    } catch (error) {
      return fail(res, error);
    }
  };

  router.get('/support/tickets', can, handle(async (req, res) => res.json(await support.listTickets(req.query))));

  // Sidebar badge.
  router.get('/support/open-count', can, handle(async (req, res) => res.json({ open: await support.openCount() })));

  router.get('/support/stats', can, handle(async (req, res) => res.json(await support.stats(req.query.range))));

  router.get('/support/tickets/:id', can, handle(async (req, res) => res.json(await support.getTicket(req.params.id))));

  router.patch('/support/tickets/:id', can, handle(async (req, res) => res.json({ ticket: await support.updateTicket(req.params.id, req.body) })));

  router.post('/support/tickets/:id/messages', can, acceptFiles, handle(async (req, res) => res.status(201).json({
    message: await support.replyAsAdmin({ ticketId: req.params.id, userId: req.user.id, input: req.body, files: req.files }),
  })));

  router.get('/support/tickets/:id/files/:fileId', can, handle(async (req, res) => sendFile(res, await support.findAttachment({ ticketId: req.params.id, fileId: req.params.fileId, admin: true }))));
};
