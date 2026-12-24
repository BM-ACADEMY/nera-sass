/**
 * Admin panel Campaigns (/api/admin/campaigns/*): bulk template messages from
 * the platform's own WhatsApp number. Founder and ops staff
 * (platform.campaigns). Rules and sending: services/platformCampaigns.js.
 */
const multer = require('multer');
const campaigns = require('../services/platformCampaigns');
const { listTemplates } = require('../services/platformInbox');
const { ListError } = require('../services/campaignUpload');
const audit = require('../services/audit');

const listUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const acceptList = (req, res, next) => listUpload.single('file')(req, res, (err) => {
  if (!err) return next();
  return res.status(400).json({
    error: err.code === 'LIMIT_FILE_SIZE' ? 'This file is larger than 5 MB. Split it into smaller lists.' : 'We could not read this file. Upload a .csv or .xlsx file up to 5 MB.',
    code: 'LIST_INVALID',
  });
});
const parseJson = (value) => {
  try { return JSON.parse(value || '{}') || {}; } catch { return {}; }
};

module.exports = function registerAdminCampaignRoutes(router, { permit, fail }) {
  const can = permit('platform.campaigns');
  const staffOf = (req) => ({ id: req.user.id, name: req.user.name || req.user.email });
  const handle = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (error) {
      if (error instanceof ListError) res.status(400).json({ error: error.message, code: error.code });
      else fail(res, error);
    }
  };
  const log = (event, req, campaign, summary, meta) => audit.record(event, { req, targetType: 'platform_campaign', targetId: campaign.id, summary, meta });

  router.get('/campaigns', can, handle(async (req, res) => {
    res.json({ campaigns: await campaigns.list(), timezone: campaigns.TIMEZONE });
  }));

  // What the create form needs: templates, who can be targeted, today's limit.
  router.get('/campaigns/setup', can, handle(async (req, res) => {
    const [templates, audience, limit, phone] = await Promise.all([listTemplates(), campaigns.audienceOptions(), campaigns.sendingBudget(), campaigns.ownPhone(req.user.id)]);
    res.json({ templates, audience, limit, own_phone: phone });
  }));

  // "Select contacts": search, then keep the picked ones as the audience.
  router.get('/campaigns/contacts', can, handle(async (req, res) => {
    res.json(await campaigns.searchContacts({ q: req.query.q, label: req.query.label, page: req.query.page }));
  }));
  router.post('/campaigns/selected', can, handle(async (req, res) => {
    res.json(await campaigns.saveSelected(req.body?.contact_ids, staffOf(req)));
  }));

  // One message to one number, now. A refusal is a normal answer (ok: false).
  router.post('/campaigns/test-send', can, handle(async (req, res) => {
    res.json({ test: await campaigns.sendTest(req.body, staffOf(req)) });
  }));
  router.get('/campaigns/test-send/:id', can, handle(async (req, res) => {
    res.json({ test: await campaigns.testStatus(req.params.id) });
  }));

  router.get('/campaigns/sample', can, handle(async (req, res) => {
    const buffer = await campaigns.sampleList({
      templateName: String(req.query.template_name || ''),
      templateLanguage: String(req.query.template_language || ''),
      values: parseJson(req.query.values),
    });
    res.setHeader('Content-Disposition', 'attachment; filename="campaign_contacts_sample.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  }));

  // Checks a list row by row; save=true also stores it and returns its id.
  router.post('/campaigns/lists', can, acceptList, handle(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a .csv or .xlsx file to upload.', code: 'LIST_INVALID' });
    return res.json(await campaigns.checkList({
      buffer: req.file.buffer,
      filename: String(req.file.originalname || 'list').slice(0, 120),
      templateName: req.body.template_name,
      templateLanguage: req.body.template_language,
      values: parseJson(req.body.values),
      save: req.body.save === 'true',
      staff: staffOf(req),
    }));
  }));

  router.post('/campaigns/preview', can, handle(async (req, res) => {
    const preview = await campaigns.preview(req.body);
    delete preview.draft;
    res.json({ preview });
  }));

  router.post('/campaigns', can, handle(async (req, res) => {
    const { campaign, will_send: size } = await campaigns.create(req.body, staffOf(req));
    await log(audit.EVENTS.PLATFORM_CAMPAIGN_CREATED, req, campaign,
      `${campaign.scheduled_at ? 'Scheduled' : 'Started'} campaign "${campaign.name}" for ${size} contacts`,
      { template: campaign.template_name, audience: size, scheduled_at: campaign.scheduled_at });
    res.status(201).json({ campaign });
  }));

  router.get('/campaigns/:id/progress', can, handle(async (req, res) => {
    res.json({ campaign: await campaigns.progress(req.params.id) });
  }));

  router.get('/campaigns/:id/report', can, handle(async (req, res) => {
    res.json(await campaigns.report(req.params.id));
  }));

  router.patch('/campaigns/:id', can, handle(async (req, res) => {
    const campaign = await campaigns.update(req.params.id, req.body);
    await log(audit.EVENTS.PLATFORM_CAMPAIGN_UPDATED, req, campaign, `Changed campaign "${campaign.name}"`, { scheduled_at: campaign.scheduled_at });
    res.json({ campaign });
  }));

  router.post('/campaigns/:id/cancel', can, handle(async (req, res) => {
    const campaign = await campaigns.cancel(req.params.id);
    await log(audit.EVENTS.PLATFORM_CAMPAIGN_CANCELLED, req, campaign, `Stopped campaign "${campaign.name}"`);
    res.json({ campaign });
  }));

  router.post('/campaigns/:id/retry', can, handle(async (req, res) => {
    const campaign = await campaigns.retry(req.params.id);
    await log(audit.EVENTS.PLATFORM_CAMPAIGN_RETRIED, req, campaign, `Restarted campaign "${campaign.name}"`);
    res.json({ campaign });
  }));

  router.post('/campaigns/:id/retry-failed', can, handle(async (req, res) => {
    const { campaign, ...result } = await campaigns.retryFailed(req.params.id, { headerMediaId: req.body?.header_media_id });
    await log(audit.EVENTS.PLATFORM_CAMPAIGN_RETRIED, req, campaign, `Retried ${result.queued} failed message${result.queued === 1 ? '' : 's'} of campaign "${campaign.name}"`, result);
    res.json(result);
  }));

  router.delete('/campaigns/:id', can, handle(async (req, res) => {
    const campaign = await campaigns.remove(req.params.id);
    await log(audit.EVENTS.PLATFORM_CAMPAIGN_DELETED, req, campaign, `Deleted campaign "${campaign.name}"`);
    res.json({ success: true });
  }));
};
