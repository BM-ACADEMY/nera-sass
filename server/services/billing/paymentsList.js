/**
 * Razorpay payments of every workspace, for the admin panel's Payments page.
 * Read only: nothing here changes an order, a plan or a wallet.
 *
 * Rows come from billing_orders in the system context, so the caller must have
 * checked platform.billing.view first.
 */
const { BillingOrders, Invoices, Tenants } = require('../../models');
const { runAsSystem } = require('../tenantContext');
const { ilike } = require('../../db/mongo');
const { WORKSPACE_TYPES, typeOf } = require('../workspaceType');
const { PURPOSES, BillingError, publicOrder } = require('./orders');

// What staff see -> what is stored. A stored 'paid' order has a verified
// checkout but still waits for Razorpay's webhook.
const STORED_STATUS = Object.freeze({ paid: 'fulfilled', pending: 'paid', unpaid: 'created', failed: 'failed' });
const SHOWN_STATUS = new Map(Object.entries(STORED_STATUS).map(([shown, stored]) => [stored, shown]));
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_LIMIT = 100;

const bad = (message) => new BillingError(400, message, 'INVALID_FILTER');
const text = (value) => (typeof value === 'string' ? value.trim() : '');

function choice(query, name, allowed) {
  const value = text(query[name]);
  if (!value || value === 'all') return null;
  if (!allowed.includes(value)) throw bad(`${name} must be one of: ${allowed.join(', ')}, all`);
  return value;
}

function wholeNumber(query, name, fallback, max) {
  const value = text(query[name]);
  if (!value) return fallback;
  if (!/^\d{1,9}$/.test(value) || Number(value) < 1) throw bad(`${name} must be a whole number from 1`);
  return Math.min(Number(value), max);
}

// A calendar day in India as the moment it starts.
function indiaDay(query, name) {
  const value = text(query[name]);
  if (!value) return null;
  const start = new Date(`${value}T00:00:00+05:30`);
  const real = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(start.getTime())
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value; // no 31 February
  if (!real) throw bad(`${name} must be a date (YYYY-MM-DD)`);
  return start;
}

async function buildFilter(query) {
  const and = [];
  const status = choice(query, 'status', Object.keys(STORED_STATUS));
  if (status) and.push({ status: STORED_STATUS[status] });
  const purpose = choice(query, 'purpose', PURPOSES);
  if (purpose) and.push({ purpose });
  const tenantId = wholeNumber(query, 'tenant_id', null, Number.MAX_SAFE_INTEGER);
  if (tenantId) and.push({ tenant_id: tenantId });

  const from = indiaDay(query, 'from');
  const to = indiaDay(query, 'to');
  if (from) and.push({ created_at: { $gte: from } });
  if (to) and.push({ created_at: { $lt: new Date(to.getTime() + DAY_MS) } });

  const type = choice(query, 'workspace_type', WORKSPACE_TYPES);
  if (type) {
    // A missing type means Full, so both answers come from the API only list.
    const apiOnly = await Tenants.distinct('id', { workspace_type: 'api_only' });
    and.push({ tenant_id: type === 'api_only' ? { $in: apiOnly } : { $nin: apiOnly } });
  }

  const q = text(query.q).slice(0, 100);
  if (q) {
    const named = await Tenants.distinct('id', { name: ilike(q) });
    and.push({ $or: [{ razorpay_payment_id: ilike(q) }, { razorpay_order_id: ilike(q) }, { tenant_id: { $in: named } }] });
  }
  return and.length ? { $and: and } : {};
}

/** One page of payments, newest first, with totals over the whole filter. */
async function listPayments(query = {}) {
  const page = wholeNumber(query, 'page', 1, 1000000);
  const limit = wholeNumber(query, 'limit', 50, MAX_LIMIT);
  return runAsSystem(async () => {
    const filter = await buildFilter(query);
    const [rows, total, sums] = await Promise.all([
      BillingOrders.find(filter, { _id: 0 }).sort({ id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      BillingOrders.countDocuments(filter),
      // Only money that has arrived and been applied counts as paid.
      BillingOrders.aggregate([
        { $match: { $and: [filter, { status: STORED_STATUS.paid }] } },
        { $group: { _id: null, paid: { $sum: '$amount_paise' }, gst: { $sum: '$gst_paise' }, count: { $sum: 1 } } },
      ]),
    ]);
    const [tenants, issued] = await Promise.all([
      Tenants.find({ id: { $in: [...new Set(rows.map((r) => r.tenant_id))] } }, { _id: 0, id: 1, name: 1, workspace_type: 1 }).lean(),
      Invoices.find({ billing_order_id: { $in: rows.map((r) => r.id) }, invoice_number: { $type: 'string' } }, { _id: 0, id: 1, invoice_number: 1, billing_order_id: 1 }).lean(),
    ]);
    const tenantOf = new Map(tenants.map((t) => [t.id, t]));
    const invoiceOf = new Map(issued.map((inv) => [inv.billing_order_id, inv]));
    return {
      payments: rows.map((row) => {
        const order = publicOrder(row);
        const tenant = tenantOf.get(row.tenant_id);
        const invoice = invoiceOf.get(row.id);
        return {
          id: order.id,
          tenant_id: row.tenant_id,
          workspace_name: tenant?.name ?? null,
          workspace_type: tenant ? typeOf(tenant) : null,
          purpose: order.purpose,
          plan_code: order.plan_code,
          upgrade: order.upgrade,
          api_plan_days: row.meta?.api_plan_days || null,
          amount_paise: order.amount_paise,
          base_paise: order.base_paise,
          gst_paise: order.gst_paise,
          status: SHOWN_STATUS.get(order.status) || order.status,
          fulfilled_by: row.fulfilled_by || null,
          razorpay_order_id: order.razorpay_order_id,
          razorpay_payment_id: row.razorpay_payment_id || null,
          created_at: order.created_at,
          fulfilled_at: order.fulfilled_at,
          invoice_id: invoice?.id ?? null,
          invoice_number: invoice?.invoice_number ?? null,
        };
      }),
      total,
      page,
      limit,
      totals: { paid_paise: sums[0]?.paid || 0, gst_paise: sums[0]?.gst || 0, count_paid: sums[0]?.count || 0 },
    };
  }, 'admin:payments');
}

module.exports = { listPayments };
