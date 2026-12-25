/**
 * Customer panel Template Management: the templates of the WhatsApp number
 * linked to this workspace (its brand's WABA) and nothing else. Same features
 * as the admin panel; Meta calls use the brand's own credential.
 */
const { runAsSystem, runAsTenant } = require('../../services/tenantContext');
const { requirePermission, can, requireSection, requirePlanSection, LEAD_WORK } = require('../../services/permissions');
// The list is also read to pick a template in a chat or a campaign.
const pickTemplates = requirePlanSection('templates', 'campaigns', LEAD_WORK, { plan: ['templates', 'campaigns'] });
const { createTemplateApi, replyError, upload, TemplateApiError } = require('../../services/metaTemplateApi');
const alerts = require('../../services/alerts');
const { templateCategories, templateCategoryAllowed, CATEGORY_NOT_ALLOWED } = require('../../services/workspaceType');

module.exports = function registerWaTemplateRoutes(app, ctx) {
  const { Clients, auth, META_GRAPH_VERSION } = ctx;
  const api = createTemplateApi({ metaGraphVersion: META_GRAPH_VERSION || 'v21.0' });
  const manage = requirePermission('templates.manage');
  const fail = (res, error) => {
    console.error('[wa-templates]', error.message);
    return res.status(500).json({ error: 'Server error' });
  };
  const reply = (res, error) => replyError(res, error, fail);
  // The meta_whatsapp_* cache is platform data; every query below is limited
  // to this brand's own WABA.
  const sys = (fn) => runAsSystem(fn, 'wa-templates');

  async function brandOf() {
    return Clients.findOne({}, { _id: 0, id: 1, name: 1, phone_number_id: 1, wa_business_id: 1, whatsapp_number: 1, wa_access_token: 1 }).lean();
  }
  async function context() {
    const brand = await brandOf();
    if (!brand?.wa_business_id) throw new TemplateApiError(409, 'No WhatsApp number is linked to this workspace yet.', 'WHATSAPP_NOT_CONNECTED');
    if (!brand.wa_access_token) throw new TemplateApiError(409, 'This WhatsApp number cannot manage templates yet. The Getnera team is finishing the connection.', 'WHATSAPP_CREDENTIAL_MISSING');
    return { wabaId: brand.wa_business_id, token: brand.wa_access_token };
  }

  app.get('/api/wa-templates', auth, pickTemplates, async (req, res) => {
    try {
      const brand = await brandOf();
      // Sent only to an API-only workspace; without it every category is open.
      const allowed = templateCategories(req.tenant);
      const allowedCategories = allowed ? { allowed_categories: allowed } : {};
      if (!brand?.wa_business_id) return res.json({ configured: false, templates: [], ...allowedCategories });
      if (req.query.refresh === '1') {
        const c = await context();
        await sys(() => api.refresh(c));
        await alerts.evaluateTemplates().catch((e) => console.error('[wa-templates] Notice check failed:', e.message));
      }
      return res.json({
        configured: true,
        ...allowedCategories,
        can_manage: Boolean(brand.wa_access_token) && can(req.identity, 'templates.manage'),
        number: { display_phone_number: brand.whatsapp_number ? `+${String(brand.whatsapp_number).replace(/^\+/, '')}` : null, name: brand.name },
        templates: await sys(() => api.list(brand.wa_business_id)),
      });
    } catch (error) {
      return reply(res, error);
    }
  });

  app.post('/api/wa-templates/check-pending', auth, requireSection('templates'), async (req, res) => {
    try {
      const c = await context();
      const result = await sys(() => api.checkPending(c));
      await alerts.evaluateTemplates().catch((e) => console.error('[wa-templates] Notice check failed:', e.message));
      return res.json(result);
    } catch (error) {
      return reply(res, error);
    }
  });

  app.get('/api/wa-templates/:templateId', auth, pickTemplates, async (req, res) => {
    try {
      const brand = await brandOf();
      const template = brand?.wa_business_id ? await sys(() => api.findOwn(brand.wa_business_id, req.params.templateId)) : null;
      if (!template) return res.status(404).json({ error: 'Template not found' });
      return res.json({ template: (await sys(() => api.list(brand.wa_business_id))).find((t) => t.template_id === template.template_id) });
    } catch (error) {
      return reply(res, error);
    }
  });

  app.post('/api/wa-templates', auth, requireSection('templates'), manage, async (req, res) => {
    try {
      if (!templateCategoryAllowed(req.tenant, req.body?.category)) return res.status(403).json(CATEGORY_NOT_ALLOWED);
      const c = await context();
      return res.status(201).json({ template: await sys(() => api.create(c, req.body)) });
    } catch (error) {
      return reply(res, error);
    }
  });

  app.put('/api/wa-templates/:templateId', auth, requireSection('templates'), manage, async (req, res) => {
    try {
      if (!templateCategoryAllowed(req.tenant, req.body?.category)) return res.status(403).json(CATEGORY_NOT_ALLOWED);
      const c = await context();
      // An existing template in a locked category cannot be moved out of it here either.
      const existing = await sys(() => api.findOwn(c.wabaId, req.params.templateId));
      if (existing && !templateCategoryAllowed(req.tenant, existing.category)) return res.status(403).json(CATEGORY_NOT_ALLOWED);
      const { template } = await sys(() => api.update(c, req.params.templateId, req.body));
      // Back in review: the rejection notice is closed.
      await alerts.templateResubmitted(req.params.templateId).catch((e) => console.error('[wa-templates] Notice close failed:', e.message));
      return res.json({ template });
    } catch (error) {
      return reply(res, error);
    }
  });

  app.delete('/api/wa-templates/:templateId', auth, requireSection('templates'), manage, async (req, res) => {
    try {
      const c = await context();
      await sys(() => api.remove(c, req.params.templateId));
      return res.json({ success: true });
    } catch (error) {
      return reply(res, error);
    }
  });

  app.post('/api/wa-templates-media', auth, requireSection('templates'), manage, upload.single('file'), async (req, res) => {
    try {
      // The file upload step drops the signed-in workspace, so set it again from the user.
      const c = await runAsTenant(req.user.tenant_id, context, { userId: req.user.id });
      return res.json(await api.uploadMedia(c, req.file, req.body?.format));
    } catch (error) {
      return reply(res, error);
    }
  });
};
