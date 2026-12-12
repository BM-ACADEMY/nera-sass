import test from 'node:test';
import assert from 'node:assert/strict';
import { ENDPOINTS, ERRORS, API_BASE_URL, errorByCode, snippets, postmanCollection } from './apiDocs.js';

test('every error an endpoint lists is documented, codes are unique', () => {
  const codes = ERRORS.map((e) => e.code);
  assert.equal(new Set(codes).size, codes.length);
  for (const endpoint of ENDPOINTS) for (const code of endpoint.errors) assert.ok(errorByCode(code), code);
});

test('snippets carry the method, full URL and body for each language', () => {
  const send = ENDPOINTS.find((e) => e.id === 'send-otp');
  const s = snippets(send);
  assert.match(s.curl, /^curl -X POST "https:\/\/api\.getnera\.in\/api\/v1\/otp\/send"/);
  assert.ok(s.curl.includes('"to":"919876543210"'));
  assert.ok(s.node.includes("method: 'POST'") && s.node.includes('"template": "getnera_otp_code"'));
  assert.ok(s.php.includes("'to' => '919876543210'") && s.php.includes('CURLOPT_POST => true'));
  assert.ok(s.python.includes('requests.post(') && s.python.includes('json={'));
  const usage = snippets(ENDPOINTS.find((e) => e.id === 'usage'));
  assert.ok(!usage.curl.includes('-d ') && !usage.curl.trimEnd().endsWith('\\'));
  assert.ok(usage.python.includes('requests.get(') && !usage.python.includes('json='));
});

test('Postman collection is v2.1 with every endpoint and bearer auth from a variable', () => {
  const c = postmanCollection();
  assert.equal(c.info.schema, 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json');
  assert.equal(c.item.length, ENDPOINTS.length);
  assert.deepEqual(c.auth.bearer[0], { key: 'token', value: '{{api_key}}', type: 'string' });
  assert.equal(c.variable.find((v) => v.key === 'base_url').value, API_BASE_URL);
  const verify = c.item.find((i) => i.name === 'Verify OTP');
  assert.deepEqual(verify.request.url.path, ['otp', 'verify']);
  assert.deepEqual(JSON.parse(verify.request.body.raw), { request_id: 1042, to: '919876543210', code: '482913' });
  assert.ok(!c.item.find((i) => i.name === 'Usage').request.body);
});
