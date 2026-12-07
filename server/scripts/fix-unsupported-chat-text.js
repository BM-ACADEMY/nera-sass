/* eslint-env node */
/**
 * One-time backfill: old inbound messages saved as "[unsupported]", "[contacts]" or "[reaction]"
 * get the readable line the webhook now writes (server/services/waInboundText.js). The original
 * content of those messages was never stored, so the lines are generic. Dry run unless --apply.
 */
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { UNSUPPORTED_NOTE } = require('../services/waInboundText');

const MAP = {
  '[unsupported]': UNSUPPORTED_NOTE,
  '[contacts]': 'Contact shared',
  '[reaction]': 'Reacted to a message',
};

(async () => {
  const apply = process.argv.includes('--apply');
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const messages = mongoose.connection.db.collection('messages');
  const conversations = mongoose.connection.db.collection('conversations');
  for (const [from, to] of Object.entries(MAP)) {
    const m = await messages.countDocuments({ direction: 'inbound', content: from });
    const c = await conversations.countDocuments({ last_message: from });
    console.log(`${from}: ${m} messages, ${c} conversation previews${apply ? '' : ' (dry run)'}`);
    if (apply) {
      await messages.updateMany({ direction: 'inbound', content: from }, { $set: { content: to } });
      await conversations.updateMany({ last_message: from }, { $set: { last_message: to } });
    }
  }
  console.log(apply ? 'APPLIED' : 'Dry run only. Add --apply to write.');
  await mongoose.disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
