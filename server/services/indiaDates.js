/**
 * Calendar days in India time (+05:30, no daylight saving) for things staff
 * schedule by date: seasonal effects and announcements.
 */
const DAY = 86400000;
const OFFSET = 330 * 60000;

// 'YYYY-MM-DD' of a day that exists (2026-02-30 does not).
function isDay(value) {
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Midnight in India at the start of `day`, and at its end (the next midnight).
const startOfDay = (day) => new Date(Date.parse(`${day}T00:00:00Z`) - OFFSET);
const endOfDay = (day) => new Date(startOfDay(day).getTime() + DAY);
const dayOf = (date) => new Date(new Date(date).getTime() + OFFSET).toISOString().slice(0, 10);

module.exports = { isDay, startOfDay, endOfDay, dayOf };
