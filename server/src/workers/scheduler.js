const cron = require('node-cron');
const Route = require('../models/Route');
const Score = require('../models/Score');
const { getAqi, getWeather, getTraffic, samplePoints, prefetchAqiPoints } = require('../engine/providers');
const { computeScore, computeAllActivityScores } = require('../engine/scoring');
const { mapWithConcurrency } = require('../utils/concurrency');
const eventBus = require('../utils/eventBus');

const WORKER_CONCURRENCY = Math.max(1, Number(process.env.WORKER_CONCURRENCY || 5));

const state = {
  started: false,
  isRunning: false,
  concurrency: WORKER_CONCURRENCY,
  lastRunAt: null,
  lastDurationMs: null,
  lastCycleRoutes: 0,
  lastSucceeded: 0,
  lastFailed: 0,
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
  const ts = new Date(Math.floor(Date.now() / 900000) * 900000);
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

const processRoutesBatch = async (routes, { concurrency = WORKER_CONCURRENCY, scorer = scoreRoute } = {}) => {
  const settled = await mapWithConcurrency(routes, concurrency, (r) => scorer(r));
  let succeeded = 0;
  let failed = 0;
  settled.forEach((res, i) => {
    if (res.status === 'fulfilled') {
      succeeded += 1;
    } else {
      failed += 1;
      console.error(`Scoring failed for route ${routes[i]?._id}:`, res.reason?.message || res.reason);
    }
  });
  return { total: routes.length, succeeded, failed };
};

const runCycle = async () => {
  if (state.isRunning) return;
  state.isRunning = true;
  state.lastError = null;
  const t0 = Date.now();
  try {
    const routes = await Route.find();
    await prefetchAqiPoints(routes.flatMap((r) => samplePoints(r, 3))).catch(() => {});
    const summary = await processRoutesBatch(routes);
    state.lastRunAt = new Date().toISOString();
    state.lastDurationMs = Date.now() - t0;
    state.lastCycleRoutes = summary.total;
    state.lastSucceeded = summary.succeeded;
    state.lastFailed = summary.failed;
    eventBus.emit('cycle:completed', {
      at: state.lastRunAt,
      durationMs: state.lastDurationMs,
      total: summary.total,
      succeeded: summary.succeeded,
    });
    console.log(
      `Cycle done in ${state.lastDurationMs}ms: ${summary.succeeded}/${summary.total} routes (concurrency=${WORKER_CONCURRENCY})`
    );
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
exports.processRoutesBatch = processRoutesBatch;
exports.getStatus = () => ({ ...state });
