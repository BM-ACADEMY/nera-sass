/** AI meeting booking keeps to the working hours even when Google Calendar is not connected. No DB, no network. */
const test = require('node:test');
const assert = require('node:assert');
const { outsideHoursReply } = require('../services/brainBooking');

const booking = {
  settings: { time_zone: 'Asia/Kolkata', work_days: [1, 2, 3, 4, 5, 6], work_start: '10:00', work_end: '20:00', meeting_minutes: 30 },
  working_hours: 'Mon, Tue, Wed, Thu, Fri, Sat, 10:00–20:00 (Asia/Kolkata)',
};
// 2026-12-08 is a Tuesday. IST = UTC+5:30.
const ist = (h, m = 0, day = 8) => new Date(Date.UTC(2026, 11, day, h, m) - 330 * 60000);

test('Meeting hours with no calendar connected', async (t) => {
  await t.test('H1. 8:00 and 9:00 AM are refused with the working hours in the reply', () => {
    for (const h of [8, 9]) assert.match(outsideHoursReply(ist(h), booking), /10:00–20:00/);
    assert.match(outsideHoursReply(ist(9, 30), booking), /Meetings can be booked/);
  });
  await t.test('H2. 10:00 AM to 7:30 PM are accepted', () => {
    for (const [h, m] of [[10, 0], [10, 30], [11, 0], [15, 0], [19, 30]]) assert.strictEqual(outsideHoursReply(ist(h, m), booking), null, `${h}:${m}`);
  });
  await t.test('H3. 8:00 PM and later are refused (the meeting would run past the end)', () => {
    assert.ok(outsideHoursReply(ist(20), booking));
    assert.ok(outsideHoursReply(ist(19, 45), booking));
    assert.ok(outsideHoursReply(ist(21), booking));
  });
  await t.test('H4. A day that is switched off is refused (Sunday 13 Dec)', () => {
    assert.ok(outsideHoursReply(ist(11, 0, 13), booking));
  });
});
