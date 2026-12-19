const test = require('node:test');
const assert = require('node:assert');
const { campaignTemplatePayload } = require('../services/campaignTemplates');

const base = {
  template_name: 'team_campaign_test_image',
  template_body: 'Hi {{1}}',
  template_parameters: { body: { 1: { source: 'custom', value: 'Imran' } } },
};

test('image header template sends the uploaded media id in the header', () => {
  const payload = campaignTemplatePayload({ ...base, header_format: 'IMAGE', header_media_id: '987' });
  assert.deepStrictEqual(payload.components[0], { type: 'header', parameters: [{ type: 'image', image: { id: '987' } }] });
  assert.strictEqual(payload.components[1].type, 'body');
});

test('video and document headers use their own kind', () => {
  const video = campaignTemplatePayload({ ...base, header_format: 'VIDEO', header_media_id: '5' });
  assert.deepStrictEqual(video.components[0].parameters[0], { type: 'video', video: { id: '5' } });
  const doc = campaignTemplatePayload({ ...base, header_format: 'document', header_media_id: '6' });
  assert.deepStrictEqual(doc.components[0].parameters[0], { type: 'document', document: { id: '6' } });
});

test('text and no-header templates are unchanged', () => {
  const none = campaignTemplatePayload({ ...base, header_format: 'NONE' });
  assert.deepStrictEqual(none.components.map((c) => c.type), ['body']);
  const text = campaignTemplatePayload({ ...base, header_format: 'TEXT', template_header: 'Hello {{1}}', template_parameters: { ...base.template_parameters, header: { 1: { source: 'custom', value: 'X' } } } });
  assert.deepStrictEqual(text.components[0], { type: 'header', parameters: [{ type: 'text', text: 'X' }] });
});
