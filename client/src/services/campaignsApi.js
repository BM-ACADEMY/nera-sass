/**
 * Campaigns page calls that are not in api.js: audience counts, the number's
 * daily limit, the contact-list uploader, live progress, cancel and edit.
 * JSON calls go through api.request (same auth, data mode and 401 handling);
 * the upload and the sample download need FormData / a file, so they use fetch
 * with the same token.
 */
import { api, API_URL, onPlanLocked } from './api.js';

const authHeaders = () => {
  const token = api.token || localStorage.getItem('leados_token');
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    'x-data-mode': localStorage.getItem('leados_data_mode') || 'live',
  };
};

const failure = (status, data, fallback) => {
  const err = new Error(data?.error || fallback);
  err.status = status;
  err.code = data?.code;
  err.response = { data };
  return err;
};

export const campaignsApi = {
  audienceCounts(clientId) {
    return api.request(`/api/campaigns/audience-counts${clientId ? `?client_id=${encodeURIComponent(clientId)}` : ''}`);
  },
  sendingLimit(clientId) {
    return api.request(`/api/campaigns/sending-limit${clientId ? `?client_id=${encodeURIComponent(clientId)}` : ''}`);
  },
  progress(id) {
    return api.request(`/api/campaigns/${id}/progress`);
  },
  cancel(id) {
    return api.request(`/api/campaigns/${id}/cancel`, { method: 'POST' });
  },
  /** Starts a paused campaign again: { queued, opted_out }; 409 codes ask for more in the body. */
  resume(id, body) {
    return api.request(`/api/campaigns/${id}/resume`, { method: 'POST', body: JSON.stringify(body || {}) });
  },
  /** Sends the failed messages of a finished campaign again: { queued, waiting, opted_out }. */
  retryFailed(id, headerMediaId) {
    return api.request(`/api/campaigns/${id}/retry-failed`, { method: 'POST', body: JSON.stringify(headerMediaId ? { header_media_id: headerMediaId } : {}) });
  },
  /** One test message now: { test: { id, ok, error_code, error_message } }. */
  testSend(payload) {
    return api.request('/api/campaigns/test-send', { method: 'POST', body: JSON.stringify(payload) });
  },
  testSendStatus(id) {
    return api.request(`/api/campaigns/test-send/${id}`);
  },
  update(id, changes) {
    return api.request(`/api/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
  },

  /** Checks a CSV/XLSX list (save=false) or stores it as an audience (save=true). */
  async uploadList({ file, clientId, templateParameters, save = false }) {
    const form = new FormData();
    form.append('client_id', String(clientId));
    form.append('template_parameters', JSON.stringify(templateParameters || {}));
    form.append('save', save ? 'true' : 'false');
    form.append('file', file);
    let response;
    try {
      response = await fetch(`${API_URL}/api/campaigns/audience/upload`, { method: 'POST', headers: authHeaders(), body: form });
    } catch {
      throw failure(0, null, 'Could not reach the server. Check your internet connection and try again.');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) await onPlanLocked(response.status, data);
    if (!response.ok) throw failure(response.status, data, 'Could not process this list. Please try again.');
    return data;
  },

  /** Leads for the "Select leads" picker: { leads, total, page, page_size }. */
  searchLeads({ clientId, q = '', status = '', labelId = '', page = 1 }) {
    const params = new URLSearchParams({ client_id: String(clientId), page: String(page) });
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    if (labelId) params.set('label_id', String(labelId));
    return api.request(`/api/campaigns/audience/leads?${params}`);
  },
  /** Saves the picked leads as the audience: { batch_id, count }. */
  saveSelectedLeads({ clientId, leadIds }) {
    return api.request('/api/campaigns/audience/selected', { method: 'POST', body: JSON.stringify({ client_id: clientId, lead_ids: leadIds }) });
  },

  /** Uploads the header image/video/document of a template; returns { media_id }. */
  async uploadHeaderMedia({ file, clientId, format }) {
    const form = new FormData();
    form.append('client_id', String(clientId));
    form.append('format', String(format || ''));
    form.append('file', file);
    let response;
    try {
      response = await fetch(`${API_URL}/api/campaigns/header-media`, { method: 'POST', headers: authHeaders(), body: form });
    } catch {
      throw failure(0, null, 'Could not reach the server. Check your internet connection and try again.');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) await onPlanLocked(response.status, data);
    if (!response.ok) throw failure(response.status, data, 'Could not upload the file. Please try again.');
    return data;
  },

  /** Downloads the sample contact list for the chosen template. */
  async downloadSample(templateParameters) {
    const query = `mappings=${encodeURIComponent(JSON.stringify(templateParameters || {}))}`;
    const response = await fetch(`${API_URL}/api/campaigns/audience/sample?${query}`, { headers: authHeaders() });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      await onPlanLocked(response.status, data);
      throw failure(response.status, data, 'Could not download the sample file.');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'campaign_contacts_sample.xlsx';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
