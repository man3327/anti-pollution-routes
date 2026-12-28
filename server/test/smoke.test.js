const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { computeScore, computeAllActivityScores, scoreCategory } = require('../src/engine/scoring');
const { slotOf, build, best } = require('../src/workers/forecast');
const { haversineKm, samplePoints, getTraffic, getCacheStats } = require('../src/engine/providers');
const { SpatialGridCache, toGridKey } = require('../src/engine/spatialCache');
const { mapWithConcurrency } = require('../src/utils/concurrency');
const { processRoutesBatch } = require('../src/workers/scheduler');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');
const { getEmailProvider, isEmailConfigured, sendBestTime } = require('../src/notify/mailer');
const NotificationLog = require('../src/models/NotificationLog');
const User = require('../src/models/User');
const apiRouter = require('../src/routes/api');

const withTestServer = async (fn) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
};

test('scoring engine produces bounded activity-aware scores', () => {
  const clean = computeScore({ aqi: 18, pm25: 5, no2: 8, delayRatio: 1.0, wind: 4, rain: 0, activity: 'walking' });
  const polluted = computeScore({ aqi: 210, pm25: 68, no2: 80, delayRatio: 2.1, wind: 0.4, rain: 0, activity: 'cycling' });
  assert.ok(clean >= 0 && clean < 25, `expected clean < 25, got ${clean}`);
  assert.ok(polluted > 70 && polluted <= 100, `expected polluted > 70, got ${polluted}`);

  const all = computeAllActivityScores({ aqi: 85, pm25: 25, no2: 45, delayRatio: 1.7, wind: 1.5, rain: 0, temp: 24 });
  assert.equal(typeof all.commute, 'number');
  assert.equal(typeof all.cycling, 'number');
  assert.equal(typeof all.walking, 'number');
  assert.equal(typeof all.running, 'number');
  assert.equal(scoreCategory(clean).level, 'clean');
  assert.equal(scoreCategory(polluted).level, 'poor');
});

test('15-minute slot aggregation builds 96 intervals and finds cleanest slot', () => {
  const base = Date.UTC(2026, 11, 10, 0, 30); // 00:30 UTC -> 06:00 IST (offset +330)
  assert.equal(slotOf(new Date(base), 330), 24);

  const rows = [
    { ts: new Date(base), score: 22.4, aqi: 30, wind: 3, rain: 0, temp: 18 },
    { ts: new Date(base + 15 * 60000), score: 18.2, aqi: 24, wind: 3.5, rain: 0, temp: 18 },
    { ts: new Date(base + 4 * 3600000), score: 61.5, aqi: 120, wind: 1, rain: 0, temp: 24 },
  ];
  const table = build(rows, 330);
  assert.equal(table.length, 96);
  assert.equal(table[24].time, '06:00');
  assert.equal(table[25].time, '06:15');
  assert.equal(best(table).slot, 25);
  assert.equal(best(table).score, 18.2);
});

test('providers geometry helpers compute distance and sample points', () => {
  const route = {
    origin: { lat: 28.6139, lng: 77.209 },
    destination: { lat: 28.6304, lng: 77.2177 },
  };
  const d = haversineKm(route.origin, route.destination);
  assert.ok(d > 1.5 && d < 3.0, `unexpected distance ${d}`);
  const pts = samplePoints(route, 4);
  assert.equal(pts.length, 4);
  assert.equal(pts[0].lat, route.origin.lat);
  assert.equal(pts[3].lat, route.destination.lat);
});

test('getTraffic never returns NaN for loop routes (origin === destination)', async () => {
  const loopRoute = {
    origin: { lat: 27.5855, lng: 77.7005 },
    destination: { lat: 27.5855, lng: 77.7005 },
    activity: 'walking',
  };
  const ratio = await getTraffic(loopRoute);
  assert.equal(typeof ratio, 'number');
  assert.ok(Number.isFinite(ratio) && ratio >= 1.0, `expected finite ratio >= 1, got ${ratio}`);
});

test('API router mounts expected endpoints', () => {
  const paths = apiRouter.stack.filter((l) => l.route).map((l) => l.route.path);
  for (const expected of [
    '/health',
    '/auth/register',
    '/auth/login',
    '/auth/demo',
    '/discover/routes',
    '/discover/loops',
    '/telemetry',
    '/routes',
    '/routes/:id/slots',
    '/routes/:id/forecast',
    '/routes/:id/forecast/summary',
    '/routes/:id/notify-test',
  ]) {
    assert.ok(paths.includes(expected), `missing route ${expected}`);
  }
});

test('SpatialGridCache snaps nearby coordinates, coalesces in-flight calls, and evicts LRU', async () => {
  assert.equal(toGridKey('aqi', 28.6139, 77.2091, 2), 'aqi:28.61:77.21');
  assert.equal(toGridKey('aqi', 28.6144, 77.2088, 2), 'aqi:28.61:77.21');
  assert.notEqual(toGridKey('aqi', 28.6601, 77.2091, 2), 'aqi:28.61:77.21');

  const cache = new SpatialGridCache({ name: 'test', ttlMs: 1000, maxEntries: 2, precision: 2 });
  let fetches = 0;

  // 8 concurrent calls inside the same ~1 km cell -> singleflight coalesces to 1 upstream call
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      cache.getOrFetch(28.611 + i * 0.0002, 77.211, async () => {
        fetches += 1;
        await new Promise((r) => setTimeout(r, 20));
        return { aqi: 42 };
      })
    )
  );
  assert.equal(fetches, 1);
  assert.equal(results.length, 8);
  assert.equal(cache.getStats().coalesced, 7);

  // Subsequent warm read hits cache directly
  await cache.getOrFetch(28.612, 77.212, async () => {
    fetches += 1;
    return { aqi: 99 };
  });
  assert.equal(fetches, 1);
  assert.equal(cache.getStats().hits, 1);

  // LRU maxEntries cap (2 entries)
  await cache.getOrFetch(19.07, 72.87, async () => ({ aqi: 55 }));
  await cache.getOrFetch(12.97, 77.59, async () => ({ aqi: 30 }));
  assert.equal(cache.getStats().entries, 2);

  // Global provider cache stats shape check
  const stats = getCacheStats();
  assert.ok(stats.aqi && stats.weather && stats.traffic);
});

