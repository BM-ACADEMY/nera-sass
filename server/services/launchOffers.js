const { defineModel } = require('../db/mongo');
const { WaitlistSignups } = require('../models');

// The launch offer is sold offline. A founder records a verified six-month
// prepayment here. Recording a place never charges or changes a subscription.
const Launch = defineModel('launch_allocations', {
  _id: String,
  entries: [{ signup: Number, business: String, phone: String, staff: Number, at: Date }],
});
const campaign = 'whatsapp-six-month';
const WHATSAPP = 50;
const OTP = 20;
const businessKey = s => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

async function record(row, staff) {
  const entry = { signup: row.id, business: businessKey(row.business), phone: row.phone, staff, at: new Date() };
  try {
    await Launch.updateOne({ _id: campaign }, { $setOnInsert: { entries: [] } }, { upsert: true });
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
  // One document and one conditional write serialize contenders for slot 50.
  const result = await Launch.updateOne({
    _id: campaign, ['entries.' + (WHATSAPP - 1)]: { $exists: false },
    'entries.phone': { $ne: entry.phone }, 'entries.business': { $ne: entry.business },
  }, { $push: { entries: entry } });
  return result.modifiedCount === 1;
}

async function summary() {
  const [launch, rows] = await Promise.all([
    Launch.findById(campaign, { 'entries.signup': 1 }).lean(),
    WaitlistSignups.find({ otp_at: { $ne: null }, opt_in: true }, { id: 1, business: 1, phone: 1 })
      .sort({ otp_at: 1, id: 1 }).lean(),
  ]);
  const phones = new Set();
  const businesses = new Set();
  const otp = [];
  for (const row of rows) {
    const business = businessKey(row.business);
    if (phones.has(row.phone) || businesses.has(business)) continue;
    phones.add(row.phone);
    businesses.add(business);
    otp.push(row.id);
    if (otp.length === OTP) break;
  }
  const whatsapp = (launch?.entries || []).map(e => e.signup);
  return { otp, whatsapp, otpLimit: OTP, whatsappLimit: WHATSAPP };
}
module.exports = { record, summary };
