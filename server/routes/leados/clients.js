/**
 * LeadOS routes: Clients (WhatsApp business profiles) and Embedded Signup.
 * Shared helpers live in server.js and arrive through `ctx`. Customer responses
 * are always sanitised; changes need tenant.settings / whatsapp.manage.
 */
const { assertPhoneNumberAvailable, assertNotPlatformNumber, PlatformNumberError } = require('../../services/whatsappIdentity');
const { sanitizeClient } = require('../../services/clientSecrets');
const { requirePermission, can } = require('../../services/permissions');
const audit = require('../../services/audit');
const { normalizeWebsite } = require('../../utils/website');
const embeddedSignup = require('../../services/embeddedSignup');
const { runAsSystem } = require('../../services/tenantContext');
const { withLock } = require('../../db/mongo');
const { decrypt } = require('../../utils/crypto');
const { assertNumberAllowed } = require('../../services/billing/limits');

// 409 for a number already connected to another brand or workspace.
const sendPhoneInUse = (res, error) => res.status(409).json({ error: error.message, code: error.code });

// A workspace's brand is created when the workspace is provisioned and is
// removed only with the workspace's data; customers cannot create or delete one.
const BRAND_MANAGED_BY_PLATFORM = {
  error: 'Your brand profile is created with your workspace and cannot be added or removed here. Contact support for changes.',
  code: 'BRAND_MANAGED_BY_PLATFORM',
};

// Fields that change how the brand sends on WhatsApp (owner/admin, whatsapp.manage).
const WHATSAPP_CREDENTIAL_FIELDS = ['phone_number_id', 'wa_access_token', 'wa_business_id', 'whatsapp_number'];

