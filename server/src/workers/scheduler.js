const cron = require('node-cron');
const Route = require('../models/Route');
const Score = require('../models/Score');
const { getAqi, getWeather, getTraffic } = require('../engine/providers');
const { computeScore } = require('../engine/scoring');
const { forecast, best, slotOf } = require('./forecast');
const { sendBestTime } = require('../notify/mailer');

const scoreRoute = async (route) => {
  const [aqi, wx, delayRatio] = await Promise.all([
    getAqi(route),
    getWeather(route.origin),
    getTraffic(route),
  ]);
  const ts = new Date(Math.floor(Date.now() / 900000) * 900000); // snap to 15 min
  const doc = {
    route: route._id,
    ts,
    aqi,
    traffic: delayRatio,
    wind: wx.wind,
    rain: wx.rain,
    score: computeScore({ aqi, delayRatio, wind: wx.wind, rain: wx.rain }),
  };
  return Score.findOneAndUpdate({ route: route._id, ts }, doc, { upsert: true, new: true });
};

const maybeNotify = async (route) => {
  if (!route.user || !route.user.notify) return;
  const today = new Date().toISOString().slice(0, 10);
  if (route.lastNotifiedDate === today) return;
  const nowSlot = slotOf(new Date());
  const { table } = await forecast(route._id, 0);
  const b = best(table, nowSlot + 1);
  if (b && b.slot - nowSlot <= 2) {
    await sendBestTime(route.user.email, route.name, b.time, b.score);
    route.lastNotifiedDate = today;
    await route.save();
  }
};

const runCycle = async () => {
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
  console.log(`Cycle done: ${routes.length} routes`);
};

exports.start = () => cron.schedule('*/15 * * * *', runCycle);
exports.runCycle = runCycle;
exports.scoreRoute = scoreRoute;