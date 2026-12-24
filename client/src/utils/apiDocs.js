/**
 * Content of the Messaging API docs page (/developer/docs): endpoints, error
 * codes, limits, code samples and the Postman collection. Pure data and
 * functions, no React, so it can be tested with node --test.
 *
 * Everything here mirrors the server: routes/publicApiV1.js,
 * services/messagingApiSend.js, services/messagingApiRules.js,
 * services/messagingApiGate.js, middleware/apiKeyAuth.js. Change both together.
 */

// The API is served by the Node server at api.getnera.in (deploy/README.md,
// deploy/nginx/getnera.conf); app.getnera.in only serves the panel's files.
export const API_BASE_URL = 'https://api.getnera.in/api/v1';

export const LIMITS = Object.freeze({
  otpDigits: 6,
  otpTtlSeconds: 300,
  otpMaxAttempts: 3,
  otpResendSeconds: 30,
  otpPerNumberPerDay: 5,
  notificationsPerNumberPerDay: 10,
  maxParameters: 10,
  maxParameterLength: 1024,
  defaultRatePerMinute: 60,
  maxRatePerMinute: 600,
  maxActiveKeys: 10,
});

export const SAMPLE_PHONE = '919876543210';

export const ENDPOINTS = [
  {
    id: 'send-otp',
    title: 'Send OTP',
    method: 'POST',
    path: '/otp/send',
    summary: `Sends a ${LIMITS.otpDigits}-digit one-time code on WhatsApp with an approved AUTHENTICATION template. Getnera makes the code, sends it and keeps only a hash. Keep the request_id to verify it.`,
    body: { to: SAMPLE_PHONE, template: 'getnera_otp_code' },
    fields: [
      ['to', 'string', 'Yes', 'Full number with country code, digits only (spaces, +, - and brackets are removed). Indian numbers only, for example 919876543210.'],
      ['template', 'string', 'Yes', 'Name of an approved AUTHENTICATION template on your sending number (lowercase letters, digits, underscores). The code fills the body and the copy-code button.'],
      ['language', 'string', 'No', 'Template language code, for example en. Leave out to use the template that matches the name.'],
      ['phone_number_id', 'string', 'No', 'WhatsApp phone number id to send from. Must be on your workspace\'s approved list. Leave out to use your approved number.'],
    ],
    response: { request_id: 1042, expires_in_seconds: LIMITS.otpTtlSeconds, resend_after_seconds: LIMITS.otpResendSeconds },
    testResponse: { request_id: 1043, expires_in_seconds: LIMITS.otpTtlSeconds, resend_after_seconds: LIMITS.otpResendSeconds, test: true, code: '482913' },
    errors: ['INVALID_PHONE', 'COUNTRY_NOT_ALLOWED', 'SENDER_NOT_APPROVED', 'WHATSAPP_NOT_CONNECTED', 'WHATSAPP_NOT_VERIFIED', 'SEND_BLOCKED', 'INVALID_TEMPLATE', 'TEMPLATE_NOT_FOUND', 'TEMPLATE_NOT_APPROVED', 'TEMPLATE_NOT_ALLOWED', 'RESEND_TOO_SOON', 'DAILY_LIMIT', 'PLAN_LIMIT', 'SEND_FAILED'],
  },
  {
    id: 'verify-otp',
    title: 'Verify OTP',
    method: 'POST',
    path: '/otp/verify',
    summary: `Checks the code your user typed. A code works once, for ${LIMITS.otpTtlSeconds / 60} minutes, with ${LIMITS.otpMaxAttempts} tries. Sending a new code to the same number replaces the older one.`,
    body: { request_id: 1042, to: SAMPLE_PHONE, code: '482913' },
    fields: [
      ['request_id', 'integer', 'Yes', 'The request_id from Send OTP.'],
      ['to', 'string', 'Yes', 'The same number the code was sent to.'],
      ['code', 'string', 'Yes', `The ${LIMITS.otpDigits} digits your user typed, as a string (keeps leading zeros).`],
    ],
    response: { verified: true },
    testResponse: { verified: true, test: true },
    errors: ['INVALID_REQUEST', 'COUNTRY_NOT_ALLOWED', 'OTP_INCORRECT', 'OTP_EXPIRED', 'OTP_TOO_MANY_ATTEMPTS', 'OTP_NOT_FOUND'],
  },
  {
    id: 'send-notification',
    title: 'Send notification',
    method: 'POST',
    path: '/notifications',
    summary: 'Sends an approved UTILITY template (order updates, reminders, receipts). Marketing templates are refused. A number that replied STOP gets nothing.',
    body: { to: SAMPLE_PHONE, template: 'order_update', parameters: ['Order 42', 'shipped'] },
    fields: [
      ['to', 'string', 'Yes', 'Full number with country code. Indian numbers only.'],
      ['template', 'string', 'Yes', 'Name of an approved UTILITY template on your sending number.'],
      ['parameters', 'array', 'No', `Body values {{1}}, {{2}}… in order. Up to ${LIMITS.maxParameters} text or number values, each 1 to ${LIMITS.maxParameterLength} characters. Line breaks are flattened.`],
      ['language', 'string', 'No', 'Template language code, for example en.'],
      ['phone_number_id', 'string', 'No', 'WhatsApp phone number id to send from (must be approved).'],
    ],
    response: { status: 'sent', message_id: 'wamid.HBgMOTE5ODc2NTQzMjEwFQIAERgS...' },
    testResponse: { status: 'accepted', message_id: 'test_5f2c9a0e4b7d1c3a8e6f9b2d', test: true },
    errors: ['INVALID_PHONE', 'INVALID_PARAMETERS', 'COUNTRY_NOT_ALLOWED', 'SENDER_NOT_APPROVED', 'WHATSAPP_NOT_CONNECTED', 'WHATSAPP_NOT_VERIFIED', 'SEND_BLOCKED', 'INVALID_TEMPLATE', 'TEMPLATE_NOT_FOUND', 'TEMPLATE_NOT_APPROVED', 'TEMPLATE_NOT_ALLOWED', 'RECIPIENT_OPTED_OUT', 'DAILY_LIMIT', 'PLAN_LIMIT', 'SEND_FAILED'],
  },
  {
    id: 'usage',
    title: 'Usage',
    method: 'GET',
    path: '/usage',
    summary: 'Messages sent this month (India time) against your API plan and the OTPs included with your Getnera plan. Test-key requests are never counted.',
    body: null,
    fields: [],
    response: {
      month: '2026-12',
      used: { otp: 120, notification: 45, total: 165 },
      plan: { code: 'starter', name: 'Starter', price_inr: 299, messages_month: 10000 },
      messages_left: 9835,
      included_otps: 1000,
      included_otps_left: 880,
    },
    errors: [],
  },
  {
    id: 'account',
    title: 'Account',
    method: 'GET',
    path: '/account',
    summary: 'The workspace and key the request runs as. Works even before the Messaging API is switched on, so it is a good first call to check your key.',
    body: null,
    fields: [],
    response: { account: { id: 12, name: 'Acme Clinic' }, api_key: { id: 3, name: 'Website login', type: 'live', rate_limit_per_minute: 60 } },
    errors: [],
  },
];