module.exports = function registerClientsRoutes(app, ctx) {
const {
  Clients,
  Jimp,
  Leads,
  META_GRAPH_VERSION,
  META_PROFILE_FIELDS,
  MetaWhatsappPhoneNumbers,
  NO_ID,
  assertPhoneBelongsToWaba,
  auth,
  axios,
  cacheMetaBusinessProfile,
  clientsWhatsAppStatusReady,
  metaInventoryReady,
  parsePhoneNumberFromString,
  profileLogoUpload,
  resolveClientMetaConfig,
  updateKeyCascade,
  updateWhatsAppBusinessProfile,
  verifyClientWhatsApp,
} = ctx;
// ══════════════════════════════════════════════════════════
// CLIENTS
// ══════════════════════════════════════════════════════════
// Embedded Signup: the customer connects their own WhatsApp Business account
// with their own token (services/embeddedSignup.js). Off until NERA_ES_APP_ID,
// NERA_ES_APP_SECRET and NERA_ES_CONFIG_ID are set; the platform's Meta token
// is never used here.
app.get('/api/meta/embedded-signup/config', auth, (req, res) => {
  const cfg = embeddedSignup.signupConfig();
  if (!cfg.enabled) return res.json({ enabled: false, reason: cfg.reason, message: 'WhatsApp connection is temporarily unavailable while secure account connection is being set up.' });
  return res.json(cfg);
});

// One signup at a time per brand and per number, across all workspaces: the
// "is it free" check and the write happen under the same lock. The time limit
// is longer than all Meta calls of one signup together.
const SIGNUP_LOCK = { ttlMs: 180000, waitMs: 2000 };
const withSignupLock = (key, fn) => {
  let started = false;
  return withLock(`wa-signup:${key}`, () => { started = true; return fn(); }, SIGNUP_LOCK).catch((error) => {
    if (started) throw error;
    throw new embeddedSignup.SignupError('This WhatsApp connection is already in progress. Please wait a minute and try again.', 'CONNECT_IN_PROGRESS', 409);
  });
};

app.post('/api/clients/:id/meta-embedded-signup/complete', auth, requirePermission('whatsapp.manage'), async (req, res) => {
  // Off (env not set): refuse before reading or changing anything.
  if (!embeddedSignup.signupConfig().enabled) {
    return res.status(503).json({ error: 'WhatsApp connection is temporarily unavailable while secure account connection is being set up.', code: 'SECURE_SIGNUP_PENDING' });
  }
  const clientId = Number(req.params.id);
  const connect = async () => {
    // The caller's own workspace only (tenant-scoped model).
    const existing = await Clients.findOne({ id: clientId }, {
      _id: 0, id: 1, phone_number_id: 1, wa_connection_source: 1, whatsapp_status: 1, wa_two_step_pin_enc: 1,
    }).lean();
    if (!existing) throw new embeddedSignup.SignupError('Brand profile not found', 'NOT_FOUND', 404);
    // A signup that did not finish can be run again; a working number, or one
    // connected another way, cannot be replaced here.
    if (existing.phone_number_id && !embeddedSignup.canRetry(existing)) {
      throw new embeddedSignup.SignupError('A WhatsApp number is already connected to this workspace. Contact support to change it.', 'ALREADY_CONNECTED', 409);
    }
    const result = await embeddedSignup.connectCustomerWaba({
      input: req.body || {},
      http: axios,
      assertAvailable: async (phoneId, { wabaId, displayPhoneNumber }) => {
        await assertNotPlatformNumber({ phoneNumberId: phoneId, wabaId, displayPhoneNumber });
        await assertPhoneNumberAvailable(phoneId, { exceptClientId: existing.id });
        await assertNumberAllowed({ tenantId: req.identity.tenantId, phoneNumberId: phoneId, replaces: existing.phone_number_id }).catch((error) => {
          throw error.code === 'NUMBER_LIMIT_REACHED' ? new embeddedSignup.SignupError(error.message, error.code, 409) : error;
        });
      },
      savedPin: (phoneId) => (existing.phone_number_id === phoneId && existing.wa_two_step_pin_enc ? decrypt(existing.wa_two_step_pin_enc) : null),
    });
    await Clients.updateOne({ id: existing.id }, { $set: result.update });
    return result;
  };
  try {
    const { phoneId } = embeddedSignup.validateInput(req.body || {});
    const result = await withSignupLock(`brand:${clientId}`, () => withSignupLock(`number:${phoneId}`, connect));
    const { update } = result;
    const verified = update.whatsapp_status === 'verified';
    // Show the number as assigned to this workspace in the admin Meta
    // inventory (platform rows, so outside the tenant scope). The row exists
    // only after an inventory sync; the inventory list also falls back to the
    // brand's phone_number_id when it does not. A number from an earlier,
    // unfinished attempt is released.
    try {
      await runAsSystem(async () => {
        await MetaWhatsappPhoneNumbers.updateMany({ client_id: clientId, phone_number_id: { $ne: phoneId } }, { $set: { client_id: null } });
        await MetaWhatsappPhoneNumbers.updateOne({ phone_number_id: phoneId }, { $set: { client_id: clientId } });
      }, 'embedded-signup');
    } catch (err) {
      console.error('[embedded-signup] inventory link failed', err && err.message);
    }
    await audit.record(audit.EVENTS.WHATSAPP_CONNECTED, {
      tenantId: req.identity.tenantId, req, targetType: 'client', targetId: clientId,
      summary: verified ? 'Connected WhatsApp with Embedded Signup' : 'WhatsApp Embedded Signup saved, not finished yet',
      meta: { phone_number_id: phoneId, waba_id: update.wa_business_id, status: update.whatsapp_status, steps: result.log },
    });
    return res.json({
      connected: verified,
      status: update.whatsapp_status,
      display_phone_number: result.phone.display_phone_number,
      verified_name: result.phone.verified_name,
      webhook_subscribed: update.whatsapp_webhook_subscribed,
      error: update.whatsapp_verification_error,
    });
  } catch (error) {
    if (error && error.code === 'PHONE_NUMBER_IN_USE') return sendPhoneInUse(res, error);
    if (error instanceof PlatformNumberError || error instanceof embeddedSignup.SignupError) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('[embedded-signup]', error && error.message);
    return res.status(500).json({ error: 'Could not connect WhatsApp. Please try again.' });
  }
});

// The WhatsApp profile photo is admin-only (admin panel: POST /api/admin/tenants/:id/whatsapp-profile/photo).
app.post('/api/clients/:id/meta-profile-logo', auth, (req, res) => {
  res.status(403).json({ error: 'The WhatsApp profile photo can only be changed by the Getnera team.' });
});

// The platform Meta inventory (view, sync, cache, registration, link/unlink)
// is staff-only: routes/adminMetaInventory.js under /api/admin/meta/whatsapp.
// Customers connect their own WhatsApp account through Embedded Signup above.

app.get('/api/clients', auth, async (req, res) => {
  try {
    await Promise.all([clientsWhatsAppStatusReady, metaInventoryReady]);
    // The caller's own workspace only (tenant scope); no request-chosen tenant.
    const clientRows = await Clients.find({}, NO_ID).sort({ created_at: -1 }).lean();
    const clientIds = clientRows.map((c) => c.id);
    const [metaPhones, leadCounts] = await Promise.all([
      MetaWhatsappPhoneNumbers.find({ client_id: { $in: clientIds } }, NO_ID).lean(),
      Leads.aggregate([
        { $match: { client_id: { $in: clientIds } } },
        { $group: { _id: '$client_id', lead_count: { $sum: 1 }, converted_count: { $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] } } } },
      ]),
    ]);
    const countsByClient = new Map(leadCounts.map((c) => [c._id, c]));
    const rows = [];
    for (const c of clientRows) {
      const phonesForClient = metaPhones.filter((p) => p.client_id === c.id);
      for (const metaPhone of phonesForClient.length ? phonesForClient : [null]) {
        rows.push({
          ...sanitizeClient(c),
          meta_profile_picture_url: metaPhone?.profile_picture_url ?? null,
          meta_verified_name: metaPhone?.verified_name ?? null,
          meta_profile_about: metaPhone?.profile_about ?? null,
          meta_profile_address: metaPhone?.profile_address ?? c.wa_address ?? null,
          meta_profile_description: metaPhone?.profile_description ?? c.wa_description ?? null,
          meta_profile_email: metaPhone?.profile_email ?? c.wa_email ?? null,
          meta_profile_websites: metaPhone?.profile_websites ?? (c.wa_website != null ? [c.wa_website] : null),
          meta_profile_vertical: metaPhone?.profile_vertical ?? c.wa_category ?? null,
          meta_quality_rating: metaPhone?.quality_rating ?? null,
          meta_connection_status: metaPhone?.connection_status ?? null,
          lead_count: countsByClient.get(c.id)?.lead_count || 0,
          converted_count: countsByClient.get(c.id)?.converted_count || 0,
        });
      }
    }
    res.json({ clients: rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/clients', auth, (req, res) => res.status(403).json(BRAND_MANAGED_BY_PLATFORM));

// Brand profile changes need tenant.settings; WhatsApp credential fields also
// need whatsapp.manage. Both are checked before anything is read or sent.
app.patch('/api/clients/:id', auth, requirePermission('tenant.settings'), async (req, res) => {
  try {
    const credentialChange = WHATSAPP_CREDENTIAL_FIELDS.some((field) => req.body[field] !== undefined);
    if (credentialChange && !can(req.identity, 'whatsapp.manage')) {
      return res.status(403).json({ error: 'You do not have permission to do this', permission: 'whatsapp.manage' });
    }
    await Promise.all([clientsWhatsAppStatusReady, metaInventoryReady]);
    if (req.body.whatsapp_number !== undefined && String(req.body.whatsapp_number).trim()) {
      const rawPhone = String(req.body.whatsapp_number).trim();
      const parsedPhone = parsePhoneNumberFromString(rawPhone.startsWith('+') ? rawPhone : `+${rawPhone}`);
      if (!/^\+?[\d\s().-]+$/.test(rawPhone) || !parsedPhone?.isValid()) {
        return res.status(400).json({ error: 'Enter a valid WhatsApp number with country calling code, for example +91 98765 43210' });
      }
      req.body.whatsapp_number = parsedPhone.number.slice(1);
    }
    const existing = await Clients.findOne({ id: req.params.id }, NO_ID).lean();
    if (!existing) return res.status(404).json({ error: 'Client not found' });
    // The website on the WhatsApp profile is set by the Getnera team (admin
    // panel). Customers may resend the current value (forms send every
    // field) but never change it.
    for (const field of ['wa_website', 'wa_website_2']) {
      if (req.body[field] !== undefined && String(req.body[field] ?? '').trim() !== String(existing[field] ?? '').trim()) {
        return res.status(400).json({ error: 'The website is set by the Getnera team. Contact support to change it.', code: 'WEBSITE_MANAGED_BY_PLATFORM' });
      }
    }
    // An unchanged legacy value is left as it is so it never blocks saving other fields.
    if (req.body.wa_website !== undefined && String(req.body.wa_website ?? '') !== String(existing.wa_website ?? '')) {
      const website = normalizeWebsite(req.body.wa_website);
      if (!website.ok) return res.status(400).json({ error: 'Enter a valid website, for example https://example.com', code: 'INVALID_WEBSITE' });
      req.body.wa_website = website.value ?? '';
    }

    const allowed = ['name', 'phone_number_id', 'wa_access_token',
      'wa_business_id', 'whatsapp_number', 'wa_category', 'wa_description', 'wa_address', 'wa_email',
      'wa_website', 'status'];
    const entries = allowed.filter(field => req.body[field] !== undefined).map(field => [field, req.body[field]]);
    if (req.body.name !== undefined && !String(req.body.name).trim()) {
      return res.status(400).json({ error: 'Business name is required' });
    }
    if (!entries.length) return res.json({ success: true, client: sanitizeClient(existing) });

    // A number already connected to another brand is refused before anything
    // is written or sent to Meta.
    const nextPhoneId = req.body.phone_number_id !== undefined ? req.body.phone_number_id : existing.phone_number_id;
    if (req.body.phone_number_id !== undefined || META_PROFILE_FIELDS.some((field) => req.body[field] !== undefined)) {
      try {
        await assertPhoneNumberAvailable(nextPhoneId, { exceptClientId: existing.id });
        if (nextPhoneId && String(nextPhoneId) !== String(existing.phone_number_id || '')) {
          await assertNumberAllowed({ tenantId: req.identity.tenantId, phoneNumberId: nextPhoneId, replaces: existing.phone_number_id });
        }
      } catch (inUse) {
        if (['PHONE_NUMBER_IN_USE', 'NUMBER_LIMIT_REACHED'].includes(inUse.code)) return sendPhoneInUse(res, inUse);
        throw inUse;
      }
    }

    const credentialsChanged = WHATSAPP_CREDENTIAL_FIELDS.some(field =>
      req.body[field] !== undefined && String(req.body[field] || '') !== String(existing[field] || '')
    );
    const next = { ...existing, ...Object.fromEntries(entries) };
    const nextMetaConfig = resolveClientMetaConfig(next);
    const metaProfileChanged = META_PROFILE_FIELDS.some(field =>
      req.body[field] !== undefined && String(req.body[field] || '') !== String(existing[field] || '')
    );
    // The WhatsApp business profile is synced to Meta only when the brand has
    // its own complete connection (number, WABA and token). Otherwise the
    // profile is saved here and the Meta sync is reported as pending; a
    // profile edit never needs a Meta call the brand cannot make.
    const canSyncMeta = Boolean(nextMetaConfig.phoneId && nextMetaConfig.wabaId && nextMetaConfig.token);
    let metaPendingReason = null;
    if (metaProfileChanged && !canSyncMeta) {
      if (!nextMetaConfig.phoneId) metaPendingReason = 'WHATSAPP_NOT_CONNECTED';
      else if (!nextMetaConfig.token) metaPendingReason = 'WHATSAPP_CREDENTIAL_MISSING';
      else metaPendingReason = 'WHATSAPP_ACCOUNT_ID_MISSING';
    }
    let metaProfile = null;
    if (metaProfileChanged && canSyncMeta) {
      try {
        const metaResult = await updateWhatsAppBusinessProfile(next);
        metaProfile = metaResult.profile;
      } catch (metaError) {
        const message = metaError.response?.data?.error?.message || metaError.message || 'Meta profile update failed';
        console.error(`[Clients] Meta profile update failed for client ${req.params.id}:`, message);
        return res.status(400).json({ error: `Meta profile update failed: ${message}` });
      }
    }
    const hasRequiredCredentials = nextMetaConfig.phoneId && nextMetaConfig.token && next.whatsapp_number;
    if (credentialsChanged) {
      entries.push(['whatsapp_status', hasRequiredCredentials ? 'verification_pending' : 'not_configured']);
      entries.push(['whatsapp_verified_at', null]);
      entries.push(['whatsapp_verification_error', null]);
      entries.push(['whatsapp_webhook_subscribed', null]);
      entries.push(['whatsapp_webhook_error', null]);
    }
    const clientChanges = Object.fromEntries(entries.map(([field, value]) => [field, value === '' ? null : value]));
    const updatedClient = await Clients.findOneAndUpdate(
      { id: req.params.id },
      { $set: { ...clientChanges, updated_at: new Date() } },
      { new: true, projection: NO_ID }
    ).lean();
    if (clientChanges.name !== undefined && clientChanges.name !== existing.name) {
      await updateKeyCascade('clients', 'name', existing.name, clientChanges.name);
    }
    const changedFields = entries.map(([field]) => field).filter((field) => field !== 'wa_access_token');
    await audit.record(clientChanges.wa_access_token !== undefined ? audit.EVENTS.TOKEN_UPDATED : audit.EVENTS.BRAND_UPDATED, {
      tenantId: req.identity.tenantId, req, targetType: 'client', targetId: existing.id,
      summary: [changedFields.length ? `Changed brand settings: ${changedFields.join(', ')}` : null, clientChanges.wa_access_token !== undefined ? 'Updated the WhatsApp access token' : null].filter(Boolean).join('; ') || 'Saved brand settings',
      meta: { fields: changedFields, token_updated: clientChanges.wa_access_token !== undefined, meta_profile_synced: Boolean(metaProfile) },
    });
    res.json({
      success: true,
      client: sanitizeClient(updatedClient),
      meta_profile_synced: Boolean(metaProfile),
      meta_profile_pending: Boolean(metaPendingReason),
      meta_profile_pending_reason: metaPendingReason,
      meta_profile: metaProfile
    });
  } catch (err) {
    console.error(`[Clients] PATCH /api/clients/${req.params.id} failed:`, err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// Refused before anything is read, deregistered at Meta or deleted.
app.delete('/api/clients/:id', auth, (req, res) => res.status(403).json(BRAND_MANAGED_BY_PLATFORM));

// POST /api/clients/:id/whatsapp-setup
app.post('/api/clients/:id/whatsapp-setup', auth, requirePermission('whatsapp.manage'), async (req, res) => {
  try {
    await clientsWhatsAppStatusReady;
    const client = await Clients.findOne({ id: req.params.id }, NO_ID).lean();
    if (!client) return res.status(404).json({ error: 'Client not found' });
    const verified = await verifyClientWhatsApp(client);
    const done = verified.whatsapp_status === 'verified';
    res.json({ success: done, message: done ? 'WhatsApp verified and enabled successfully' : verified.whatsapp_verification_error, client: sanitizeClient(verified) });
  } catch (err) {
    const message = err.response?.data?.error?.message || err.message || 'WhatsApp verification failed';
    console.error('[WhatsApp Verification]', err.response?.data || err);
    res.status(err.status || 400).json({ error: message });
  }
});
};
