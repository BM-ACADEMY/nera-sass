const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/integrationsController');

// Leads Webhook UI Endpoints (Decoupled from Content OS)
router.post("/meta/link-account", ctrl.linkMetaAccount);
router.delete("/meta/account/:id", ctrl.deleteMetaAccount);

// Meta Webhook Endpoints
// Retired (#658): this address had no Meta signature check and sits behind staff
// login, so Meta never reached it. The signed, tenant-routed endpoints are
// /webhook/whatsapp and /webhook/meta-leads.
const retiredWebhook = (req, res) => res.status(410).json({ error: 'This webhook address has been retired.', code: 'WEBHOOK_RETIRED' });
router.get("/meta/webhook", retiredWebhook);
router.post("/meta/webhook", retiredWebhook);

// Manual Sync
router.post("/meta/sync-leads", ctrl.syncHistoricalLeads);
router.post("/meta/sync-all-leads", ctrl.syncAllHistoricalLeads);

module.exports = router;