test('mapWithConcurrency & processRoutesBatch enforce max concurrency and isolate failures', async () => {
  let active = 0;
  let maxActive = 0;
  const items = [1, 2, 3, 4, 5, 6, 7];

  const settled = await mapWithConcurrency(items, 2, async (n) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 15));
    active -= 1;
    if (n === 4) throw new Error('boom');
    return n * 10;
  });

  assert.ok(maxActive <= 2 && maxActive >= 1, `expected maxActive <= 2, got ${maxActive}`);
  assert.equal(settled[0].value, 10);
  assert.equal(settled[3].status, 'rejected');
  assert.equal(settled[6].value, 70);

  const routes = [{ _id: 'r1' }, { _id: 'r2' }, { _id: 'r3' }];
  const summary = await processRoutesBatch(routes, {
    concurrency: 2,
    scorer: async (r) => {
      if (r._id === 'r2') throw new Error('transient');
    },
    notifier: async () => {},
  });
  assert.deepEqual(summary, { total: 3, succeeded: 2, failed: 1 });
});

test('HTTP integration: Zod validation, auth guard, security headers, and ObjectId check', async () => {
  await withTestServer(async (baseUrl) => {
    // 1. Security headers + health shape
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.ok(healthRes.headers.get('x-content-type-options') === 'nosniff');
    const healthBody = await healthRes.json();
    assert.ok(healthBody.cache && healthBody.scheduler);

    // 2. Activities metadata endpoint
    const actRes = await fetch(`${baseUrl}/api/activities`);
    assert.equal(actRes.status, 200);
    const acts = await actRes.json();
    assert.ok(acts.cycling && acts.walking && acts.running && acts.commute);

    // 3. Zod validation rejects invalid register payload before hitting DB
    const badReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', password: '123' }),
    });
    assert.equal(badReg.status, 400);
    const badRegBody = await badReg.json();
    assert.ok(badRegBody.error.includes('email'));

    // 4. Protected routes require valid JWT
    const unauth = await fetch(`${baseUrl}/api/routes`);
    assert.equal(unauth.status, 401);

    // 5. Authenticated request with invalid route ObjectId returns 400 (stub User.findById)
    const origFindById = User.findById;
    User.findById = async () => ({
      _id: '507f1f77bcf86cd799439011',
      email: 'test@example.com',
      preferredActivity: 'cycling',
    });
    try {
      const token = signToken({ _id: '507f1f77bcf86cd799439011', email: 'test@example.com' });
      const badIdRes = await fetch(`${baseUrl}/api/routes/not-an-id/slots`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(badIdRes.status, 400);

      const badDiscoverRes = await fetch(`${baseUrl}/api/discover/routes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          origin: { lat: 999, lng: 77 },
          destination: { lat: 28.6, lng: 77.2 },
        }),
      });
      assert.equal(badDiscoverRes.status, 400);
    } finally {
      User.findById = origFindById;
    }
  });
});

test('HTTPS mailer detects Resend/Brevo keys and falls back to in-app log without crashing', async () => {
  const prevResend = process.env.RESEND_API_KEY;
  const prevBrevo = process.env.BREVO_API_KEY;
  const origCreate = NotificationLog.create;

  try {
    delete process.env.RESEND_API_KEY;
    delete process.env.BREVO_API_KEY;
    assert.equal(getEmailProvider(), null);
    assert.equal(isEmailConfigured(), false);

    let savedDoc = null;
    NotificationLog.create = async (doc) => {
      savedDoc = doc;
      return doc;
    };
    const log = await sendBestTime({
      user: { _id: '507f1f77bcf86cd799439011', email: 'runner@example.com', name: 'Runner' },
      route: { _id: '507f1f77bcf86cd799439012', name: 'Park Loop', activity: 'running' },
      time: '06:15',
      score: 21.5,
      isTest: true,
    });
    assert.equal(log.status, 'skipped_no_api_key');
    assert.equal(savedDoc.bestTime, '06:15');

    process.env.RESEND_API_KEY = 're_test_123';
    assert.equal(getEmailProvider(), 'resend');
    assert.equal(isEmailConfigured(), true);

    delete process.env.RESEND_API_KEY;
    process.env.BREVO_API_KEY = 'xkeysib_test_123';
    assert.equal(getEmailProvider(), 'brevo');
  } finally {
    NotificationLog.create = origCreate;
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
    else delete process.env.RESEND_API_KEY;
    if (prevBrevo !== undefined) process.env.BREVO_API_KEY = prevBrevo;
    else delete process.env.BREVO_API_KEY;
  }
});
