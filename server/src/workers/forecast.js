const Score = require('../models/Score');
const Route = require('../models/Route');
const { fetchOpenMeteoTimeline } = require('../engine/providers');
const { scoreCategory } = require('../engine/scoring');

const DEFAULT_OFFSET = Number(process.env.TZ_OFFSET_MIN || 330);

const local = (d, offset = DEFAULT_OFFSET) => new Date(new Date(d).getTime() + offset * 60000);
const slotOf = (d, offset = DEFAULT_OFFSET) => {
  const t = local(d, offset);
  return t.getUTCHours() * 4 + Math.floor(t.getUTCMinutes() / 15);
};
const label = (s) =>
  `${String(Math.floor(s / 4)).padStart(2, '0')}:${String((s % 4) * 15).padStart(2, '0')}`;

const scoreForRow = (row, activity) => {
  if (activity && row.activityScores && typeof row.activityScores[activity] === 'number') {
    return row.activityScores[activity];
  }
  return row.score;
};

const build = (rows, offset = DEFAULT_OFFSET, activity = null) => {
  const buckets = Array.from({ length: 96 }, () => ({
    scores: [],
    aqis: [],
    winds: [],
    rains: [],
    temps: [],
  }));

  rows.forEach((r) => {
    const s = slotOf(r.ts, offset);
    const sc = scoreForRow(r, activity);
    if (typeof sc === 'number') buckets[s].scores.push(sc);
    if (typeof r.aqi === 'number') buckets[s].aqis.push(r.aqi);
    if (typeof r.wind === 'number') buckets[s].winds.push(r.wind);
    if (typeof r.rain === 'number') buckets[s].rains.push(r.rain);
    if (typeof r.temp === 'number') buckets[s].temps.push(r.temp);
  });

  const mean = (arr, digits = 1) =>
    arr.length ? +(arr.reduce((a, c) => a + c, 0) / arr.length).toFixed(digits) : null;

  return buckets.map((b, i) => {
    const score = mean(b.scores, 1);
    return {
      slot: i,
      time: label(i),
      hour: Math.floor(i / 4),
      samples: b.scores.length,
      score,
      aqi: mean(b.aqis, 0),
      wind: mean(b.winds, 1),
      rain: mean(b.rains, 1),
      temp: mean(b.temps, 1),
      category: scoreCategory(score),
    };
  });
};

const best = (table, fromSlot = 0, toSlot = 95) =>
  table
    .filter((r) => r.score !== null && r.slot >= fromSlot && r.slot <= toSlot)
    .sort((a, b) => a.score - b.score)[0] || null;

const windowSummary = (table) => ({
  overall: best(table, 0, 95),
  morningWalk: best(table, 20, 36), // 05:00 - 09:00
  midday: best(table, 40, 64),      // 10:00 - 16:00
  evening: best(table, 68, 84),     // 17:00 - 21:00
});

const lastWeek = (routeId) =>
  Score.find({ route: routeId, ts: { $gte: new Date(Date.now() - 7 * 864e5) } })
    .sort({ ts: 1 })
    .lean();

// Backfill past 7 days of 15-min scores from Open-Meteo when a route has little/no history
const backfillRouteScores = async (route, tzOffsetMin = DEFAULT_OFFSET) => {
  const existingCount = await Score.countDocuments({
    route: route._id,
    ts: { $gte: new Date(Date.now() - 7 * 864e5) },
  });
  if (existingCount >= 96) return existingCount;

  const timeline = await fetchOpenMeteoTimeline(route, {
    pastDays: 7,
    forecastDays: 1,
    tzOffsetMin,
  });
  const nowMs = Date.now();
  const pastPoints = timeline.filter((p) => p.ts.getTime() <= nowMs);
  if (!pastPoints.length) return 0;

  const ops = pastPoints.map((p) => ({
    updateOne: {
      filter: { route: route._id, ts: p.ts },
      update: {
        $setOnInsert: {
          route: route._id,
          ts: p.ts,
          score: p.score,
          activityScores: p.activityScores,
          aqi: p.aqi,
          pm25: p.pm25,
          pm10: p.pm10,
          no2: p.no2,
          traffic: p.traffic,
          wind: p.wind,
          rain: p.rain,
          temp: p.temp,
          source: 'backfill',
        },
      },
      upsert: true,
    },
  }));

  await Score.bulkWrite(ops, { ordered: false });
  return pastPoints.length;
};

const slotTable = async (routeId, tzOffsetMin = DEFAULT_OFFSET, activityOverride = null) => {
  const route = await Route.findById(routeId).lean();
  const activity = activityOverride || route?.activity || 'commute';
  let rows = await lastWeek(routeId);

  if (rows.length < 48 && route) {
    try {
      await backfillRouteScores(route, tzOffsetMin);
      rows = await lastWeek(routeId);
    } catch (e) {
      console.warn('Backfill skipped:', e.message);
    }
  }

  const table = build(rows, tzOffsetMin, activity);
  return {
    activity,
    totalSamples: rows.length,
    table,
    best: best(table),
    windows: windowSummary(table),
  };
};

