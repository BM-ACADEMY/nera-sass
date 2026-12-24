/**
 * OTP limits (#651) loose enough for the older WhatsApp code tests, which send
 * many codes to one number from one IP and expect the 10-minute code. The
 * limits themselves are tested in otp-limits.test.js.
 * Use: Object.assign(process.env, require('./otpLimitsRelaxed')) before the app loads.
 */
module.exports = {
  OTP_LIMIT_PER_PHONE_HOUR: '100',
  OTP_LIMIT_PER_PHONE_DAY: '500',
  OTP_LIMIT_RESEND_SECONDS: '0',
  OTP_LIMIT_EXPIRY_MINUTES: '10',
  OTP_LIMIT_WRONG_ATTEMPTS: '50',
  OTP_LIMIT_PER_IP_HOUR: '10000',
  OTP_LIMIT_PER_IP_DAY: '100000',
  OTP_LIMIT_SYSTEM_DAY: '1000000',
};
