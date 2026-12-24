/** Admin panel "Announcements" (/api/admin/announcements). Rules: services/announcements.js. */
const audit = require('../services/audit');
const announcements = require('../services/announcements');
const images = require('../services/platformImages');

module.exports = function registerAdminAnnouncementRoutes(router, { permit, fail }) {
  const can = permit('platform.announcements.manage');
  const handle = (fn) => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await fn(req, res);
    } catch (error) {
      fail(res, error);
    }
  };
  const log = (event, req, row, summary, meta) => audit.record(event, { req, targetType: 'announcement', targetId: row.id, summary: `Announcement "${row.title}" ${summary}`, meta });

  router.get('/announcements', can, handle(async (req, res) => {
    res.json({ announcements: await announcements.list() });
  }));

  router.post('/announcements', can, handle(async (req, res) => {
    const announcement = await announcements.create(req.body, req.user.id);
    await log(audit.EVENTS.ANNOUNCEMENT_SAVED, req, announcement, 'created');
    res.status(201).json({ announcement });
  }));

  router.patch('/announcements/:id', can, handle(async (req, res) => {
    const { before, after, announcement } = await announcements.update(req.params.id, req.body);
    await log(audit.EVENTS.ANNOUNCEMENT_SAVED, req, announcement, 'changed', { before, after });
    res.json({ announcement });
  }));

  // The file is only read after the permission is checked.
  router.put('/announcements/:id/image', can, images.receive('image'), handle(async (req, res) => {
    if (Object.keys(req.body || {}).length) throw new images.ImageError('Send only the image.');
    if (!req.file) throw new images.ImageError('Choose an image.');
    const announcement = await announcements.setImage(req.params.id, req.file.buffer);
    await log(audit.EVENTS.ANNOUNCEMENT_SAVED, req, announcement, 'got a new image');
    res.json({ announcement });
  }));

  const action = (path, run, event, summary) => router.post(`/announcements/:id/${path}`, can, handle(async (req, res) => {
    if (Object.keys(req.body || {}).length) return res.status(400).json({ error: 'This action takes no fields' });
    const announcement = await run(req.params.id);
    await log(event, req, announcement, summary, { version: announcement.version });
    return res.json({ announcement });
  }));
  action('publish', (id) => announcements.publish(id), audit.EVENTS.ANNOUNCEMENT_PUBLISHED, 'published');
  action('stop', (id) => announcements.stop(id), audit.EVENTS.ANNOUNCEMENT_STOPPED, 'stopped');
  action('show-again', (id) => announcements.showAgain(id), audit.EVENTS.ANNOUNCEMENT_SHOWN_AGAIN, 'shown again to everyone');
};
