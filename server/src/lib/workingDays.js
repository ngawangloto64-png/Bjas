// Working-day arithmetic (BR-10): excludes weekly off days and government holidays.
const dayjs = require('dayjs');
const prisma = require('./prisma');

let cache = { at: 0, holidays: new Set(), weeklyOff: [0] };

async function load() {
  if (Date.now() - cache.at < 60_000) return cache;
  const [holidays, setting] = await Promise.all([
    prisma.holiday.findMany({ select: { date: true } }),
    prisma.systemSetting.findUnique({ where: { key: 'weeklyOffDays' } }),
  ]);
  cache = {
    at: Date.now(),
    holidays: new Set(holidays.map((h) => dayjs(h.date).format('YYYY-MM-DD'))),
    weeklyOff: Array.isArray(setting?.value) ? setting.value : [0], // 0 = Sunday
  };
  return cache;
}
function invalidate() { cache.at = 0; }

function isWorking(d, c) {
  return !c.weeklyOff.includes(d.day()) && !c.holidays.has(d.format('YYYY-MM-DD'));
}

async function addWorkingDays(start, days) {
  const c = await load();
  let d = dayjs(start);
  let added = 0;
  while (added < days) {
    d = d.add(1, 'day');
    if (isWorking(d, c)) added += 1;
  }
  return d.toDate();
}

async function workingDaysBetween(from, to) {
  const c = await load();
  let d = dayjs(from).startOf('day');
  const end = dayjs(to).startOf('day');
  let n = 0;
  while (d.isBefore(end)) {
    d = d.add(1, 'day');
    if (isWorking(d, c)) n += 1;
  }
  return n;
}

module.exports = { addWorkingDays, workingDaysBetween, invalidate };
