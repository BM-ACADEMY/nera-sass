/**
 * Public price list for the getnera.in landing page (/api/public/plans).
 * No login: it returns only the active plans and only the fields a visitor
 * may see (name, price, allowances, features). Plans are read from the
 * database, so a price changed in the admin panel shows on the site within
 * the cache time below.
 */
const express = require('express');
const billing = require('../services/billing');

const router = express.Router();

const PUBLIC_FIELDS = ['code', 'name', 'description', 'price_inr', 'gst_rate_percent', 'currency', 'billing_cycle',
  'ai_replies_month', 'seats_included', 'numbers_included', 'extra_seat_price_inr', 'extra_number_price_inr', 'features'];

const pick = (plan) => Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, plan[k]]));

router.get('/', async (req, res) => {
  try {
    const plans = (await billing.plans.listPlans()).filter((p) => p.is_active).map(pick);
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ plans, api_plans: await billing.apiPlans.onSale() });
  } catch (error) {
    console.error('[public plans]', error?.message || error);
    res.status(500).json({ error: 'Could not load plans' });
  }
});

module.exports = router;
