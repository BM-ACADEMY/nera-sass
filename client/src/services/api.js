/**
 * LeadOS API Client
 * Base URL from environment: VITE_API_URL
 */

import { isInvalidMfaCode, sessionEndedFor, NOTICE_KEY, NOTICES, USER_KEY, USER_UPDATED_EVENT, PASSWORD_CHANGE_REQUIRED } from './session.js';
import { toApiError } from '../utils/friendlyError.js';
import { collectClientHints } from './sessionFormat.js';
import { ticketForm } from '../views/support/supportPolicy.js';
import { clearWizard } from '../utils/twoStepWizard.js';
import { clearSignedInCookie } from './signedInCookie.js';

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3601').replace(/\/+$/, '');

// ─── ERRORS ───────────────────────────────
// Every failure leaves this file as an Error whose message is a plain sentence
// for the customer (utils/friendlyError.js). The raw server text stays in
// err.detail and, in development, in the console. Never show err.detail.
function logApiError(where, status, detail) {
  if (import.meta.env.DEV) console.warn(`[API] ${where} failed`, status ?? '', detail);
}

// fetch() that turns a network failure (offline, DNS, CORS, server down) into
// a plain-language error. A caller's own abort stays an AbortError.
async function safeFetch(url, options) {
  try {
    return await fetch(url, options);
  } catch (error) {
    logApiError(url, undefined, error);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const kind = error?.name === 'AbortError' ? 'cancelled'
      : error?.name === 'TimeoutError' ? 'timeout'
        : offline ? 'offline' : 'network';
    throw toApiError({ kind, raw: error?.message });
  }
}

// The error for a response that is not ok, whatever its body.
async function errorFromResponse(response, where) {
  const text = await response.text().catch(() => '');
  let data = null;
  try { data = text ? JSON.parse(text) : {}; } catch { data = null; }
  logApiError(where, response.status, data ?? text);
  await onPlanLocked(response.status, data);
  return data === null
    ? toApiError({ status: response.status, kind: 'invalid', raw: text })
    : toApiError({ status: response.status, data });
}

// Sets must_change_password on the stored user and tells useAuth.
export function markPasswordChange(required) {
  try {
    const user = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    if (!user || Boolean(user.must_change_password) === required) return;
    localStorage.setItem(USER_KEY, JSON.stringify({ ...user, must_change_password: required }));
    window.dispatchEvent(new Event(USER_UPDATED_EVENT));
  } catch { /* storage unavailable: the server still refuses */ }
}

// The plan does not include what was asked for (403 PLAN_LOCKED). The app
// reloads the workspace; when the open page is locked now, the locked page takes
// its place and the failed request never answers, so no error toast appears
// over it. Elsewhere the request fails with the server's sentence.
let planLockedHandler = null;
export const setPlanLockedHandler = (handler) => { planLockedHandler = handler; };
export async function onPlanLocked(status, data) {
  if (status !== 403 || data?.code !== 'PLAN_LOCKED' || !planLockedHandler) return;
  if (await planLockedHandler(data)) await new Promise(() => {});
}

class LeadOSAPI {
  constructor() {
    this.token = localStorage.getItem('leados_token');
  }

  get baseUrl() {
    return API_URL;
  }

  setToken(token) {
    this.token = token;
    localStorage.setItem('leados_token', token);
  }

  clearToken() {
    this.token = null;
    localStorage.removeItem('leados_token');
    clearSignedInCookie();
    clearWizard(); // a half-done two-step setup ends with the sign-in
  }

  // Any 401 ends the session, with a message on the login page. The one
  // exception is a wrong two-factor code on calls that allow it
  // (allowInvalidMfaCode): the session itself is still valid.
  async request(endpoint, { allowInvalidMfaCode = false, ...options } = {}) {
    const dataMode = localStorage.getItem('leados_data_mode') || 'live';
    const headers = {
      'Content-Type': 'application/json',
      'x-data-mode': dataMode,
      ...options.headers,
    };

    // Another tab may have signed in since this tab loaded: use the newest token.
    const stored = localStorage.getItem('leados_token');
    if (stored && stored !== this.token) this.token = stored;
    const sentToken = this.token;
    if (sentToken) {
      headers.Authorization = `Bearer ${sentToken}`;
    }

    const response = await safeFetch(`${API_URL}${endpoint}`, {
      ...options,
      headers,
    });

    const text = await response.text();
    let data; // null when the body is not JSON
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = null;
    }

    const storedNow = localStorage.getItem('leados_token');
    if (response.status === 401 && !(allowInvalidMfaCode && isInvalidMfaCode(401, data)) && !sessionEndedFor(sentToken, storedNow)) {
      // An old token failed but another tab has signed in since: keep the new session.
      this.token = storedNow;
    } else if (response.status === 401 && !(allowInvalidMfaCode && isInvalidMfaCode(401, data))) {
      this.clearToken();
      localStorage.removeItem(USER_KEY);
      if (window.location.pathname !== '/login') {
        sessionStorage.setItem(NOTICE_KEY, NOTICES.sessionEnded);
        window.location.href = '/login';
      }
    }

    // On a temporary password: flag the stored user so the app shows the
    // "choose your own password" screen.
    if (response.status === 403 && data?.code === PASSWORD_CHANGE_REQUIRED) markPasswordChange(true);

    if (data === null) {
      // An HTML error page from the proxy, or a broken reply.
      logApiError(endpoint, response.status, text);
      throw toApiError({ status: response.status, kind: 'invalid', raw: text });
    }

    if (!response.ok) {
      logApiError(endpoint, response.status, data);
      await onPlanLocked(response.status, data);
      throw toApiError({ status: response.status, data });
    }

