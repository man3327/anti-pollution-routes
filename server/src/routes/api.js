const router = require('express').Router();
const bcrypt = require('bcryptjs');
const axios = require('axios');
const mongoose = require('mongoose');
const User = require('../models/User');
const Route = require('../models/Route');
const Score = require('../models/Score');
const NotificationLog = require('../models/NotificationLog');
const { signToken, requireAuth } = require('../middleware/auth');
const { schemas, validateBody, validateQuery } = require('../middleware/validate');
const { authLimiter, discoveryLimiter, apiLimiter } = require('../middleware/rateLimit');
const { ACTIVITY_PROFILES, scoreCategory, getActivityAdvice } = require('../engine/scoring');
const { getPointTelemetry, discoverRoutes, discoverLoops, getCacheStats } = require('../engine/providers');
const { slotTable, forecast, multiDaySummary, backfillRouteScores } = require('../workers/forecast');
const { scoreRoute, getStatus } = require('../workers/scheduler');
const { isEmailConfigured, getEmailProvider, sendBestTime } = require('../notify/mailer');
const eventBus = require('../utils/eventBus');

router.use(apiLimiter);

const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch((e) => {
    console.error(e);
    res.status(e.status || 500).json({ error: e.message });
  });

const sanitizeUser = (u) => ({
  _id: u._id,
  name: u.name || u.email.split('@')[0],
  email: u.email,
  notify: u.notify,
  preferredActivity: u.preferredActivity || 'commute',
  alertThreshold: u.alertThreshold ?? 60,
  preferredWindow: u.preferredWindow || { startHour: 5, endHour: 21 },
  tzOffsetMin: u.tzOffsetMin ?? 330,
});

router.get('/health', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    ok: dbReady,
    db: dbReady ? 'connected' : 'disconnected',
    scheduler: getStatus(),
    cache: getCacheStats(),
    emailConfigured: isEmailConfigured(),
    emailProvider: getEmailProvider(),
    timestamp: new Date().toISOString(),
  });
});

// Server-Sent Events stream for real-time 15-minute cycle completion notifications
router.get('/events', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  send('connected', { userId: req.user._id.toString(), ts: new Date().toISOString() });

  const onCycle = (payload) => send('cycle:completed', payload);
  eventBus.on('cycle:completed', onCycle);

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    eventBus.off('cycle:completed', onCycle);
    res.end();
  });
});

router.post('/auth/register', authLimiter, validateBody(schemas.register), wrap(async (req, res) => {
  const email = req.body.email.trim().toLowerCase();
  const { password, name, preferredActivity, tzOffsetMin } = req.body;

  let existing = await User.findOne({ email }).select('+passwordHash');
  const passwordHash = await bcrypt.hash(password, 10);

  if (existing) {
    if (existing.passwordHash) {
      return res.status(409).json({ error: 'Account already exists. Please sign in.' });
    }
    existing.passwordHash = passwordHash;
    if (name) existing.name = name;
    if (preferredActivity) existing.preferredActivity = preferredActivity;
    if (typeof tzOffsetMin === 'number') existing.tzOffsetMin = tzOffsetMin;
    await existing.save();
  } else {
    existing = await User.create({
      name: name || email.split('@')[0],
      email,
      passwordHash,
      preferredActivity: preferredActivity || 'commute',
      tzOffsetMin: typeof tzOffsetMin === 'number' ? tzOffsetMin : 330,
    });
  }

  res.status(201).json({ token: signToken(existing), user: sanitizeUser(existing) });
}));

router.post('/auth/login', authLimiter, validateBody(schemas.login), wrap(async (req, res) => {
  const email = req.body.email.trim().toLowerCase();
  const { password } = req.body;

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });

  if (!user.passwordHash) {
    user.passwordHash = await bcrypt.hash(password, 10);
    await user.save();
  } else {
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Invalid email or password' });
  }

  res.json({ token: signToken(user), user: sanitizeUser(user) });
}));

