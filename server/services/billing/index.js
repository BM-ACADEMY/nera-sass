/**
 * Billing: plans, subscriptions and the prepaid wallet.
 *   plans          price list (plans collection)
 *   apiPlans       price list of the Messaging API (api_plans collection)
 *   subscriptions  which plan a workspace is on and until when
 *   wallet         append-only ledger; balance = sum of rows
 *   orders         Razorpay orders, checkout verification, webhook, extras
 *   paymentsList   payments of every workspace, for staff (read only)
 *   aiAllowance    may one more AI reply go out, and what does it cost
 *   alerts         owner notices (20 percent left, AI paused)
 *   renewals       plans about to end or ended, for the reminder in the panel
 */
const plans = require('./plans');
const apiPlans = require('./apiPlans');
const subscriptions = require('./subscriptions');
const wallet = require('./wallet');
const orders = require('./orders');
const invoices = require('./invoices');
const paymentsList = require('./paymentsList');
const aiAllowance = require('./aiAllowance');
const alerts = require('./alerts');
const razorpay = require('./razorpay');
const renewals = require('./renewals');
const { limits, seatLimit, numberLimit } = require('./limits');

module.exports = { plans, apiPlans, subscriptions, wallet, orders, invoices, paymentsList, aiAllowance, alerts, razorpay, renewals, limits, seatLimit, numberLimit };