    return data;
  }

  async get(endpoint, options = {}) {
    const path = endpoint.startsWith('/api') ? endpoint : `/api${endpoint}`;
    return this.request(path, { ...options, method: 'GET' });
  }

  async post(endpoint, body, options = {}) {
    const path = endpoint.startsWith('/api') ? endpoint : `/api${endpoint}`;
    return this.request(path, {
      ...options,
      method: 'POST',
      body: JSON.stringify(body)
    });
  }

  async put(endpoint, body, options = {}) {
    const path = endpoint.startsWith('/api') ? endpoint : `/api${endpoint}`;
    return this.request(path, {
      ...options,
      method: 'PUT',
      body: JSON.stringify(body)
    });
  }

  async patch(endpoint, body, options = {}) {
    const path = endpoint.startsWith('/api') ? endpoint : `/api${endpoint}`;
    return this.request(path, {
      ...options,
      method: 'PATCH',
      body: JSON.stringify(body)
    });
  }

  async upload(endpoint, formData) {
    const path = endpoint.startsWith('/api') ? endpoint : `/api${endpoint}`;
    const response = await safeFetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.token}` },
      body: formData
    });
    if (!response.ok) throw await errorFromResponse(response, path);
    return response.json().catch(() => ({}));
  }

  async delete(endpoint, options = {}) {
    const path = endpoint.startsWith('/api') ? endpoint : `/api${endpoint}`;
    return this.request(path, {
      ...options,
      method: 'DELETE'
    });
  }
  // ─── AUTH ───────────────────────────────
  async login(email, password) {
    const data = await this.request('/api/auth/login', {
      method: 'POST',
      // client_hints: device model / platform for My sessions (Chromium only).
      body: JSON.stringify({ email, password, client_hints: (await collectClientHints()) || undefined }),
    });
    // With MFA the first step returns an mfa_token and no session yet.
    if (data.token) this.setToken(data.token);
    return data;
  }

  // Second login step: an authenticator or email code (method), or a recovery code.
  async verifyMfa(mfaToken, { code, recoveryCode, method } = {}) {
    const data = await this.request('/api/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify({ mfa_token: mfaToken, method: method || undefined, code: code || undefined, recovery_code: recoveryCode || undefined, client_hints: (await collectClientHints()) || undefined }),
    });
    if (data.token) this.setToken(data.token);
    return data;
  }

  // Emails a sign-in code during the second login step.
  async sendMfaEmail(mfaToken) {
    return this.request('/api/auth/mfa/email/send', { method: 'POST', body: JSON.stringify({ mfa_token: mfaToken }) });
  }

  // Email codes as the two-step method: send a code, then confirm it.
  // From login pass the mfaToken; from Settings (signed in) pass reauth:
  // { password } (plus the current code when two-step is already on).
  async startEmailSetup(mfaToken, reauth = {}) {
    return this.request('/api/auth/mfa/email/setup', { method: 'POST', body: JSON.stringify(mfaToken ? { mfa_token: mfaToken } : reauth) });
  }

  async confirmEmailSetup(code, mfaToken, reauth = {}) {
    const data = await this.request('/api/auth/mfa/email/setup/confirm', {
      method: 'POST',
      body: JSON.stringify(mfaToken ? { code, mfa_token: mfaToken } : { password: reauth.password, code }),
      allowInvalidMfaCode: true,
    });
    if (data.token) this.setToken(data.token);
    return data;
  }

  // MFA enrolment, from Settings (signed in, with reauth: { password } plus
  // the current code when two-step is already on) or from login (mfaToken).
  async startMfaSetup(mfaToken, reauth = {}) {
    return this.request('/api/auth/mfa/setup', {
      method: 'POST',
      body: JSON.stringify(mfaToken ? { mfa_token: mfaToken } : reauth),
    });
  }

  async confirmMfaSetup(code, mfaToken, reauth = {}) {
    const data = await this.request('/api/auth/mfa/setup/confirm', {
      method: 'POST',
      body: JSON.stringify(mfaToken ? { code, mfa_token: mfaToken } : { password: reauth.password, code }),
      allowInvalidMfaCode: true,
    });
    if (data.token) this.setToken(data.token);
    return data;
  }

  // WhatsApp codes as a two-step method: give the number (a code is sent to
  // it), then confirm the code. From login pass mfaToken; from Settings pass
  // reauth ({ password } plus the current code when two-step is on).
  async startWhatsappSetup(phone, mfaToken, reauth = {}) {
    return this.request('/api/auth/mfa/whatsapp/setup', { method: 'POST', body: JSON.stringify(mfaToken ? { mfa_token: mfaToken, phone } : { ...reauth, phone }) });
  }

  async confirmWhatsappSetup(code, mfaToken, reauth = {}) {
    const data = await this.request('/api/auth/mfa/whatsapp/setup/confirm', {
      method: 'POST',
      body: JSON.stringify(mfaToken ? { code, mfa_token: mfaToken } : { password: reauth.password, code }),
      allowInvalidMfaCode: true,
    });
    if (data.token) this.setToken(data.token);
    return data;
  }

  // Sends the sign-in code by WhatsApp during the second login step.
  async sendMfaWhatsapp(mfaToken) {
    return this.request('/api/auth/mfa/whatsapp/send', { method: 'POST', body: JSON.stringify({ mfa_token: mfaToken }) });
  }

  // A code for confirming a security change while signed in ('email' | 'whatsapp').
  async sendReauthCode(channel) {
    return this.request(`/api/auth/mfa/reauth/${channel}/send`, { method: 'POST', body: '{}' });
  }

  // "Confirm it's you" once ({ password } plus the current code when two-step
  // is on). For a few minutes the two-step changes need no password.
  async confirmStepUp(proof) {
    return this.request('/api/auth/mfa/step-up', { method: 'POST', body: JSON.stringify(proof) });
  }

  // What a started two-step setup still waits for, after a page reload: the
  // same authenticator key, or how long the code already sent still works.
  // Creates and sends nothing.
  async resumeMfaSetup(method) {
    return this.request('/api/auth/mfa/setup/resume', { method: 'POST', body: JSON.stringify({ method }) });
  }

  // Turns two-step verification off (every method).
  async disableAllMfa() {
    return this.request('/api/auth/mfa/disable-all', { method: 'POST', body: '{}' });
  }

  async disableMfaMethod(method, reauth) {
    return this.request('/api/auth/mfa/disable', { method: 'POST', body: JSON.stringify({ ...reauth, method }) });
  }

  async regenerateRecoveryCodes(reauth) {
    return this.request('/api/auth/mfa/recovery-codes', { method: 'POST', body: JSON.stringify(reauth) });
  }

  async setDefaultMfaMethod(method) {
    return this.request('/api/auth/mfa/default', { method: 'POST', body: JSON.stringify({ method }) });
  }

  async getMe() {
    return this.request('/api/auth/me');
  }

  // The server revokes every other session and returns a fresh token for this one.
  async changePassword(current, newPassword) {
    const data = await this.request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current, newPassword }),
    });
    if (data.token) this.setToken(data.token);
    markPasswordChange(false);
    return data;
  }

  // Revokes every session, including this one: the caller must sign in again.
  async logoutAll() {
    const data = await this.request('/api/auth/logout-all', { method: 'POST' });
    this.clearToken();
    return data;
  }

  // ─── WORKSPACE (tenant from the session, never from the browser) ───
  async getTenant() {
    return this.request('/api/tenant');
  }

  // ─── DEVELOPER (Messaging API keys, delivery log, usage; Owners) ───
  // Full '/api/...' paths: '/api-keys' alone would skip the '/api' prefix.
  async getApiKeys() {
    return this.request('/api/api-keys');
  }

  // { name, rate_limit_per_minute } -> { key (shown once), api_key, message }
  async createApiKey(body) {
    return this.post('/api/api-keys', body);
  }

  async revokeApiKey(id) {
    return this.delete(`/api/api-keys/${encodeURIComponent(id)}`);
  }

  // query from developerPolicy.logQuery -> { messages, page, limit, total, next_before }
  async getApiMessages(query = '') {
    return this.request(`/api/api-keys/messages${query}`);
  }

  async getApiUsage() {
    return this.request('/api/api-keys/usage');
  }

  // { alerts: { threshold_80, threshold_100, email, whatsapp }, whatsapp_available }
  async getApiAlerts() {
    return this.request('/api/api-keys/alerts');
  }

  async saveApiAlerts(body) {
    return this.put('/api/api-keys/alerts', body);
  }

  // ─── TEAM (Settings > Team; the workspace comes from the session) ───
  // { users, invitations, seats: { used, limit }, can_manage }
  async getTeam() {
    return this.request('/api/team/users');
  }

  // { name, email, phone, role, method: 'password' | 'invite', password? }
  async addTeamMember(body) {
    return this.request('/api/team/users', { method: 'POST', body: JSON.stringify(body) });
  }

  async updateTeamMember(id, changes) {
    return this.request(`/api/team/users/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
  }

  async resetTeamMemberPassword(id, password) {
    return this.request(`/api/team/users/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ password }) });
  }

  async setTeamMemberActive(id, active) {
    return this.request(`/api/team/users/${id}/${active ? 'reactivate' : 'deactivate'}`, { method: 'POST' });
  }

  async signOutTeamMember(id) {
    return this.request(`/api/team/users/${id}/revoke-sessions`, { method: 'POST' });
  }

  async removeTeamMember(id) {
    return this.request(`/api/team/users/${id}`, { method: 'DELETE' });
  }

  async resendInvitation(id) {
    return this.request(`/api/team/invitations/${id}/resend`, { method: 'POST' });
  }

  async cancelInvitation(id) {
    return this.request(`/api/team/invitations/${id}`, { method: 'DELETE' });
  }

  async updateTenantSettings(settings) {
    return this.request('/api/tenant/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
  }

  // Settings > Activity (owner/admin): { user_id, group, from, to, page, limit }.
  async getActivity(filters = {}) {
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== '')).toString();
    return this.request(`/api/activity${query ? `?${query}` : ''}`);
  }

  // ─── BILLING (plan, wallet, Razorpay; tenant from the session) ───
  async getBillingPlans() {
    return this.request('/api/billing/plans');
  }

  async getBillingSummary() {
    return this.request('/api/billing/summary');
  }

  async getWalletLedger(limit = 50) {
    return this.request(`/api/billing/wallet/ledger?limit=${encodeURIComponent(limit)}`);
  }

  // { purpose: 'subscription', plan_code } or { purpose: 'wallet_topup', amount_inr }
  async createBillingOrder(order) {
    return this.request('/api/billing/orders', { method: 'POST', body: JSON.stringify(order) });
  }

  async verifyBillingPayment(result) {
    return this.request('/api/billing/orders/verify', { method: 'POST', body: JSON.stringify(result) });
  }

  async buyBillingExtra(kind, quantity = 1) {
    return this.request('/api/billing/extras', { method: 'POST', body: JSON.stringify({ kind, quantity }) });
  }

  async cancelSubscription() {
    return this.request('/api/billing/subscription/cancel', { method: 'POST' });
  }

  // ─── LEADS ──────────────────────────────
  async getLeads(filters = {}) {
    const params = new URLSearchParams({
      limit: filters.limit || 100,
      offset: filters.offset || 0,
      ...(filters.status && { status: filters.status }),
      ...(filters.brand && { brand: filters.brand }),
      ...(filters.search && { search: filters.search }),
      ...(filters.source && { source: filters.source }),
      ...(filters.assignedTo && { assigned_to: filters.assignedTo }),
      ...(filters.campaignName && { campaign_name: filters.campaignName }),
      ...(filters.adName && { ad_name: filters.adName }),
      ...(filters.metaPageId && { meta_page_id: filters.metaPageId }),
      ...(filters.from && { from: filters.from }),
      ...(filters.to && { to: filters.to }),
      ...(filters.tagId && { tag_id: filters.tagId }),
    });
    return this.request(`/api/leads?${params}`);
  }

  // Leads page: lead counts per source (whatsapp, whatsapp_ad, import, manual, facebook).
  async getLeadSourceSummary() {
    return this.request('/api/leads/source-summary');
  }

  async getFacebookLeadFilterOptions() {
    return this.request('/api/leads/facebook-filter-options');
  }

  // { ids, action: 'assign', assigned_to } or { ids, action: 'status', status }
  async bulkUpdateLeads(body) {
    return this.request('/api/leads/bulk', { method: 'POST', body: JSON.stringify(body) });
  }

  async assignTag(leadId, tagId) {
    return this.request(`/api/leads/${leadId}/tags`, {
      method: 'POST',
      body: JSON.stringify({ tagId })
    });
  }

  async removeTag(leadId, tagId) {
    return this.request(`/api/leads/${leadId}/tags/${tagId}`, { method: 'DELETE' });
  }

  async getLead(id) {
    return this.request(`/api/leads/${id}`);
  }

  async createLeadExport(options) {
    return this.request('/api/leads/exports', {
      method: 'POST',
      body: JSON.stringify(options),
    });
  }

  async getLeadExport(id) {
    return this.request(`/api/leads/exports/${id}`);
  }

  async downloadLeadExport(id) {
    const token = localStorage.getItem('leados_token');
    const response = await safeFetch(`${API_URL}/api/leads/exports/${id}/download`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw await errorFromResponse(response, 'download');
    return response.blob();
  }

  async createLead(leadData) {
    return this.request('/api/leads', {
      method: 'POST',
      body: JSON.stringify(leadData),
    });
  }

  async updateLead(id, updates) {
    return this.request(`/api/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  }

  // Notes on a lead (newest first) and its activity timeline (Leads page).
  async getLeadNotes(id) {
    return this.request(`/api/leads/${id}/notes`);
  }

  async addLeadNote(id, note) {
    return this.request(`/api/leads/${id}/notes`, { method: 'POST', body: JSON.stringify({ note }) });
  }

  async deleteLeadNote(id, noteId) {
    return this.request(`/api/leads/${id}/notes/${noteId}`, { method: 'DELETE' });
  }

  async getLeadActivity(id) {
    return this.request(`/api/leads/${id}/activity`);
  }

  async deleteLead(id) {
    return this.request(`/api/leads/${id}`, {
      method: 'DELETE',
    });
  }

  async getUsers() {
    return this.request('/api/users');
  }

  async getSources() {
    return this.request('/api/leads/sources');
  }

  // ─── WHATSAPP ───────────────────────────
  async sendWhatsAppMessage(leadId, message, mediaUrl = null, msgType = 'text', replyToWaId = null, isForwarded = false) {
    return this.request('/api/whatsapp/send', {
      method: 'POST',
      body: JSON.stringify({ lead_id: leadId, message, media_url: mediaUrl, msg_type: msgType, reply_to_wa_id: replyToWaId, is_forwarded: isForwarded }),
    });
  }

  // ─── TEMPLATES ──────────────────────────
  async getTemplates() {
    return this.request('/api/templates');
  }

  async createTemplate(templateData) {
    return this.request('/api/templates', {
      method: 'POST',
      body: JSON.stringify(templateData),
    });
  }

  async submitTemplate(id) {
    return this.request(`/api/templates/${id}/submit`, {
      method: 'POST',
    });
  }

  async syncTemplate(id) {
    return this.request(`/api/templates/${id}/sync`, {
      method: 'GET',
    });
  }

  async syncAllTemplates(clientId = null) {
    return this.request('/api/templates/sync-all', {
      method: 'POST',
      body: JSON.stringify({ client_id: clientId })
    });
  }

  async updateTemplateScopes(templateIds, templateScope) {
    return this.request('/api/templates/bulk-scope', {
      method: 'POST',
      body: JSON.stringify({ template_ids: templateIds, template_scope: templateScope })
    });
  }

  async updateTemplate(id, templateData) {
    return this.request(`/api/templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(templateData),
    });
  }

  async deleteTemplate(id) {
    return this.request(`/api/templates/${id}`, {
      method: 'DELETE',
    });
  }

  // ─── SUPPORT TICKETS ──────────────────────
  async getSupportTickets(page, limit) {
    return this.get(`/support/tickets?page=${page}&limit=${limit}`);
  }

  async getSupportTicket(id) {
    return this.get(`/support/tickets/${encodeURIComponent(id)}`);
  }

  // Multipart posts set their own content type, so they skip request().
  async postSupportForm(path, fields, files) {
    const response = await safeFetch(`${API_URL}/api/support${path}`, {
      method: 'POST',
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
      body: ticketForm(fields, files),
    });
    if (!response.ok) throw await errorFromResponse(response, 'support');
    return response.json();
  }

  async createSupportTicket(fields, files) {
    return this.postSupportForm('/tickets', fields, files);
  }

  async replySupportTicket(id, body, files) {
    return this.postSupportForm(`/tickets/${id}/messages`, { body }, files);
  }

  // Getnera AI: the last messages in, the answer text out.
  async askAssistant(messages) {
    return (await this.post('/assistant/ask', { messages })).reply;
  }

  // The signed-in person's own WhatsApp number for ticket updates: { phone, enabled }.
  async getSupportPhone() {
    return this.get('/support/phone');
  }

  async saveSupportPhone(phone) {
    return this.post('/support/phone', { phone });
  }

  // Support chatbot: each call answers { session }.
  async getSupportChat() {
    return this.get('/support/chat');
  }

  async sendSupportChat(sessionId, body, team) {
    return this.post(`/support/chat${sessionId ? `/${sessionId}` : ''}/messages`, { body, team });
  }

  async rateSupportChat(sessionId, messageId, rating) {
    return this.post(`/support/chat/${sessionId}/rating`, { message_id: messageId, rating });
  }

  async handOffSupportChat(sessionId) {
    return this.post(`/support/chat/${sessionId}/handoff`, {});
  }

  // One step of the questions before a ticket (server/services/supportChat.js, intakeStep).
  async supportChatIntake(sessionId, step, files) {
    return this.postSupportForm(`/chat/${sessionId}/intake`, step, files);
  }

  async closeSupportChat(sessionId) {
    return this.post(`/support/chat/${sessionId}/close`, {});
  }

  async downloadSupportFile(ticketId, file) {
    const response = await safeFetch(`${API_URL}/api/support/tickets/${ticketId}/files/${file.id}`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (!response.ok) throw await errorFromResponse(response, 'support-file');
    const url = URL.createObjectURL(await response.blob());
    const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async uploadTemplateMedia(file, clientId) {
    const formData = new FormData();
    formData.append('file', file);
    if (clientId) {
      formData.append('client_id', clientId);
    }
    const headers = {};
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

    const res = await safeFetch(`${this.baseUrl}/api/templates/upload-media`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) throw await errorFromResponse(res, 'upload-media');
    return res.json();
  }


  // ─── SALESOS REPORTS ──────────────────────
  async getSalesOSReports() {
    // Fetch all SalesOS metrics concurrently
    const [revToday, revMonth, brandRev, sources, conv, pendingF, sla, ai] = await Promise.all([
      this.request('/api/reports/revenue-today'),
      this.request('/api/reports/revenue-month'),
      this.request('/api/reports/brand-revenue'),
      this.request('/api/reports/lead-sources'),
      this.request('/api/reports/conversion-rate'),
      this.request('/api/reports/followups-pending'),
      this.request('/api/reports/sla-breaches'),
      this.request('/api/reports/ai-performance')
    ]);
    return {
      revenueToday: revToday?.revenue || 0,
      revenueMonth: revMonth?.revenue || 0,
      brandRevenue: brandRev?.data || [],
      leadSources: sources?.sources || [],
      conversionRate: conv?.data || [],
      pendingFollowups: pendingF?.pending || 0,
      slaBreaches: sla?.breaches || 0,
      aiPerformance: ai?.avg_confidence || 0
    };
  }

  // ─── CAMPAIGNS ──────────────────────────
  async getInbox() {
    return this.request('/api/inbox');
  }

  async getMessages(leadId, limit = 20, offset = 0) {
    return this.request(`/api/leads/${leadId}/messages?limit=${limit}&offset=${offset}`);
  }

  async readConversation(leadId) {
    return this.request(`/api/conversations/${leadId}/read`, {
      method: 'PUT'
    });
  }

  async editMessage(id, content) {
    return this.request(`/api/messages/${id}/edit`, {
      method: 'PUT',
      body: JSON.stringify({ content })
    });
  }

  async deleteMessage(id) {
    return this.request(`/api/messages/${id}/delete`, {
      method: 'PUT'
    });
  }

  async pinMessage(id, durationHours) {
    return this.request(`/api/messages/${id}/pin`, {
      method: 'PUT',
      body: JSON.stringify({ duration: durationHours })
    });
  }

  async unpinMessage(id) {
    return this.request(`/api/messages/${id}/pin`, {
      method: 'PUT',
      body: JSON.stringify({ unpin: true })
    });
  }

  async toggleStarMessage(id, isStarred) {
    return this.request(`/api/messages/${id}/star`, {
      method: 'PUT',
      body: JSON.stringify({ is_starred: isStarred })
    });
  }

  async reactToMessage(id, emoji, action = 'add') {
    return this.request(`/api/messages/${id}/react`, {
      method: 'PUT',
      body: JSON.stringify({ emoji, action })
    });
  }

  async uploadMedia(formData, onProgress) {
    const token = localStorage.getItem('leados_token');
    if (!token) throw toApiError({ status: 401, data: {} });
    
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_URL}/api/messages/upload`);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      if (onProgress && xhr.upload) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const percentComplete = Math.round((event.loaded / event.total) * 100);
            onProgress(percentComplete);
          }
        };
      }

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch (e) {
            resolve(xhr.responseText);
          }
        } else {
          let errorData = null;
          try { errorData = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
          logApiError('/api/messages/upload', xhr.status, errorData ?? xhr.responseText);
          reject(errorData
            ? toApiError({ status: xhr.status, data: errorData })
            : toApiError({ status: xhr.status, kind: 'invalid', raw: xhr.responseText }));
        }
      };

      xhr.onerror = () => reject(toApiError({ kind: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'network' }));
      xhr.send(formData);
    });
  }

  // ─── CAMPAIGNS ──────────────────────────
  async getCampaigns() {
    return this.request('/api/campaigns');
  }

  async getCampaignTags() {
    return this.request('/api/campaigns/tags');
  }

  async previewCampaign(payload) {
    return this.request('/api/campaigns/preview', { method: 'POST', body: JSON.stringify(payload) });
  }

  // ─── NOTICES (customer alerts) ──────────────────────────
  async getNotices() {
    return this.request('/api/notices');
  }

  async markNoticeRead(id) {
    return this.request(`/api/notices/${id}/read`, { method: 'POST' });
  }

  async markAllNoticesRead() {
    return this.request('/api/notices/read-all', { method: 'POST' });
  }

  async createCampaign(campaignData) {
    return this.request('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify(campaignData),
    });
  }

  async deleteCampaign(id) {
    return this.request(`/api/campaigns/${id}`, {
      method: 'DELETE',
    });
  }

  async retryCampaign(id) {
    return this.request(`/api/campaigns/${id}/retry`, {
      method: 'POST',
    });
  }

  async executeCampaign(id) {
    return this.request(`/api/campaigns/execute`, {
      method: 'POST',
      body: JSON.stringify({ campaign_id: id }),
    });
  }

  async getCampaignLogs(id) {
    return this.request(`/api/campaigns/${id}/logs`);
  }

  // ─── CLIENTS (Brands) ───────────────────
  async getClients() {
    return this.request('/api/clients');
  }

  async createClient(clientData) {
    return this.request('/api/clients', {
      method: 'POST',
      body: JSON.stringify(clientData),
    });
  }

  async getClient(id) {
    return this.request(`/api/clients/${id}`);
  }

  async updateClient(id, clientData) {
    return this.request(`/api/clients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(clientData),
    });
  }

  async deleteClient(id) {
    return this.request(`/api/clients/${id}`, {
      method: 'DELETE',
    });
  }

  async setupClientWhatsApp(id) {
    return this.request(`/api/clients/${id}/whatsapp-setup`, {
      method: 'POST'
    });
  }

  async uploadClientMetaLogo(id, file) {
    const formData = new FormData();
    formData.append('logo', file);
    const response = await safeFetch(`${API_URL}/api/clients/${id}/meta-profile-logo`, {
      method: 'POST',
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
      body: formData,
    });
    if (!response.ok) throw await errorFromResponse(response, 'meta-profile-logo');
    return response.json().catch(() => ({}));
  }

  async getMetaEmbeddedSignupConfig() {
    return this.request('/api/meta/embedded-signup/config');
  }

  async completeMetaEmbeddedSignup(id, data) {
    return this.request(`/api/clients/${id}/meta-embedded-signup/complete`, {
      method: 'POST', body: JSON.stringify(data)
    });
  }


  async importLeads(formData, forceStatus = null) {
    const token = localStorage.getItem('leados_token');
    if (!token) throw toApiError({ status: 401, data: {} });
    
    if (forceStatus) {
      formData.append('force_status', forceStatus);
    }
    
    // FormData requires a direct fetch because our this.request stringifies the body
    // if the body is an object, and FormData shouldn't be stringified, nor should the
    // Content-Type be set to application/json (browser sets it to multipart/form-data with boundary)
    const response = await safeFetch(`${API_URL}/api/leads/import`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      },
      body: formData
    });

    if (!response.ok) throw await errorFromResponse(response, 'upload');

    return response.json();
  }

  // ─── PAYMENTS ───────────────────────────
  async createPaymentLink(leadId, amount, description) {
    return this.request('/api/payments/create-link', {
      method: 'POST',
      body: JSON.stringify({ lead_id: leadId, amount, description }),
    });
  }

  async getPayments(filters = {}) {
    const params = new URLSearchParams({
      ...(filters.leadId && { lead_id: filters.leadId }),
    });
    return this.request(`/api/payments?${params}`);
  }

  // ─── AI BRAIN ───────────────────────────
  async getBrainDocs(clientId) {
    const params = new URLSearchParams({
      ...(clientId && { client_id: clientId }),
    });
    return this.request(`/api/brain?${params}`);
  }

  async saveBrainDoc(clientId, docType, content) {
    return this.request('/api/brain', {
      method: 'POST',
      body: JSON.stringify({ client_id: clientId, doc_type: docType, content }),
    });
  }

  async getDashboardStats(params = {}) {
    const cleanParams = {};
    Object.keys(params).forEach(key => {
      if (params[key] !== undefined && params[key] !== null) {
        cleanParams[key] = params[key];
      }
    });
    const query = new URLSearchParams(cleanParams).toString();
    return this.request(`/api/reports/summary${query ? '?' + query : ''}`);
  }

  async getFounderDashboard() {
    return this.request('/api/reports/founder-dashboard');
  }

  // ─── ALLIANCE OS ────────────────────────
  async uploadAllianceCSV(formData) {
    const token = localStorage.getItem('leados_token');
    if (!token) throw toApiError({ status: 401, data: {} });
    const response = await safeFetch(`${API_URL}/api/alliance/prospects/import`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
      body: formData
    });
    if (!response.ok) throw await errorFromResponse(response, 'upload');
    return response.json();
  }

  async getAllianceProspects(params = {}) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
    ).toString();
    return this.request(`/api/alliance/prospects${query ? `?${query}` : ''}`);
  }

  async exportAllianceProspects(params = {}) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
    ).toString();
    const url = `/api/alliance/prospects/export${query ? `?${query}` : ''}`;
    
    const response = await safeFetch(`${API_URL}${url}`, {
      headers: {
        'Authorization': this.token ? `Bearer ${this.token}` : '',
      }
    });

    if (!response.ok) throw await errorFromResponse(response, 'export');

    const blob = await response.blob();
    const downloadUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    // Extract filename from Content-Disposition header if available
    const disposition = response.headers.get('Content-Disposition');
    let filename = 'Prospects_Export.xlsx';
    if (disposition && disposition.indexOf('filename=') !== -1) {
      const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
      const matches = filenameRegex.exec(disposition);
      if (matches != null && matches[1]) { 
        filename = matches[1].replace(/['"]/g, '');
      }
    }
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(downloadUrl);
  }

  /** Saves a CSV of the workspace's own data as `name`. */
  async downloadCsv(path, name) {
    const response = await safeFetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${localStorage.getItem('leados_token')}` } });
    if (!response.ok) throw await errorFromResponse(response, 'export');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await response.blob());
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async exportSalesTasks(ids) {
    const response = await safeFetch(`${API_URL}/api/sales-tasks/export`, {
      method: 'POST',
      headers: {
        'Authorization': this.token ? `Bearer ${this.token}` : '',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ ids })
    });

    if (!response.ok) throw await errorFromResponse(response, 'export');

    const blob = await response.blob();
    const downloadUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    const disposition = response.headers.get('Content-Disposition');
    let filename = 'Sales_Tasks_Export.xlsx';
    if (disposition && disposition.indexOf('filename=') !== -1) {
      const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
      const matches = filenameRegex.exec(disposition);
      if (matches != null && matches[1]) { filename = matches[1].replace(/['"]/g, ''); }
    }
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(downloadUrl);
  }

  async getAllianceAnalytics() {
    return this.request(`/api/alliance/analytics?_=${Date.now()}`);
  }

  async getAllianceBulkSendLimits() {
    return this.request('/api/alliance/bulk-send-limits');
  }

  async updateAllianceBulkSendLimit(channel, payload) {
    return this.request(`/api/alliance/bulk-send-limits/${encodeURIComponent(channel)}`, { method: 'PUT', body: JSON.stringify(payload) });
  }

  async createAllianceProspect(prospect) {
    return this.request('/api/alliance/prospects', {
      method: 'POST',
      body: JSON.stringify(prospect),
    });
  }

  async updateAllianceProspect(id, updates) {
    return this.request(`/api/alliance/prospects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  }

  async deleteAllianceProspect(id) {
    return this.request(`/api/alliance/prospects/${id}`, { method: 'DELETE' });
  }

  async bulkDeleteAllianceProspects(ids) {
    return this.request('/api/alliance/prospects/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  }

  async assignProspectTag(prospectId, tagId) {
    return this.request(`/api/alliance/prospects/${prospectId}/tags`, {
      method: 'POST',
      body: JSON.stringify({ tagId }),
    });
  }

  async removeProspectTag(prospectId, tagId) {
    return this.request(`/api/alliance/prospects/${prospectId}/tags/${tagId}`, {
      method: 'DELETE',
    });
  }

  async repairAllianceProspectNames() {
    return this.request('/api/alliance/prospects/repair-imported-names', { method: 'POST' });
  }

  async getAllianceAudiences() {
    return this.request('/api/alliance/audiences');
  }

  async downloadAllianceAudienceTemplate(code) {
    const token = localStorage.getItem('leados_token');
    const response = await safeFetch(`${API_URL}/api/alliance/audiences/${encodeURIComponent(code)}/template`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) throw await errorFromResponse(response, 'download');
    return response.blob();
  }

  async getAllianceAudienceTemplatePreview(code) {
    return this.request(`/api/alliance/audiences/${encodeURIComponent(code)}/template-preview`);
  }

  async createAllianceAudience(payload) {
    return this.request('/api/alliance/audiences', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getAllianceCampaigns(params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value != null));
    return this.request(`/api/alliance/campaigns${query.toString() ? `?${query}` : ''}`);
  }

  async getAllianceEmailCampaignDetail(id, params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value != null)).toString();
    return this.request(`/api/alliance/campaigns/${id}/detail${query ? `?${query}` : ''}`);
  }

  async updateAllianceAudience(code, payload) {
    return this.request(`/api/alliance/audiences/${encodeURIComponent(code)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteAllianceAudience(code) {
    return this.request(`/api/alliance/audiences/${encodeURIComponent(code)}`, { method: 'DELETE' });
  }

  async getAllianceCampaign(id) {
    return this.request(`/api/alliance/campaigns/${id}`);
  }

  async startAllianceCampaign(id, payload = {}) {
    return this.request(`/api/alliance/campaigns/${id}/start`, { method: 'POST', body: JSON.stringify(payload) });
  }

  async pauseAllianceCampaign(id) {
    return this.request(`/api/alliance/campaigns/${id}/pause`, { method: 'POST' });
  }

  async retryFailedAllianceCampaignEmails(id) {
    return this.request(`/api/alliance/campaigns/${id}/retry-failed`, { method: 'POST' });
  }

  async stopAllianceCampaign(id) {
    return this.request(`/api/alliance/campaigns/${id}/stop`, { method: 'POST' });
  }

  async deleteAllianceCampaign(id) {
    return this.request(`/api/alliance/campaigns/${id}`, { method: 'DELETE' });
  }

  async sendAllianceCampaignTest(id, payload) {
    return this.request(`/api/alliance/campaigns/${id}/test-email`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getAllianceEmailReplies(params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value != null));
    return this.request(`/api/alliance/replies${query.toString() ? `?${query}` : ''}`);
  }

  async getAllianceEmailConversation(prospectId) {
    return this.request(`/api/alliance/reply-conversations/${prospectId}`);
  }

  async getAllianceWhatsAppProspects(params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value != null));
    return this.request(`/api/alliance/whatsapp-campaigns/prospects?${query}`);
  }

  async getAllianceWhatsAppCampaigns() {
    return this.request('/api/alliance/whatsapp-campaigns');
  }

  async getAllianceWhatsAppCampaignDetail(id, params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value != null));
    return this.request(`/api/alliance/whatsapp-campaigns/${id}${query.toString() ? `?${query}` : ''}`);
  }

  async updateAllianceWhatsAppFailedLeadReshare(campaignId, recipientIds, reshareStatus) {
    return this.request(`/api/alliance/whatsapp-campaigns/${campaignId}/failed-leads/reshare`, {
      method: 'POST',
      body: JSON.stringify({ recipient_ids: recipientIds, reshare_status: reshareStatus }),
    });
  }

  async retryAllianceWhatsAppFailedLeads(campaignId, recipientIds) {
    return this.request(`/api/alliance/whatsapp-campaigns/${campaignId}/retry-failed`, {
      method: 'POST',
      body: JSON.stringify({ recipient_ids: recipientIds }),
    });
  }

  async createAllianceWhatsAppCampaign(payload) {
    return this.request('/api/alliance/whatsapp-campaigns', { method: 'POST', body: JSON.stringify(payload) });
  }

  async testAllianceWhatsAppCampaign(payload) {
    return this.request('/api/alliance/whatsapp-campaigns/test', { method: 'POST', body: JSON.stringify(payload) });
  }

  async pauseAllianceWhatsAppCampaign(id) {
    return this.request(`/api/alliance/whatsapp-campaigns/${id}/pause`, { method: 'POST' });
  }

  async resumeAllianceWhatsAppCampaign(id) {
    return this.request(`/api/alliance/whatsapp-campaigns/${id}/resume`, { method: 'POST' });
  }

  async stopAllianceWhatsAppCampaign(id) {
    return this.request(`/api/alliance/whatsapp-campaigns/${id}/stop`, { method: 'POST' });
  }

  async deleteAllianceWhatsAppCampaign(id) {
    return this.request(`/api/alliance/whatsapp-campaigns/${id}`, { method: 'DELETE' });
  }

  async getAllianceBrainBrands() {
    return this.request('/api/alliance/brain/brands');
  }

  async extractAllianceBrainBrand(text) {
    return this.request('/api/alliance/brain/brands/extract', { method: 'POST', body: JSON.stringify({ text }) });
  }

  async createAllianceBrainBrand(payload) {
    return this.request('/api/alliance/brain/brands', { method: 'POST', body: JSON.stringify(payload) });
  }

  async updateAllianceBrainBrand(id, payload) {
    return this.request(`/api/alliance/brain/brands/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  }

  async deleteAllianceBrainBrand(id) {
    return this.request(`/api/alliance/brain/brands/${id}`, { method: 'DELETE' });
  }

  async getAllianceBrainOfferings(brandId) {
    return this.request(`/api/alliance/brain/brands/${brandId}/offerings`);
  }

  async createAllianceBrainOffering(payload) {
    return this.request('/api/alliance/brain/offerings', { method: 'POST', body: JSON.stringify(payload) });
  }

  async importAllianceBrainOfferingsBulk(payload) {
    return this.request('/api/alliance/brain/offerings/import-bulk', { method: 'POST', body: JSON.stringify(payload) });
  }

  async updateAllianceBrainOffering(id, payload) {
    return this.request(`/api/alliance/brain/offerings/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  }

  async deleteAllianceBrainOffering(id) {
    return this.request(`/api/alliance/brain/offerings/${id}`, { method: 'DELETE' });
  }

  async getAllianceBrainFaqs(offeringId) {
    return this.request(`/api/alliance/brain/offerings/${offeringId}/faqs`);
  }

  async createAllianceBrainFaq(offeringId, payload) {
    return this.request(`/api/alliance/brain/offerings/${offeringId}/faqs`, { method: 'POST', body: JSON.stringify(payload) });
  }

  async updateAllianceBrainFaq(id, payload) {
    return this.request(`/api/alliance/brain/faqs/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  }

  async deleteAllianceBrainFaq(id) {
    return this.request(`/api/alliance/brain/faqs/${id}`, { method: 'DELETE' });
  }

  async getAlliancePromptRules() {
    return this.request('/api/alliance/prompt-rules');
  }

  async extractAlliancePromptRule(text) {
    return this.request('/api/alliance/prompt-rules/extract', { method: 'POST', body: JSON.stringify({ text }) });
  }

  async createAlliancePromptRule(payload) {
    return this.request('/api/alliance/prompt-rules', { method: 'POST', body: JSON.stringify(payload) });
  }

  async updateAlliancePromptRule(id, payload) {
    return this.request(`/api/alliance/prompt-rules/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  }

  async deleteAlliancePromptRule(id) {
    return this.request(`/api/alliance/prompt-rules/${id}`, { method: 'DELETE' });
  }

  async sendAllianceEmailReply(id, body) {
    return this.request(`/api/alliance/replies/${id}/send`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  }

  async suggestAllianceEmailReply(id) {
    return this.request(`/api/alliance/replies/${id}/suggest`, { method: 'POST' });
  }

  async getAllianceEmailSettings() {
    return this.request('/api/alliance/email-settings');
  }

  async getAllianceNumberHealth() {
    return this.request('/api/alliance/number-health');
  }

  async saveAllianceEmailSettings(settings) {
    return this.request('/api/alliance/email-settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  }

  async verifyAllianceEmailSettings() {
    return this.request('/api/alliance/email-settings/verify', { method: 'POST' });
  }

  async getAllianceCampaignBuilderOptions(params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)).toString();
    return this.request(`/api/alliance/campaign-builder/options${query ? `?${query}` : ''}`);
  }

  async getAllianceCampaignProspects(params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)).toString();
    return this.request(`/api/alliance/campaign-builder/prospects${query ? `?${query}` : ''}`);
  }

  async getAllianceCampaignTemplates(audience) {
    return this.request(`/api/alliance/campaign-builder/templates?audience=${encodeURIComponent(audience)}`);
  }

  async saveAllianceCampaignTemplate(touchNo, payload) {
    return this.request(`/api/alliance/campaign-builder/templates/${touchNo}`, {
      method: 'PUT', body: JSON.stringify(payload)
    });
  }

  async createAllianceCampaignTemplate(audience) {
    return this.request('/api/alliance/campaign-builder/templates', {
      method: 'POST', body: JSON.stringify({ audience })
    });
  }

  async deleteAllianceCampaignTemplate(touchNo, audience) {
    return this.request(`/api/alliance/campaign-builder/templates/${touchNo}?audience=${encodeURIComponent(audience)}`, { method: 'DELETE' });
  }

  async suggestAllianceCampaignTemplates(payload) {
    return this.request('/api/alliance/campaign-builder/ai-suggestion', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async createAllianceEmailCampaign(payload) {
    return this.request('/api/alliance/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getPipeline(type = 'college') {
    return this.request(`/api/pipeline?type=${type}`);
  }

  async analyzeBatch(orgIds) {
    return this.request('/api/analyze/batch', {
      method: 'POST',
      body: JSON.stringify({ orgIds })
    });
  }

  async getKnowledgeBase() {
    return this.request('/api/knowledge');
  }

  async deleteKnowledgeDoc(id) {
    return this.request(`/api/knowledge/${id}`, { method: 'DELETE' });
  }

  async uploadKnowledgeDoc(formData) {
    const token = localStorage.getItem('leados_token');
    if (!token) throw toApiError({ status: 401, data: {} });
    const response = await safeFetch(`${API_URL}/api/knowledge/upload`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
      body: formData
    });
    if (!response.ok) throw await errorFromResponse(response, 'upload');
    return response.json();
  }

  async getAllianceInbox() {
    return this.request('/api/alliance-inbox');
  }

  async getAllianceLead(id) {
    return this.request(`/api/alliance-inbox/${id}`);
  }

  async sendAllianceMessage(orgId, message) {
    return this.request(`/api/alliance-inbox/${orgId}/send`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  // ─── CONTENT OS ─────────────────────────
  async getSocialAccounts() {
    return this.request('/api/content/social-accounts');
  }

  async getContentQueue(filters = {}) {
    const query = new URLSearchParams();
    if (filters.status) query.append('status', filters.status);
    if (filters.search) query.append('search', filters.search);
    if (filters.startDate) query.append('startDate', filters.startDate);
    if (filters.endDate) query.append('endDate', filters.endDate);
    
    return this.request(`/api/content?${query.toString()}`);
  }

  async getContentStats() {
    return this.request('/api/content/stats');
  }

  async updateContent(id, updates) {
    return this.request(`/api/content/${id}/edit`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  }

  async approveContent(id, body = {}) {
    return this.request(`/api/content/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async scheduleContent(id, scheduledAt) {
    return this.request(`/api/content/${id}/schedule`, {
      method: 'POST',
      body: JSON.stringify({ scheduled_at: scheduledAt }),
    });
  }

  async publishContent(id) {
    return this.request(`/api/content/${id}/publish`, {
      method: 'POST',
    });
  }

  async rejectContent(id, reason) {
    return this.request(`/api/content/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ rejection_reason: reason })
    });
  }

  async deletePostFromPlatforms(id) {
    return this.request(`/api/content/${id}`, { method: 'DELETE' });
  }

  // ── Thumbnail Brain Studio ───────────────────────────────────────────────
  getThumbnailBrainConfig()            { return this.get('/content-os/thumb-brain/config'); }
  saveThumbnailBrainConfig(config, versionName) { return this.post('/content-os/thumb-brain/config', { config, version_name: versionName }); }
  getThumbnailBrainVersions()          { return this.get('/content-os/thumb-brain/versions'); }
  activateThumbnailBrainVersion(id)    { return this.post(`/content-os/thumb-brain/versions/${id}/activate`, {}); }
  deleteThumbnailBrainVersion(id)      { return this.request(`/api/content-os/thumb-brain/versions/${id}`, { method: 'DELETE' }); }
  getThumbnailBrainSocialPlatforms()              { return this.get('/content-os/thumb-brain/social-platforms'); }
  saveThumbnailBrainPlatformOverride(slug, data)  { return this.put(`/content-os/thumb-brain/social-platforms/${slug}`, data); }
  getThumbnailBrainPlatforms()         { return this.get('/content-os/thumb-brain/platforms'); }
  createThumbnailBrainPlatform(data)   { return this.post('/content-os/thumb-brain/platforms', data); }
  updateThumbnailBrainPlatform(id, d)  { return this.put(`/content-os/thumb-brain/platforms/${id}`, d); }
  deleteThumbnailBrainPlatform(id)     { return this.request(`/api/content-os/thumb-brain/platforms/${id}`, { method: 'DELETE' }); }
  getThumbnailBrainSocialBrandStyles()              { return this.get('/content-os/thumb-brain/social-brand-styles'); }
  saveThumbnailBrainBrandStyleOverride(slug, data)  { return this.put(`/content-os/thumb-brain/social-brand-styles/${slug}`, data); }
  getThumbnailBrainBrandStyles()       { return this.get('/content-os/thumb-brain/brand-styles'); }
  createThumbnailBrainBrandStyle(data) { return this.post('/content-os/thumb-brain/brand-styles', data); }
  updateThumbnailBrainBrandStyle(id,d) { return this.put(`/content-os/thumb-brain/brand-styles/${id}`, d); }
  deleteThumbnailBrainBrandStyle(id)   { return this.request(`/api/content-os/thumb-brain/brand-styles/${id}`, { method: 'DELETE' }); }
  getThumbnailBrainAnalytics()         { return this.get('/content-os/thumb-brain/analytics'); }
  recordThumbnailBrainAnalytics(data)  { return this.post('/content-os/thumb-brain/analytics', data); }

  async generateAIImage(prompt, aspectRatio = '1:1', style = 'Photorealistic', model = 'gemini-3.1-flash-image') {
    return this.post('/content/generate-ai-image', { prompt, aspectRatio, style, model });
  }

  async generatePoster(id, frameUrl, prompt = null, model = null, config = null, description = '') {
    return this.request(`/api/content/${id}/generate-poster`, {
      method: 'POST',
      body: JSON.stringify({
        frame_url: frameUrl,
        ...(prompt ? { prompt } : {}),
        ...(model ? { model } : {}),
        ...(config ? { config } : {}),
        ...(description ? { description } : {}),
      }),
    });
  }

  async generateThumbnailHeadline(id, caption, description) {
    return this.request(`/api/content/${id}/generate-thumbnail-headline`, {
      method: 'POST',
      body: JSON.stringify({ caption, description }),
    });
  }

  async uploadPosterOverlay(id, posterDataUrl) {
    return this.request(`/api/content/${id}/upload-poster-overlay`, {
      method: 'POST',
      body: JSON.stringify({ poster_data_url: posterDataUrl }),
    });
  }

  async generateThumbnails(id, context = '') {
    return this.request(`/api/content/${id}/generate-thumbnails`, {
      method: 'POST',
      body: JSON.stringify({ context }),
    });
  }

  async generateCaptions(brandName, videoUrl, platforms) {
    return this.request('/api/content/generate-captions', {
      method: 'POST',
      body: JSON.stringify({ brand_name: brandName, video_url: videoUrl, platforms }),
    });
  }

  async createBatchContent(items) {
    return this.request('/api/content/batch', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
  }

  async getFolderMonitors() {
    return this.request('/api/content/monitors', {
      method: 'GET',
    });
  }

  async upsertFolderMonitor(brandName, folderId) {
    return this.request('/api/content/monitors', {
      method: 'POST',
      body: JSON.stringify({ brand_name: brandName, folder_id: folderId }),
    });
  }

  async getAiCaptionSuggestions(id, tone = 'engaging', platform = null, contextInfo = '') {
    return this.request(`/api/content/${id}/suggest-captions`, {
      method: 'POST',
      body: JSON.stringify({ tone, platform, contextInfo })
    });
  }

  async getAiStorySuggestions(id, tone = 'engaging', contextInfo = '') {
    return this.request(`/api/content/${id}/suggest-stories`, {
      method: 'POST',
      body: JSON.stringify({ tone, contextInfo })
    });
  }

  // Workflow Logs
  async getWorkflowLogs() {
    return this.request('/api/workflows/logs', {
      method: 'GET'
    });
  }

  async deleteWorkflowLog(id) {
    return this.request(`/api/workflows/logs/${id}`, {
      method: 'DELETE'
    });
  }

  async getWorkflowTelemetry() {
    return this.request('/api/workflows/telemetry', {
      method: 'GET'
    });
  }
}

export const api = new LeadOSAPI();

export const allianceInboxApi = {
  getLeads(filters = {}) {
    const params = new URLSearchParams({
      limit: filters.limit || 20,
      offset: filters.offset || 0,
      ...(filters.search && { search: filters.search }),
    });
    return api.request(`/api/alliance-inbox/contacts?${params}`);
  },
  getLead(id) { return api.request(`/api/alliance-inbox/contacts/${id}`); },
  getMessages(id, limit = 100, offset = 0) { return api.request(`/api/alliance-inbox/contacts/${id}/messages?limit=${limit}&offset=${offset}`); },
  readConversation(id) { return api.request(`/api/alliance-inbox/conversations/${id}/read`, { method: 'PUT' }); },
  updateLead(id, updates) { return api.request(`/api/alliance-inbox/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(updates) }); },
  suggestReply(id) { return api.request(`/api/alliance-inbox/contacts/${id}/ai-suggestion`, { method: 'POST' }); },
  sendWhatsAppMessage(id, message, mediaUrl = null, msgType = 'text', replyToWaId = null, isForwarded = false, senderType = 'human', waMediaId = null) {
    return api.request(`/api/alliance-inbox/contacts/${id}/messages`, {
      method: 'POST', body: JSON.stringify({ message, mediaUrl, msgType, replyToMessageId: replyToWaId, isForwarded, senderType, waMediaId }),
    });
  },
  editMessage(id, content) { return api.request(`/api/alliance-inbox/messages/${id}/edit`, { method: 'PUT', body: JSON.stringify({ content }) }); },
  deleteMessage(id) { return api.request(`/api/alliance-inbox/messages/${id}/delete`, { method: 'PUT' }); },
  pinMessage(id, duration) { return api.request(`/api/alliance-inbox/messages/${id}/pin`, { method: 'PUT', body: JSON.stringify({ duration }) }); },
  unpinMessage(id) { return api.request(`/api/alliance-inbox/messages/${id}/pin`, { method: 'PUT', body: JSON.stringify({ unpin: true }) }); },
  toggleStarMessage(id, is_starred) { return api.request(`/api/alliance-inbox/messages/${id}/star`, { method: 'PUT', body: JSON.stringify({ is_starred }) }); },
  reactToMessage(id, emoji, action = 'add') { return api.request(`/api/alliance-inbox/messages/${id}/react`, { method: 'PUT', body: JSON.stringify({ emoji, action }) }); },
  getTags() { return api.request('/api/alliance-inbox/tags'); },
  createTag(name, color) { return api.request('/api/alliance-inbox/tags', { method: 'POST', body: JSON.stringify({ name, color }) }); },
  deleteTag(id) { return api.request(`/api/alliance-inbox/tags/${id}`, { method: 'DELETE' }); },
  assignTag(contactId, tagId) { return api.request(`/api/alliance-inbox/contacts/${contactId}/tags`, { method: 'POST', body: JSON.stringify({ tagId }) }); },
  removeTag(contactId, tagId) { return api.request(`/api/alliance-inbox/contacts/${contactId}/tags/${tagId}`, { method: 'DELETE' }); },
  put() { return Promise.resolve({ success: true }); },
  uploadMedia(formData, onProgress) {
    const token = localStorage.getItem('leados_token');
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_URL}/api/alliance-inbox/media/upload`);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      if (onProgress) xhr.upload.onprogress = (event) => event.lengthComputable && onProgress(Math.round((event.loaded / event.total) * 100));
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch { /* handled below */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(toApiError({ status: xhr.status, data }));
      };
      xhr.onerror = () => reject(toApiError({ kind: 'network' }));
      xhr.send(formData);
    });
  },
};