// Forecast for daysAhead = 0..4 blending historical same-weekday patterns + live Open-Meteo forecast
const forecast = async (routeId, daysAhead = 1, tzOffsetMin = DEFAULT_OFFSET, activityOverride = null) => {
  const route = await Route.findById(routeId).lean();
  const activity = activityOverride || route?.activity || 'commute';
  const rows = await lastWeek(routeId);

  const targetLocalDate = local(new Date(Date.now() + daysAhead * 864e5), tzOffsetMin);
  const targetDayStr = targetLocalDate.toISOString().slice(0, 10);
  const targetDow = targetLocalDate.getUTCDay();

  const sameDay = rows.filter((r) => local(r.ts, tzOffsetMin).getUTCDay() === targetDow);
  const histTable = build(sameDay.length >= 20 ? sameDay : rows, tzOffsetMin, activity);

  // Pull real upcoming forecast from Open-Meteo if route exists
  let meteoDayTable = null;
  if (route && daysAhead >= 0 && daysAhead <= 4) {
    try {
      const timeline = await fetchOpenMeteoTimeline(route, {
        pastDays: 0,
        forecastDays: Math.min(5, daysAhead + 2),
        tzOffsetMin,
      });
      const dayRows = timeline.filter(
        (p) => local(p.ts, tzOffsetMin).toISOString().slice(0, 10) === targetDayStr
      );
      if (dayRows.length) {
        meteoDayTable = build(dayRows, tzOffsetMin, activity);
      }
    } catch (e) {
      console.warn('Open-Meteo forecast fallback to historical:', e.message);
    }
  }

  const blendedTable = histTable.map((h, i) => {
    const m = meteoDayTable?.[i];
    if (m && m.score !== null && h.score !== null) {
      const score = +(0.65 * m.score + 0.35 * h.score).toFixed(1);
      return {
        ...m,
        score,
        historicalScore: h.score,
        samples: h.samples,
        category: scoreCategory(score),
      };
    }
    if (m && m.score !== null) return m;
    return h;
  });

  return {
    daysAhead,
    date: targetDayStr,
    activity,
    table: blendedTable,
    best: best(blendedTable),
    windows: windowSummary(blendedTable),
  };
};

// 5-day summary strip (Today + next 4 days)
const multiDaySummary = async (routeId, tzOffsetMin = DEFAULT_OFFSET, activityOverride = null) => {
  const route = await Route.findById(routeId).lean();
  const activity = activityOverride || route?.activity || 'commute';
  const rows = await lastWeek(routeId);

  let timeline = [];
  if (route) {
    try {
      timeline = await fetchOpenMeteoTimeline(route, {
        pastDays: 0,
        forecastDays: 5,
        tzOffsetMin,
      });
    } catch (e) {
      console.warn('Multi-day Open-Meteo fetch failed:', e.message);
    }
  }

  const days = [];
  for (let d = 0; d < 5; d++) {
    const targetLocal = local(new Date(Date.now() + d * 864e5), tzOffsetMin);
    const dateStr = targetLocal.toISOString().slice(0, 10);
    const dow = targetLocal.getUTCDay();

    const sameDayHist = rows.filter((r) => local(r.ts, tzOffsetMin).getUTCDay() === dow);
    const histTable = build(sameDayHist.length >= 20 ? sameDayHist : rows, tzOffsetMin, activity);
    const dayRows = timeline.filter(
      (p) => local(p.ts, tzOffsetMin).toISOString().slice(0, 10) === dateStr
    );
    const meteoTable = dayRows.length ? build(dayRows, tzOffsetMin, activity) : null;

    const merged = histTable.map((h, i) => {
      const m = meteoTable?.[i];
      if (m && m.score !== null && h.score !== null) {
        const sc = +(0.65 * m.score + 0.35 * h.score).toFixed(1);
        return { ...m, score: sc, category: scoreCategory(sc) };
      }
      return m && m.score !== null ? m : h;
    });

    const valid = merged.filter((x) => x.score !== null);
    const avgScore = valid.length
      ? +(valid.reduce((a, c) => a + c.score, 0) / valid.length).toFixed(1)
      : null;
    const avgAqi = valid.filter((x) => x.aqi !== null).length
      ? Math.round(
          valid.filter((x) => x.aqi !== null).reduce((a, c) => a + c.aqi, 0) /
            valid.filter((x) => x.aqi !== null).length
        )
      : null;

    const bestSlot = best(merged);
    const morningBest = best(merged, 20, 36);
    days.push({
      daysAhead: d,
      date: dateStr,
      dayName:
        d === 0
          ? 'Today'
          : d === 1
          ? 'Tomorrow'
          : targetLocal.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      avgScore,
      avgAqi,
      bestTime: bestSlot?.time || null,
      bestScore: bestSlot?.score ?? null,
      morningBestTime: morningBest?.time || null,
      morningBestScore: morningBest?.score ?? null,
      category: scoreCategory(bestSlot?.score ?? avgScore),
    });
  }

  return { activity, days };
};

module.exports = {
  slotOf,
  best,
  build,
  lastWeek,
  slotTable,
  forecast,
  multiDaySummary,
  backfillRouteScores,
};