// Every error code the API answers with, from the server code. `extra` names
// fields added to the error body next to error and code.
export const ERRORS = [
  { code: 'API_KEY_INVALID', status: 401, when: 'The key is missing, unknown or revoked.' },
  { code: 'TENANT_SUSPENDED', status: 403, when: 'The workspace is suspended.' },
  { code: 'TENANT_RESTRICTED', status: 403, when: 'The workspace can only read data until the subscription is renewed (POST calls refused).' },
  { code: 'RATE_LIMITED', status: 429, when: 'The key used up its requests for this minute. Wait for Retry-After seconds.' },
  { code: 'MESSAGING_API_NOT_ENABLED', status: 403, when: 'The Messaging API is not switched on for this workspace yet. Contact Getnera support.' },
  { code: 'INVALID_PHONE', status: 400, when: 'to is not a full number with country code (11 to 15 digits).' },
  { code: 'COUNTRY_NOT_ALLOWED', status: 400, when: 'The number is not an Indian number.' },
  { code: 'SENDER_NOT_APPROVED', status: 403, when: 'The sending number is not on your workspace\'s approved list.' },
  { code: 'WHATSAPP_NOT_CONNECTED', status: 409, when: 'No connected WhatsApp number matches your approved sending numbers.' },
  { code: 'WHATSAPP_NOT_VERIFIED', status: 403, when: 'The sending number is not verified yet.' },
  { code: 'SEND_BLOCKED', status: 403, when: 'The workspace cannot send right now (for example paused).' },
  { code: 'INVALID_TEMPLATE', status: 400, when: 'template is missing or not a valid template name.' },
  { code: 'TEMPLATE_NOT_FOUND', status: 422, when: 'No template with that name (and language) on the sending number.' },
  { code: 'TEMPLATE_NOT_APPROVED', status: 422, when: 'The template is not approved by Meta yet.' },
  { code: 'TEMPLATE_NOT_ALLOWED', status: 422, when: 'Wrong category: codes need AUTHENTICATION, notifications need UTILITY. Marketing is refused.' },
  { code: 'INVALID_PARAMETERS', status: 400, when: `parameters is not a list of up to ${LIMITS.maxParameters} values of 1 to ${LIMITS.maxParameterLength} characters.` },
  { code: 'RECIPIENT_OPTED_OUT', status: 403, when: 'The number replied STOP. Nothing was sent.' },
  { code: 'RESEND_TOO_SOON', status: 429, when: `A code went to this number less than ${LIMITS.otpResendSeconds} seconds ago.`, extra: 'retry_after_seconds' },
  { code: 'DAILY_LIMIT', status: 429, when: 'This number reached its daily limit (India day).' },
  { code: 'PLAN_LIMIT', status: 429, when: 'Your API plan\'s messages for this month are used up. Upgrade, or wait for next month (India time).' },
  { code: 'SEND_FAILED', status: 502, when: 'WhatsApp refused or could not take the message.', extra: 'meta_code' },
  { code: 'INVALID_REQUEST', status: 400, when: `Verify needs request_id, to and a ${LIMITS.otpDigits}-digit code.` },
  { code: 'OTP_INCORRECT', status: 400, when: 'The code is wrong.', extra: 'attempts_left' },
  { code: 'OTP_EXPIRED', status: 410, when: 'The code is older than 5 minutes. Send a new one.' },
  { code: 'OTP_TOO_MANY_ATTEMPTS', status: 429, when: `${LIMITS.otpMaxAttempts} wrong tries. Send a new code.` },
  { code: 'OTP_NOT_FOUND', status: 404, when: 'No pending code for this request: wrong request_id or number, already used, replaced by a newer code, or made with the other kind of key (test/live).' },
  { code: 'NOT_FOUND', status: 404, when: 'No such endpoint.' },
  { code: 'SERVER_ERROR', status: 500, when: 'Something went wrong on our side. Retry later.' },
];

