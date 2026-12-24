/**
 * WhatsApp Embedded Signup (customer-owned connection, Task 1B).
 *
 * The customer logs in with Facebook in our page (FB.login with the Embedded
 * Signup configuration) and picks or creates their own WhatsApp Business
 * account and number. Meta returns a one-time `code` plus the WABA and phone
 * number IDs. Here, on the server:
 *   1. the code is exchanged for the customer's own business token (never the
 *      platform's token),
 *   2. the token is checked with Meta: issued to our app, valid, and granted
 *      for that WABA (so a caller cannot claim someone else's account),
 *   3. the phone number must belong to that WABA, not be one of our own and not
 *      be connected to any other brand,
 *   4. our app is subscribed to the WABA's webhooks and the number is
 *      registered for Cloud API if Meta has not connected it yet,
 *   5. the brand stores the IDs and the token (encrypted by the Clients model).
 * The brand is "verified" only when both parts of step 4 worked. Otherwise it is
 * "verification_pending" with the reason, and the customer can run signup again.
 *
 * Env (all three needed, or signup stays off):
 *   NERA_ES_APP_ID      Meta app ID that owns the Embedded Signup configuration
 *   NERA_ES_APP_SECRET  that app's secret (server only, never sent to browsers)
 *   NERA_ES_CONFIG_ID   Facebook Login for Business configuration ID
 */
const crypto = require('crypto');
const { encrypt } = require('../utils/crypto');

const GRAPH_VERSION = 'v22.0';
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
const ID_FORMAT = /^\d{5,25}$/;
// Manage the account (templates, webhooks) and send messages from it.
const REQUIRED_SCOPES = ['whatsapp_business_management', 'whatsapp_business_messaging'];

const envValue = (env, key) => String(env[key] || '').trim();

function signupConfig(env = process.env) {
  const appId = envValue(env, 'NERA_ES_APP_ID');
  const configId = envValue(env, 'NERA_ES_CONFIG_ID');
  const secret = envValue(env, 'NERA_ES_APP_SECRET');
  if (!appId || !configId || !secret) return { enabled: false, reason: 'SECURE_SIGNUP_PENDING' };
  return { enabled: true, app_id: appId, config_id: configId, graph_version: GRAPH_VERSION };
}

class SignupError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const metaMessage = (err) => err?.response?.data?.error?.message || err?.message || 'Meta request failed';

function validateInput({ code, waba_id: wabaId, phone_number_id: phoneId } = {}) {
  const c = String(code || '').trim();
  const w = String(wabaId || '').trim();
  const p = String(phoneId || '').trim();
  if (!c || c.length > 2048) throw new SignupError('Meta did not return a sign-in code. Please try again.', 'CODE_MISSING');
  if (!ID_FORMAT.test(w)) throw new SignupError('Meta did not return a valid WhatsApp Business account.', 'WABA_MISSING');
  if (!ID_FORMAT.test(p)) throw new SignupError('Meta did not return a valid phone number. Finish adding a number in the Meta window.', 'PHONE_MISSING');
  return { code: c, wabaId: w, phoneId: p };
}

/**
 * Runs steps 1-4 and returns what to store. Does not write anything.
 * http: { get(url, opts), post(url, body, opts) } (axios-compatible).
 * assertAvailable(phoneId, { wabaId, displayPhoneNumber }): throws when the number
 *   is ours or belongs to another brand.
 * savedPin(phoneId): the PIN from an earlier attempt for this number, or null. Meta
 *   may already hold it, and a different PIN would then be refused.
 */
