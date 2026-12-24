/**
 * Usage alerts of the Messaging API: tells the workspace owner when this
 * India-time month's messages reach 80% and 100% of the API plan.
 *
 * Settings live on the tenant as `messaging_api_alerts`
 *   { threshold_80, threshold_100, email, whatsapp }   all true by default.
 * Sent markers are separate flat fields, `messaging_api_alert_80_month` and
 * `messaging_api_alert_100_month` (YYYY-MM): one conditional update claims a
 * threshold for the month, so parallel sends can never alert twice, and a new
 * month starts clean on its own.
 *
 * afterSend() runs after a counted send went out and is never awaited by the
 * send: it cannot slow it down or fail it. No API plan, or the API switched
 * off, means no alerts.
 *
 * WhatsApp: there is no approved platform template for this notice yet. It goes
 * through alertWhatsapp.js (platform number, opted-in alert number, utility
 * template NERA_ALERT_TEMPLATE_API_USAGE) only when
 * MESSAGING_API_ALERT_WHATSAPP=true. Off by default.
 */
const { Tenants, Users, MessagingApiUsage } = require('../models');
const { runAsSystem, runAsTenant } = require('./tenantContext');
const rules = require('./messagingApiRules');
const gate = require('./messagingApiGate');
const apiPlans = require('./billing/apiPlans');
const notify = require('./notify');
const alertWhatsapp = require('./alertWhatsapp');

const THRESHOLDS = [80, 100];
const WHATSAPP_ALERT_TYPE = 'api_usage'; // template env: NERA_ALERT_TEMPLATE_API_USAGE
const DEFAULTS = Object.freeze({ threshold_80: true, threshold_100: true, email: true, whatsapp: true });
const KEYS = Object.keys(DEFAULTS);
const markerField = (threshold) => `messaging_api_alert_${threshold}_month`;
const whatsappEnabled = () => String(process.env.MESSAGING_API_ALERT_WHATSAPP || '').toLowerCase() === 'true';
const sys = (fn) => runAsSystem(fn, 'messaging-api-alerts');

function settingsOf(tenant) {
  const raw = tenant && tenant.messaging_api_alerts;
  const out = { ...DEFAULTS };
  if (raw && typeof raw === 'object') for (const key of KEYS) if (typeof raw[key] === 'boolean') out[key] = raw[key];
  return out;
}

/** Checks a PUT body: only the four keys, each a true/false. Returns { value } or { error }. */
function validate(body, current = DEFAULTS) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Send the alert settings as an object.' };
  const unknown = Object.keys(body).filter((key) => !KEYS.includes(key));
  if (unknown.length) return { error: `Unknown setting: ${unknown[0]}.` };
  const value = { ...current };
  for (const key of KEYS) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== 'boolean') return { error: `${key} must be true or false.` };
    value[key] = body[key];
  }
  return { value };
}

async function ownerOf(tenant) {
  const activeOwner = { role: 'owner', is_active: { $ne: false }, removed_at: null };
  return runAsTenant(tenant.id, async () => {
    let owner = tenant.owner_user_id ? await Users.findOne({ id: tenant.owner_user_id, ...activeOwner }, { _id: 0, id: 1, name: 1, email: 1 }).lean() : null;
    if (!owner) owner = await Users.findOne(activeOwner, { _id: 0, id: 1, name: 1, email: 1 }).sort({ id: 1 }).lean();
    return owner;
  });
}

/**
 * Sends what is due for the workspace now. Resolves to the threshold alerted
 * (80 or 100) or null. Never throws.
 */
async function check(tenantId, now = new Date()) {
  try {
    const projection = { _id: 0, id: 1, name: 1, owner_user_id: 1, messaging_api: 1, messaging_api_alerts: 1, alerts_whatsapp: 1, [markerField(80)]: 1, [markerField(100)]: 1 };
    const tenant = await sys(() => Tenants.findOne({ id: Number(tenantId) }, projection).lean());
    if (!tenant) return null;
    const api = gate.settingsOf(tenant);
    const plan = apiPlans.held(api, now);
    if (!api.enabled || !plan) return null;
    const prefs = settingsOf(tenant);
    const sendWhatsapp = prefs.whatsapp && whatsappEnabled();
    if (!prefs.email && !sendWhatsapp) return null;

    const month = rules.indiaMonth(now);
    const row = await runAsTenant(tenant.id, () => MessagingApiUsage.findOne({ month }, { _id: 0, total: 1 }).lean());
    const used = Math.max(0, Number(row?.total) || 0);
    const due = THRESHOLDS.filter((t) => prefs[`threshold_${t}`] && used * 100 >= plan.messages_month * t && tenant[markerField(t)] !== month);
    if (!due.length) return null;

    // Claim each due threshold; only the highest one claimed is sent (a jump
    // straight past 100% sends one email, not two).
    let alerted = null;
    for (const threshold of due) {
      const claimed = await sys(() => Tenants.updateOne(
        { id: tenant.id, [markerField(threshold)]: { $ne: month } },
        { $set: { [markerField(threshold)]: month } },
      ));
      if ((claimed.modifiedCount ?? claimed.nModified ?? 0) === 1) alerted = threshold;
    }
    if (!alerted) return null;

    if (prefs.email) {
      const owner = await ownerOf(tenant);
      if (owner?.email) {
        await notify.apiUsageAlertEmail({ to: owner.email, name: owner.name, workspaceName: tenant.name, threshold: alerted, used, limit: plan.messages_month, planName: plan.name })
          .catch((error) => console.error('[messaging-api-alerts] email not sent:', error.message));
      }
    }
    if (sendWhatsapp) {
      await alertWhatsapp.sendAlert({ tenant, type: WHATSAPP_ALERT_TYPE, summary: `Messaging API: ${used} of ${plan.messages_month} messages used this month (${alerted}%)` });
    }
    return alerted;
  } catch (error) {
    console.error('[messaging-api-alerts]', error.message);
    return null;
  }
}

/** Fire and forget after a counted send. */
function afterSend(tenantId) {
  check(tenantId).catch(() => {});
}

module.exports = { DEFAULTS, THRESHOLDS, WHATSAPP_ALERT_TYPE, markerField, settingsOf, validate, check, afterSend, whatsappEnabled };
