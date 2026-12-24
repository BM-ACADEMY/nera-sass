// Calls of the Campaigns page. Errors carry { message, status, code, summary }.
import axiosClient from '../../api/axiosClient';

const call = async (method, url, body, options) => {
  try {
    const { data } = await axiosClient.request({ method, url: `/admin${url}`, data: body, ...options });
    return data;
  } catch (err) {
    const { status = 0, data } = err.response || {};
    throw Object.assign(new Error(status ? data?.error || '' : 'Network error'), { status, code: data?.code, summary: data?.details?.summary });
  }
};
const MULTIPART = { headers: { 'Content-Type': 'multipart/form-data' } };
const formOf = (fields) => {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  return form;
};

const campaignsApi = {
  list: () => call('get', '/campaigns'),
  /** Templates, who can be targeted, the number and its limit, the own phone. */
  setup: () => call('get', '/campaigns/setup'),
  syncTemplates: () => call('get', '/templates/platform', undefined, { params: { refresh: 1 } }),
  searchContacts: (params) => call('get', '/campaigns/contacts', undefined, { params }),
  saveSelected: (ids) => call('post', '/campaigns/selected', { contact_ids: ids }),
  uploadList: ({ file, template, values, save }) => call('post', '/campaigns/lists', formOf({
    template_name: template?.name || '', template_language: template?.language || '', values: JSON.stringify(values), save: String(save), file,
  }), MULTIPART),
  uploadHeaderMedia: ({ file, format }) => call('post', '/inbox/template-media', formOf({ format, file }), MULTIPART),
  preview: (payload) => call('post', '/campaigns/preview', payload),
  create: (payload) => call('post', '/campaigns', payload),
  testSend: (payload) => call('post', '/campaigns/test-send', payload),
  testSendStatus: (id) => call('get', `/campaigns/test-send/${id}`),
  progress: (id) => call('get', `/campaigns/${id}/progress`),
  report: (id) => call('get', `/campaigns/${id}/report`),
  update: (id, changes) => call('patch', `/campaigns/${id}`, changes),
  cancel: (id) => call('post', `/campaigns/${id}/cancel`),
  retry: (id) => call('post', `/campaigns/${id}/retry`),
  retryFailed: (id, headerMediaId) => call('post', `/campaigns/${id}/retry-failed`, headerMediaId ? { header_media_id: headerMediaId } : {}),
  remove: (id) => call('delete', `/campaigns/${id}`),

  async downloadSample({ template, values }) {
    const blob = await call('get', '/campaigns/sample', undefined, {
      params: { template_name: template?.name, template_language: template?.language, values: JSON.stringify(values) }, responseType: 'blob',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'campaign_contacts_sample.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

export default campaignsApi;