async function connectCustomerWaba({ input, http, env = process.env, assertAvailable, savedPin = () => null, randomPin }) {
  const cfg = signupConfig(env);
  if (!cfg.enabled) throw new SignupError('WhatsApp signup is not available yet.', 'SECURE_SIGNUP_PENDING', 503);
  const { code, wabaId, phoneId } = validateInput(input);
  const appId = cfg.app_id;
  const secret = envValue(env, 'NERA_ES_APP_SECRET');
  const log = [];

  // 1. Code -> customer's business token.
  let token;
  try {
    const { data } = await http.get(`${GRAPH}/oauth/access_token`, { params: { client_id: appId, client_secret: secret, code }, timeout: 15000 });
    token = data && data.access_token;
  } catch (err) {
    throw new SignupError(`Meta refused the sign-in code: ${metaMessage(err)}`, 'CODE_EXCHANGE_FAILED', 502);
  }
  if (!token) throw new SignupError('Meta did not return an access token.', 'CODE_EXCHANGE_FAILED', 502);
  log.push('token');

  // 2. Token is ours, valid, and covers this WABA.
  let info;
  try {
    const { data } = await http.get(`${GRAPH}/debug_token`, { params: { input_token: token, access_token: `${appId}|${secret}` }, timeout: 15000 });
    info = data && data.data;
  } catch (err) {
    throw new SignupError(`Could not check the token with Meta: ${metaMessage(err)}`, 'TOKEN_CHECK_FAILED', 502);
  }
  if (!info || !info.is_valid || String(info.app_id) !== appId) throw new SignupError('Meta returned a token that is not valid for Getnera.', 'TOKEN_INVALID', 403);
  for (const scope of REQUIRED_SCOPES) {
    const granted = (info.granular_scopes || []).find((s) => s.scope === scope);
    if (!granted) throw new SignupError('A WhatsApp permission was not granted. Please allow all requested permissions.', 'SCOPE_MISSING', 403);
    if (Array.isArray(granted.target_ids) && granted.target_ids.length && !granted.target_ids.map(String).includes(wabaId)) {
      throw new SignupError('This WhatsApp Business account was not shared with Getnera.', 'WABA_NOT_GRANTED', 403);
    }
  }
  log.push('token-checked');

  // 3. Number belongs to the WABA and is free.
  const auth = { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 };
  let phone;
  try {
    const { data } = await http.get(`${GRAPH}/${wabaId}/phone_numbers`, { ...auth, params: { fields: 'id,display_phone_number,verified_name,status,quality_rating' } });
    phone = (data && data.data || []).find((p) => String(p.id) === phoneId);
  } catch (err) {
    throw new SignupError(`Could not read the account's phone numbers: ${metaMessage(err)}`, 'PHONE_LOOKUP_FAILED', 502);
  }
  if (!phone) throw new SignupError('That phone number is not in the selected WhatsApp Business account.', 'PHONE_NOT_IN_WABA', 403);
  await assertAvailable(phoneId, { wabaId, displayPhoneNumber: phone.display_phone_number || null });
  log.push('phone-checked');

  // 4a. Subscribe our app to the WABA (inbound messages and statuses).
  let webhookError = null;
  try {
    await http.post(`${GRAPH}/${wabaId}/subscribed_apps`, null, auth);
    log.push('subscribed');
  } catch (err) {
    webhookError = metaMessage(err);
  }

  // 4b. Register the number for Cloud API unless Meta already connected it.
  const earlierPin = savedPin(phoneId);
  let pin = earlierPin;
  let registerError = null;
  if (String(phone.status || '').toUpperCase() !== 'CONNECTED') {
    pin = earlierPin || (randomPin || (() => String(crypto.randomInt(0, 1000000)).padStart(6, '0')))();
    try {
      await http.post(`${GRAPH}/${phoneId}/register`, { messaging_product: 'whatsapp', pin }, auth);
      log.push('registered');
    } catch (err) {
      registerError = metaMessage(err);
    }
  }

  const digits = String(phone.display_phone_number || '').replace(/\D/g, '');
  const ok = !registerError && !webhookError;
  const problem = [
    registerError && `Number registration failed: ${registerError}`,
    webhookError && `Incoming messages could not be turned on: ${webhookError}`,
  ].filter(Boolean).join(' ') || null;
  return {
    log,
    phone: { id: phoneId, display_phone_number: phone.display_phone_number || null, verified_name: phone.verified_name || null },
    update: {
      phone_number_id: phoneId,
      wa_business_id: wabaId,
      whatsapp_number: digits || null,
      wa_access_token: token, // encrypted by the Clients model on write
      wa_connection_source: 'embedded_signup',
      wa_meta_app_id: appId,
      wa_two_step_pin_enc: pin ? encrypt(pin) : null,
      whatsapp_status: ok ? 'verified' : 'verification_pending',
      whatsapp_verified_at: ok ? new Date() : null,
      whatsapp_verification_error: problem,
      whatsapp_webhook_subscribed: !webhookError,
      whatsapp_webhook_error: webhookError,
      updated_at: new Date(),
    },
  };
}

/** True when the brand's own signup was saved but did not finish, so it may be run again. */
const canRetry = (brand) => brand?.wa_connection_source === 'embedded_signup' && brand.whatsapp_status !== 'verified';

module.exports = { GRAPH_VERSION, canRetry, signupConfig, connectCustomerWaba, validateInput, SignupError };