export const errorByCode = (code) => ERRORS.find((e) => e.code === code);

const json = (value) => JSON.stringify(value, null, 2);
const urlOf = (endpoint, base = API_BASE_URL) => `${base}${endpoint.path}`;

/** Code samples for one endpoint: { curl, node, php, python }. */
export function snippets(endpoint, { base = API_BASE_URL, key = 'gnr_live_your_key_here' } = {}) {
  const url = urlOf(endpoint, base);
  const hasBody = endpoint.body !== null && endpoint.body !== undefined;
  const body = hasBody ? json(endpoint.body) : '';
  const curl = [
    `curl -X ${endpoint.method} "${url}" \\`,
    `  -H "Authorization: Bearer ${key}"${hasBody ? ' \\' : ''}`,
    ...(hasBody ? ['  -H "Content-Type: application/json" \\', `  -d '${JSON.stringify(endpoint.body)}'`] : []),
  ].join('\n');
  const node = [
    `const res = await fetch('${url}', {`,
    `  method: '${endpoint.method}',`,
    '  headers: {',
    '    Authorization: `Bearer ${process.env.GETNERA_API_KEY}`,',
    ...(hasBody ? ["    'Content-Type': 'application/json',"] : []),
    '  },',
    ...(hasBody ? [`  body: JSON.stringify(${body.replace(/\n/g, '\n  ')}),`] : []),
    '});',
    'const data = await res.json();',
    "if (!res.ok) throw new Error(`${data.code}: ${data.error}`);",
    'console.log(data);',
  ].join('\n');
  const phpArray = (value, indent = '') => {
    if (Array.isArray(value)) return `[${value.map((v) => phpArray(v, indent)).join(', ')}]`;
    if (value && typeof value === 'object') {
      const inner = Object.entries(value).map(([k, v]) => `${indent}    '${k}' => ${phpArray(v, `${indent}    `)},`).join('\n');
      return `[\n${inner}\n${indent}]`;
    }
    return typeof value === 'string' ? `'${value.replace(/'/g, "\\'")}'` : String(value);
  };
  const php = [
    '<?php',
    `$ch = curl_init('${url}');`,
    'curl_setopt_array($ch, [',
    ...(endpoint.method === 'POST' ? ['    CURLOPT_POST => true,'] : []),
    '    CURLOPT_RETURNTRANSFER => true,',
    "    CURLOPT_HTTPHEADER => [",
    "        'Authorization: Bearer ' . getenv('GETNERA_API_KEY'),",
    ...(hasBody ? ["        'Content-Type: application/json',"] : []),
    '    ],',
    ...(hasBody ? [`    CURLOPT_POSTFIELDS => json_encode(${phpArray(endpoint.body, '    ')}),`] : []),
    ']);',
    '$data = json_decode(curl_exec($ch), true);',
    '$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);',
    'curl_close($ch);',
    "if ($status >= 400) { throw new Exception($data['code'] . ': ' . $data['error']); }",
    'print_r($data);',
  ].join('\n');
  const pyValue = (value) => JSON.stringify(value, null, 4).replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False').replace(/\bnull\b/g, 'None');
  const python = [
    'import os',
    'import requests',
    '',
    'res = requests.' + endpoint.method.toLowerCase() + '(',
    `    "${url}",`,
    '    headers={"Authorization": f"Bearer {os.environ[\'GETNERA_API_KEY\']}"},',
    ...(hasBody ? [`    json=${pyValue(endpoint.body).replace(/\n/g, '\n    ')},`] : []),
    '    timeout=20,',
    ')',
    'data = res.json()',
    'if not res.ok:',
    '    raise RuntimeError(f"{data[\'code\']}: {data[\'error\']}")',
    'print(data)',
  ].join('\n');
  return { curl, node, php, python };
}

/** Postman v2.1 collection for every endpoint, with {{base_url}} and {{api_key}} variables. */
export function postmanCollection({ base = API_BASE_URL } = {}) {
  const item = ENDPOINTS.map((endpoint) => ({
    name: endpoint.title,
    request: {
      method: endpoint.method,
      header: endpoint.body ? [{ key: 'Content-Type', value: 'application/json' }] : [],
      url: {
        raw: `{{base_url}}${endpoint.path}`,
        host: ['{{base_url}}'],
        path: endpoint.path.split('/').filter(Boolean),
      },
      ...(endpoint.body ? { body: { mode: 'raw', raw: json(endpoint.body), options: { raw: { language: 'json' } } } } : {}),
      description: endpoint.summary,
    },
    response: [],
  }));
  return {
    info: {
      name: 'Getnera Messaging API',
      description: 'OTP and notifications on WhatsApp. Set api_key to a gnr_test_ key to try every call without sending anything.',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{api_key}}', type: 'string' }] },
    variable: [
      { key: 'base_url', value: base, type: 'string' },
      { key: 'api_key', value: 'gnr_test_your_key_here', type: 'string' },
    ],
    item,
  };
}
