const router = require('express').Router();
const bcrypt = require('bcryptjs');
const axios = require('axios');
const mongoose = require('mongoose');
const User = require('../models/User');
const Route = require('../models/Route');
const Score = require('../models/Score');
const NotificationLog = require('../models/NotificationLog');
const { signToken, requireAuth } = require('../middleware/auth');
const { ACTIVITY_PROFILES, scoreCategory, getActivityAdvice } = require('../engine/scoring');
const { getPointTelemetry, discoverRoutes, discoverLoops, getCacheStats } = require('../engine/providers');
const { slotTable, forecast, multiDaySummary, backfillRouteScores } = require('../workers/forecast');
const { scoreRoute, getStatus } = require('../workers/scheduler');
const { isSmtpConfigured, sendBestTime } = require('../notify/mailer');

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

// Health check for deployments (Render, Docker, Railway, Fly)
router.get('/health', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    ok: dbReady,
    db: dbReady ? 'connected' : 'disconnected',
    scheduler: getStatus(),
    cache: getCacheStats(),
    smtpConfigured: isSmtpConfigured(),
    timestamp: new Date().toISOString(),
  });
});

// Auth endpoints
router.post('/auth/register', wrap(async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';
  const name = (req.body.name || '').trim();
  if (!email || !password || password.length < 6) {
    return res.status(400).json({ error: 'Valid email and password (min 6 chars) are required' });
  }

  let existing = await User.findOne({ email }).select('+passwordHash');
  const passwordHash = await bcrypt.hash(password, 10);

  if (existing) {
    if (existing.passwordHash) {
      return res.status(409).json({ error: 'Account already exists. Please sign in.' });
    }
    // Claim legacy passwordless MVP account
    existing.passwordHash = passwordHash;
    if (name) existing.name = name;
    if (req.body.preferredActivity) existing.preferredActivity = req.body.preferredActivity;
    if (typeof req.body.tzOffsetMin === 'number') existing.tzOffsetMin = req.body.tzOffsetMin;
    await existing.save();
  } else {
    existing = await User.create({
      name: name || email.split('@')[0],
      email,
      passwordHash,
      preferredActivity: req.body.preferredActivity || 'commute',
      tzOffsetMin: typeof req.body.tzOffsetMin === 'number' ? req.body.tzOffsetMin : 330,
    });
  }

  res.status(201).json({ token: signToken(existing), user: sanitizeUser(existing) });
}));

router.post('/auth/login', wrap(async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });

  // Upgrade legacy email-only user seamlessly if they have no password set yet
  if (!user.passwordHash) {
    user.passwordHash = await bcrypt.hash(password, 10);
    await user.save();
  } else {
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Invalid email or password' });
  }

  res.json({ token: signToken(user), user: sanitizeUser(user) });
}));

router.post('/auth/demo', wrap(async (req, res) => {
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

  // Seed one sample route with real loop geometry if demo user has none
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
      // fall back to center coordinates if OSRM is unreachable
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

router.patch('/auth/me', requireAuth, wrap(async (req, res) => {
  const allowed = ['name', 'notify', 'preferredActivity', 'alertThreshold', 'preferredWindow', 'tzOffsetMin'];
  allowed.forEach((k) => {
    if (req.body[k] !== undefined) req.user[k] = req.body[k];
  });
  await req.user.save();
  res.json({ user: sanitizeUser(req.user) });
}));

// Activity profiles metadata
router.get('/activities', (_req, res) => {
  res.json(ACTIVITY_PROFILES);
});

// Place search / Geocoding proxy (Nominatim OpenStreetMap, forced English labels)
router.get('/geocode', wrap(async (req, res) => {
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

// Live GPS point telemetry while traveling
router.get('/telemetry', requireAuth, wrap(async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const activity = req.query.activity || req.user.preferredActivity || 'commute';
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return res.status(400).json({ error: 'Valid lat and lng query params required' });
  }
  const snap = await getPointTelemetry(lat, lng, activity);
  res.json(snap);
}));

// Smart Route Discovery: compare corridors between A and B
router.post('/discover/routes', requireAuth, wrap(async (req, res) => {
  const { origin, destination, activity = 'commute', preferLongClean = false } = req.body;
  if (!origin?.lat || !origin?.lng || !destination?.lat || !destination?.lng) {
    return res.status(400).json({ error: 'Origin and destination coordinates are required' });
  }
  const routes = await discoverRoutes({ origin, destination, activity, preferLongClean });
  res.json({ activity, preferLongClean, routes });
}));

// Clean-air Loop Generator for Morning Walkers, Casual Runners, and Cyclists
router.post('/discover/loops', requireAuth, wrap(async (req, res) => {
  const { center, activity = 'walking', distanceKm = 3 } = req.body;
  if (!center?.lat || !center?.lng) {
    return res.status(400).json({ error: 'Center coordinate is required' });
  }
  const loops = await discoverLoops({
    center,
    activity,
    distanceKm: Math.max(1, Math.min(25, Number(distanceKm) || 3)),
  });
  res.json({ activity, loops });
}));

// Helper to verify route ownership
const loadUserRoute = async (routeId, userId) => {
  const route = await Route.findOne({ _id: routeId, user: userId });
  if (!route) {
    const err = new Error('Route not found');
    err.status = 404;
    throw err;
  }
  return route;
};

// Monitored Routes CRUD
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

router.post('/routes', requireAuth, wrap(async (req, res) => {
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
      // keep direct endpoints if OSRM lookup fails
    }
  }

  const payload = {
    user: req.user._id,
    name: req.body.name,
    activity,
    origin: req.body.origin,
    destination: req.body.destination,
    geometry,
    distanceKm,
    durationMin,
    isLoop: Boolean(req.body.isLoop),
  };

  const route = await Route.create(payload);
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

router.patch('/routes/:id', requireAuth, wrap(async (req, res) => {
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

// Route Scores, 15-min Slots & Multi-Day Forecasts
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

// Notification logs & test alert
router.get('/notifications', requireAuth, wrap(async (req, res) => {
  const logs = await NotificationLog.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
  res.json({ smtpConfigured: isSmtpConfigured(), logs });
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
