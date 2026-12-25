/**
 * Hand-offs to n8n. Every call carries the shared secret in x-getnera-secret
 * so the public n8n webhooks can refuse callers that are not this server
 * (n8n Webhook node: Header Auth on that header).
 */
const axios = require('axios');

function n8nHeaders() {
  const secret = process.env.N8N_WEBHOOK_SECRET;
  return secret ? { 'x-getnera-secret': secret } : {};
}

function postToN8n(url, body) {
  return axios.post(url, body, { timeout: 15000, headers: n8nHeaders() });
}

/**
 * Asks n8n to send the welcome template to a new lead. A system message of a
 * workspace with a running plan: without one the lead is saved and nothing is
 * sent. The lead is never lost, whatever happens here.
 */
async function sendWelcome(lead) {
  const url = process.env.N8N_NEW_LEAD_WEBHOOK_URL;
  if (!url) return false;
  const plan = await require('./planAccess').planRuns({ tenantId: lead.tenant_id, kind: 'message', what: 'welcome message' });
  if (!plan.ok) return false;
  await postToN8n(url, lead);
  return true;
}

module.exports = { n8nHeaders, postToN8n, sendWelcome };
