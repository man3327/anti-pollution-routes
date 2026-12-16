const cron = require('node-cron');
const Route = require('../models/Route');
const Score = require('../models/Score');
const { getAqi, getWeather, getTraffic } = require('../engine/providers');
const { computeScore, computeAllActivityScores } = require('../engine/scoring');
const { forecast, best, slotOf } = require('./forecast');
const { sendBestTime } = require('../notify/mailer');

const state = {
  started: false,
  isRunning: false,
  lastRunAt: null,
  lastCycleRoutes: 0,
  lastError: null,
};

const numOr = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const scoreRoute = async (route) => {
  const [aqiData, wx, rawDelayRatio] = await Promise.all([
    getAqi(route),
    getWeather(route.origin),
    getTraffic(route),
  ]);
  const delayRatio = numOr(rawDelayRatio, 1.0);
  const ts = new Date(Math.floor(Date.now() / 900000) * 900000); // snap to 15 min
  const metrics = {
    aqi: numOr(aqiData.aqi, 50),
    pm25: aqiData.pm25,
    pm10: aqiData.pm10,
    no2: aqiData.no2,
    delayRatio,
    wind: numOr(wx.wind, 0),
    rain: numOr(wx.rain, 0),
    temp: numOr(wx.temp, 22),
  };
  const activity = route.activity || 'commute';
  const doc = {
    route: route._id,
    ts,
    aqi: metrics.aqi,
    pm25: aqiData.pm25,
    pm10: aqiData.pm10,
    no2: aqiData.no2,
    traffic: delayRatio,
    wind: metrics.wind,
    rain: metrics.rain,
    temp: metrics.temp,
    score: computeScore({ ...metrics, activity }),
    activityScores: computeAllActivityScores(metrics),
    source: 'live',
  };
  return Score.findOneAndUpdate({ route: route._id, ts }, doc, {
    upsert: true,
    returnDocument: 'after',
  });
};

const maybeNotify = async (route) => {
  if (!route.user || !route.user.notify) return;
  const tzOffset = route.user.tzOffsetMin ?? 330;
  const today = new Date(Date.now() + tzOffset * 60000).toISOString().slice(0, 10);
  if (route.lastNotifiedDate === today) return;

  const nowSlot = slotOf(new Date(), tzOffset);
  const startSlot = (route.user.preferredWindow?.startHour ?? 5) * 4;
  const endSlot = Math.min(95, (route.user.preferredWindow?.endHour ?? 21) * 4 + 3);

  const { table } = await forecast(route._id, 0, tzOffset, route.activity);
  const b = best(table, Math.max(nowSlot + 1, startSlot), endSlot);
  const threshold = route.user.alertThreshold ?? 100;

  if (b && b.slot - nowSlot <= 2 && b.score <= threshold) {
    await sendBestTime({
      user: route.user,
      route,
      time: b.time,
      score: b.score,
    });
    route.lastNotifiedDate = today;
    route.lastNotifiedTime = b.time;
    route.lastNotifiedScore = b.score;
    await route.save();
  }
};

const runCycle = async () => {
  if (state.isRunning) return;
  state.isRunning = true;
  state.lastError = null;
  try {
    const routes = await Route.find().populate('user');
    for (const r of routes) {
      try {
        await scoreRoute(r);
      } catch (e) {
        console.error(`Scoring failed for route ${r._id}:`, e.message);
        continue;
      }
      try {
        await maybeNotify(r);
      } catch (e) {
        console.error(`Notify failed for route ${r._id}:`, e.message);
      }
    }
    state.lastRunAt = new Date().toISOString();
    state.lastCycleRoutes = routes.length;
    console.log(`Cycle done: ${routes.length} routes`);
  } catch (e) {
    state.lastError = e.message;
    console.error('Cycle failed:', e.message);
  } finally {
    state.isRunning = false;
  }
};

exports.start = () => {
  state.started = true;
  return cron.schedule('*/15 * * * *', runCycle);
};
exports.runCycle = runCycle;
exports.scoreRoute = scoreRoute;
exports.getStatus = () => ({ ...state });