router.post('/auth/demo', authLimiter, validateBody(schemas.demo), wrap(async (req, res) => {
  const email = 'demo@aeroroute.local';
  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({
      name: 'Demo Explorer',
      email,
      passwordHash: await bcrypt.hash('demo1234', 10),
      preferredActivity: 'cycling',
      tzOffsetMin: typeof req.body.tzOffsetMin === 'number' ? req.body.tzOffsetMin : 330,
    });
  }

  const count = await Route.countDocuments({ user: user._id });
  if (count === 0) {
    const center = { lat: 28.6139, lng: 77.2090, label: 'India Gate Lawn' };
    let sampleGeom = [];
    let sampleDist = 3.2;
    let sampleDur = 40;
    try {
      const loops = await discoverLoops({ center, activity: 'walking', distanceKm: 3 });
      if (loops[0]) {
        sampleGeom = loops[0].geometry;
        sampleDist = loops[0].distanceKm;
        sampleDur = loops[0].durationMin;
      }
    } catch {
      // Keep center point fallback if OSRM is unavailable
    }
    const sample = await Route.create({
      user: user._id,
      name: 'Morning Park Loop (Sample)',
      activity: 'walking',
      isLoop: true,
      origin: center,
      destination: center,
      geometry: sampleGeom,
      distanceKm: sampleDist,
      durationMin: sampleDur,
    });
    try {
      await Promise.all([
        scoreRoute(sample),
        backfillRouteScores(sample, user.tzOffsetMin),
      ]);
    } catch (e) {
      console.warn('Demo seed scoring failed:', e.message);
    }
  }

  res.json({ token: signToken(user), user: sanitizeUser(user) });
}));

router.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

router.patch('/auth/me', requireAuth, validateBody(schemas.updateProfile), wrap(async (req, res) => {
  const allowed = ['name', 'notify', 'preferredActivity', 'alertThreshold', 'preferredWindow', 'tzOffsetMin'];
  allowed.forEach((k) => {
    if (req.body[k] !== undefined) req.user[k] = req.body[k];
  });
  await req.user.save();
  res.json({ user: sanitizeUser(req.user) });
}));

router.get('/activities', (_req, res) => {
  res.json(ACTIVITY_PROFILES);
});

router.get('/geocode', discoveryLimiter, wrap(async (req, res) => {
  const q = (req.query.q || '').trim();
  if (q.length < 2) return res.json([]);
  const { data } = await axios.get('https://nominatim.openstreetmap.org/search', {
    params: { q, format: 'json', limit: 6, 'accept-language': 'en' },
    headers: { 'User-Agent': 'AntiPollutionRoutes/1.0', 'Accept-Language': 'en' },
    timeout: 8000,
  });
  res.json(
    (data || []).map((item) => ({
      label: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
    }))
  );
}));

router.get('/telemetry', requireAuth, discoveryLimiter, validateQuery(schemas.telemetryQuery), wrap(async (req, res) => {
  const { lat, lng, activity } = req.validatedQuery;
  const resolvedActivity = activity || req.user.preferredActivity || 'commute';
  res.json(await getPointTelemetry(lat, lng, resolvedActivity));
}));

router.post('/discover/routes', requireAuth, discoveryLimiter, validateBody(schemas.discoverRoutes), wrap(async (req, res) => {
  const { origin, destination, activity, preferLongClean } = req.body;
  const routes = await discoverRoutes({ origin, destination, activity, preferLongClean });
  res.json({ activity, preferLongClean, routes });
}));

router.post('/discover/loops', requireAuth, discoveryLimiter, validateBody(schemas.discoverLoops), wrap(async (req, res) => {
  const { center, activity, distanceKm } = req.body;
  const loops = await discoverLoops({ center, activity, distanceKm });
  res.json({ activity, loops });
}));

const loadUserRoute = async (routeId, userId) => {
  if (!mongoose.isValidObjectId(routeId)) {
    const err = new Error('Invalid route id');
    err.status = 400;
    throw err;
  }
  const route = await Route.findOne({ _id: routeId, user: userId });
  if (!route) {
    const err = new Error('Route not found');
    err.status = 404;
    throw err;
  }
  return route;
};

router.get('/routes', requireAuth, wrap(async (req, res) => {
  const routes = await Route.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  const enriched = await Promise.all(
    routes.map(async (r) => {
      const latest = await Score.findOne({ route: r._id }).sort({ ts: -1 }).lean();
      return {
        ...r,
        latest: latest
          ? {
              ...latest,
              category: scoreCategory(latest.score),
              advice: getActivityAdvice(latest.score, r.activity, latest),
            }
          : null,
      };
    })
  );
  res.json(enriched);
}));

