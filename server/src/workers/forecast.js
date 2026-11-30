const Score = require('../models/Score');
const OFFSET = Number(process.env.TZ_OFFSET_MIN || 330);

const local = (d) => new Date(d.getTime() + OFFSET * 60000);
const slotOf = (d) => { const t = local(d); return t.getUTCHours() * 4 + Math.floor(t.getUTCMinutes() / 15); };
const label = (s) => `${String(Math.floor(s / 4)).padStart(2, '0')}:${String((s % 4) * 15).padStart(2, '0')}`;

const build = (rows) => {
  const buckets = Array.from({ length: 96 }, () => []);
  rows.forEach((r) => buckets[slotOf(r.ts)].push(r.score));
  return buckets.map((b, i) => ({
    slot: i, time: label(i), samples: b.length,
    score: b.length ? +(b.reduce((a, c) => a + c, 0) / b.length).toFixed(1) : null,
  }));
};

const best = (table, fromSlot = 0) =>
  table.filter((r) => r.score !== null && r.slot >= fromSlot).sort((a, b) => a.score - b.score)[0] || null;

const lastWeek = (routeId) =>
  Score.find({ route: routeId, ts: { $gte: new Date(Date.now() - 7 * 864e5) } }).lean();

exports.slotTable = async (routeId) => {
  const table = build(await lastWeek(routeId));
  return { table, best: best(table) };
};

exports.forecast = async (routeId, daysAhead = 1) => {
  const rows = await lastWeek(routeId);
  const targetDow = local(new Date(Date.now() + daysAhead * 864e5)).getUTCDay();
  const sameDay = rows.filter((r) => local(r.ts).getUTCDay() === targetDow);
  const table = build(sameDay.length >= 20 ? sameDay : rows);   // fall back to all days
  return { table, best: best(table) };
};

exports.slotOf = slotOf;
exports.best = best;
exports.build = build;
exports.lastWeek = lastWeek;