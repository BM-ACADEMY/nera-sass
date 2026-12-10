/**
 * A number the customer connected themselves with Embedded Signup lives in the
 * customer's own Meta account, not in the platform inventory. Its details and
 * business profile are read (and the profile edited) with the customer's own
 * token, stored encrypted on the brand. The token never leaves the server.
 */
const axios = require('axios');
const profileMeta = require('./whatsappBusinessProfile');

const OWN_FIELDS = { _id: 0, id: 1, phone_number_id: 1, wa_business_id: 1, wa_connection_source: 1, wa_access_token: 1 };
const NUMBER_FIELDS = 'display_phone_number,verified_name,quality_rating,name_status,code_verification_status,platform_type';

/** The workspace brand's own (Embedded Signup) number and token, or null. */
async function ownTarget(Clients) {
  const brand = await Clients.findOne({}, OWN_FIELDS).lean();
  if (!brand?.phone_number_id || brand.wa_connection_source !== 'embedded_signup' || !brand.wa_access_token) return null;
  return { brand, phoneNumberId: String(brand.phone_number_id), token: brand.wa_access_token };
}

/** Live number details and business profile from Meta; either part is null when Meta does not answer. */
async function fetchLive({ version, phoneNumberId, token, http = axios }) {
  const base = `https://graph.facebook.com/${version || 'v19.0'}`;
  const headers = { Authorization: `Bearer ${token}` };
  const [number, profile] = await Promise.all([
    http.get(`${base}/${phoneNumberId}`, { params: { fields: NUMBER_FIELDS }, headers, timeout: 10000 }).then((r) => r.data).catch(() => null),
    profileMeta.fetchProfile({ version, phoneNumberId, token }).catch(() => null),
  ]);
  return { number, profile };
}

module.exports = { ownTarget, fetchLive, NUMBER_FIELDS };