router.post('/routes', requireAuth, validateBody(schemas.createRoute), wrap(async (req, res) => {
  const activity = req.body.activity || req.user.preferredActivity || 'commute';
  let geometry = Array.isArray(req.body.geometry) ? req.body.geometry : [];
  let distanceKm = req.body.distanceKm ?? null;
  let durationMin = req.body.durationMin ?? null;

  if (geometry.length < 2 && req.body.origin && req.body.destination) {
    try {
      const discovered = await discoverRoutes({
        origin: req.body.origin,
        destination: req.body.destination,
        activity,
      });
      if (discovered[0]) {
        geometry = discovered[0].geometry;
        if (distanceKm == null) distanceKm = discovered[0].distanceKm;
        if (durationMin == null) durationMin = discovered[0].durationMin;
      }
    } catch {
      // Fall back to direct endpoints if OSRM lookup fails
    }
  }

  const route = await Route.create({
    user: req.user._id,
    name: req.body.name,
    activity,
    origin: req.body.origin,
    destination: req.body.destination,
    geometry,
    distanceKm,
    durationMin,
    isLoop: Boolean(req.body.isLoop),
  });

  let firstScore = null;
  let scoreError = null;
  let backfilled = 0;

  try {
    firstScore = await scoreRoute(route);
  } catch (e) {
    scoreError = e.message;
    console.error('First score failed:', e.message);
  }

  try {
    backfilled = await backfillRouteScores(route, req.user.tzOffsetMin);
  } catch (e) {
    console.warn('Backfill on create failed:', e.message);
  }

  res.status(201).json({ route, firstScore, backfilled, scoreError });
}));

router.patch('/routes/:id', requireAuth, validateBody(schemas.updateRoute), wrap(async (req, res) => {
  const route = await loadUserRoute(req.params.id, req.user._id);
  if (req.body.name) route.name = req.body.name.trim();
  if (req.body.activity && ACTIVITY_PROFILES[req.body.activity]) {
    route.activity = req.body.activity;
  }
  await route.save();
  res.json(route);
}));

router.delete('/routes/:id', requireAuth, wrap(async (req, res) => {
  const route = await loadUserRoute(req.params.id, req.user._id);
  await Route.findByIdAndDelete(route._id);
  await Score.deleteMany({ route: route._id });
  res.sendStatus(204);
}));

router.get('/routes/:id/latest', requireAuth, wrap(async (req, res) => {
  const route = await loadUserRoute(req.params.id, req.user._id);
  const latest = await Score.findOne({ route: route._id }).sort({ ts: -1 }).lean();
  if (!latest) return res.json(null);
  res.json({
    ...latest,
    category: scoreCategory(latest.score),
    advice: getActivityAdvice(latest.score, route.activity, latest),
  });
}));

router.post('/routes/:id/refresh', requireAuth, wrap(async (req, res) => {
  const route = await loadUserRoute(req.params.id, req.user._id);
  const doc = await scoreRoute(route);
  res.json({
    ...doc.toObject(),
    category: scoreCategory(doc.score),
    advice: getActivityAdvice(doc.score, route.activity, doc),
  });
}));

router.get('/routes/:id/slots', requireAuth, wrap(async (req, res) => {
  const route = await loadUserRoute(req.params.id, req.user._id);
  const activity = req.query.activity || route.activity;
  res.json(await slotTable(route._id, req.user.tzOffsetMin, activity));
}));

router.get('/routes/:id/forecast', requireAuth, wrap(async (req, res) => {
  const route = await loadUserRoute(req.params.id, req.user._id);
  const days = Math.max(0, Math.min(4, Number(req.query.days ?? 1)));
  const activity = req.query.activity || route.activity;
  res.json(await forecast(route._id, days, req.user.tzOffsetMin, activity));
}));

router.get('/routes/:id/forecast/summary', requireAuth, wrap(async (req, res) => {
  const route = await loadUserRoute(req.params.id, req.user._id);
  const activity = req.query.activity || route.activity;
  res.json(await multiDaySummary(route._id, req.user.tzOffsetMin, activity));
}));

router.get('/notifications', requireAuth, wrap(async (req, res) => {
  const logs = await NotificationLog.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
  res.json({
    emailConfigured: isEmailConfigured(),
    emailProvider: getEmailProvider(),
    logs,
  });
}));

router.post('/routes/:id/notify-test', requireAuth, wrap(async (req, res) => {
  const route = await loadUserRoute(req.params.id, req.user._id);
  const { best: bestSlot } = await forecast(route._id, 0, req.user.tzOffsetMin, route.activity);
  const time = bestSlot?.time || '06:30';
  const score = bestSlot?.score ?? 25;
  const log = await sendBestTime({
    user: req.user,
    route,
    time,
    score,
    isTest: true,
  });
  res.json(log);
}));

module.exports = router;
