/**
 * A WhatsApp phone number (Meta Phone Number ID) belongs to one brand only.
 *
 * Inbound messages are routed to a tenant by the brand's phone_number_id, so
 * two brands sharing a number would send one customer's conversations to
 * another workspace. The check runs in the system context so it sees every
 * tenant's brands, not just the caller's, and the error never names the
 * other brand or workspace.
 */
const { Clients, MetaWhatsappAccounts, MetaWhatsappPhoneNumbers } = require('../models');
const { runAsSystem } = require('./tenantContext');

class PhoneNumberInUseError extends Error {
  constructor() {
    super('This WhatsApp number is already connected to another brand or workspace');
    this.status = 409;
    this.code = 'PHONE_NUMBER_IN_USE';
  }
}

async function assertPhoneNumberAvailable(phoneNumberId, { exceptClientId = null } = {}) {
  const value = String(phoneNumberId ?? '').trim();
  if (!value) return;
  const filter = { phone_number_id: value };
  if (exceptClientId != null) filter.id = { $ne: Number(exceptClientId) };
  const taken = await runAsSystem(() => Clients.exists(filter), 'phone-number-uniqueness');
  if (taken) throw new PhoneNumberInUseError();
}

class PlatformNumberError extends Error {
  constructor() {
    super('This WhatsApp account belongs to Getnera and cannot be connected to a workspace. Choose your own WhatsApp Business account.');
    this.status = 403;
    this.code = 'PLATFORM_NUMBER';
  }
}

const PLATFORM_PHONE_ENVS = ['PLATFORM_WA_PHONE_NUMBER_ID', 'WA_PHONE_NUMBER_ID', 'ALLIANCE_WA_PHONE_NUMBER_ID'];
const PLATFORM_WABA_ENVS = ['PLATFORM_WA_BUSINESS_ACCOUNT_ID', 'WA_BUSINESS_ACCOUNT_ID'];
const inEnv = (keys, value) => keys.some((key) => String(process.env[key] || '').trim() === value);
const digitsOf = (value) => String(value || '').replace(/\D/g, '');

/**
 * A customer can never connect one of our own numbers: the admin WhatsApp
 * number, the numbers and accounts named in the server settings, or any
 * account our Meta business portfolio owns (inventory ownership "owned").
 */
async function assertNotPlatformNumber({ phoneNumberId, wabaId, displayPhoneNumber = null }) {
  const phone = String(phoneNumberId ?? '').trim();
  const waba = String(wabaId ?? '').trim();
  if (inEnv(PLATFORM_PHONE_ENVS, phone) || inEnv(PLATFORM_WABA_ENVS, waba)) throw new PlatformNumberError();
  await runAsSystem(async () => {
    const admin = await MetaWhatsappPhoneNumbers.findOne({ platform_inbox: true }, { _id: 0, phone_number_id: 1, waba_id: 1, display_phone_number: 1 }).lean();
    const shown = digitsOf(displayPhoneNumber);
    if (admin && (admin.phone_number_id === phone || admin.waba_id === waba || (shown && digitsOf(admin.display_phone_number) === shown))) {
      throw new PlatformNumberError();
    }
    // The number's own inventory row can name another account than the caller did.
    const row = await MetaWhatsappPhoneNumbers.findOne({ phone_number_id: phone }, { _id: 0, waba_id: 1 }).lean();
    const accounts = [waba, row?.waba_id].filter(Boolean);
    if (await MetaWhatsappAccounts.exists({ waba_id: { $in: accounts }, ownership_type: 'owned' })) throw new PlatformNumberError();
  }, 'platform-number-check');
}

module.exports = { PhoneNumberInUseError, PlatformNumberError, assertPhoneNumberAvailable, assertNotPlatformNumber };
