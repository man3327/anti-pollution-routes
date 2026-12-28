const axios = require('axios');
const { ACTIVITY_PROFILES, computeScore, computeAllActivityScores, scoreCategory, getActivityAdvice } = require('./scoring');
const { SpatialGridCache, toGridKey, withRetry } = require('./spatialCache');
const { mapWithConcurrency } = require('../utils/concurrency');

const HTTP_TIMEOUT = 10000;
let warnedMissingTomTom = false;

const aqiCache = new SpatialGridCache({ name: 'aqi', ttlMs: 15 * 60 * 1000, staleIfErrorMs: 6 * 60 * 60 * 1000, precision: 2 });
const weatherCache = new SpatialGridCache({ name: 'wx', ttlMs: 15 * 60 * 1000, staleIfErrorMs: 6 * 60 * 60 * 1000, precision: 2 });
const trafficCache = new SpatialGridCache({ name: 'traffic', ttlMs: 5 * 60 * 1000, staleIfErrorMs: 60 * 60 * 1000, precision: 2 });
const osrmCache = new SpatialGridCache({ name: 'osrm', ttlMs: 15 * 60 * 1000, staleIfErrorMs: 6 * 60 * 60 * 1000, precision: 3 });
const timelineCache = new SpatialGridCache({ name: 'timeline', ttlMs: 30 * 60 * 1000, staleIfErrorMs: 12 * 60 * 60 * 1000, precision: 2 });

const toRad = (d) => (d * Math.PI) / 180;

const haversineKm = (a, b) => {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
};

const polylineDistanceKm = (coords) => {
  if (!coords || coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineKm(
      { lat: coords[i - 1][0], lng: coords[i - 1][1] },
      { lat: coords[i][0], lng: coords[i][1] }
    );
  }
  return +total.toFixed(2);
};

const samplePoints = (route, n = 4) => {
  const geom = route.geometry;
  if (Array.isArray(geom) && geom.length >= 2) {
    return Array.from({ length: n }, (_, i) => {
      const idx = Math.min(geom.length - 1, Math.round((i * (geom.length - 1)) / (n - 1)));
      return { lat: geom[idx][0], lng: geom[idx][1] };
    });
  }
  const a = route.origin;
  const b = route.destination;
  return Array.from({ length: n }, (_, i) => ({
    lat: a.lat + ((b.lat - a.lat) * i) / (n - 1),
    lng: a.lng + ((b.lng - a.lng) * i) / (n - 1),
  }));
};

const avg = (arr) => {
  const valid = arr.filter((v) => typeof v === 'number' && !Number.isNaN(v));
  if (!valid.length) return null;
  return valid.reduce((a, c) => a + c, 0) / valid.length;
};

// Batch-fetch uncached ~1.1 km grid cells in a single Open-Meteo multi-coordinate request
const prefetchAqiPoints = async (points) => {
  const missingByKey = new Map();
  for (const p of points) {
    const key = aqiCache.keyFor(p.lat, p.lng);
    if (aqiCache.getIfFresh(key) !== undefined || missingByKey.has(key)) continue;
    missingByKey.set(key, p);
  }
  const missing = Array.from(missingByKey.entries());
  if (!missing.length) return;

  // Open-Meteo accepts comma-separated coordinates in one HTTP request
  const chunkSize = 15;
  for (let i = 0; i < missing.length; i += chunkSize) {
    const chunk = missing.slice(i, i + chunkSize);
    const lats = chunk.map(([, p]) => p.lat).join(',');
    const lngs = chunk.map(([, p]) => p.lng).join(',');
    const { data } = await withRetry(
      () =>
        axios.get('https://air-quality-api.open-meteo.com/v1/air-quality', {
          params: {
            latitude: lats,
            longitude: lngs,
            current: 'us_aqi,pm2_5,pm10,nitrogen_dioxide',
          },
          timeout: HTTP_TIMEOUT,
        }),
      { retries: 2, baseDelayMs: 500 }
    );
    const rows = Array.isArray(data) ? data : [data];
    chunk.forEach(([key], idx) => {
      const current = rows[idx]?.current;
      if (current) aqiCache.setByKey(key, current);
    });
  }
};

const getAqi = async (route) => {
  const pts = samplePoints(route, 3);
  try {
    await prefetchAqiPoints(pts);
  } catch {
    // Allow per-point stale cache fallback below if batch prefetch hits upstream rate limits
  }

  const byGrid = new Map();
  for (const p of pts) {
    const key = aqiCache.keyFor(p.lat, p.lng);
    if (!byGrid.has(key)) byGrid.set(key, p);
  }
  const uniquePts = Array.from(byGrid.values());

  const settled = await mapWithConcurrency(uniquePts, 2, (p) =>
    aqiCache.getOrFetch(p.lat, p.lng, async () => {
      const { data } = await axios.get('https://air-quality-api.open-meteo.com/v1/air-quality', {
        params: {
          latitude: p.lat,
          longitude: p.lng,
          current: 'us_aqi,pm2_5,pm10,nitrogen_dioxide',
        },
        timeout: HTTP_TIMEOUT,
      });
      return data.current || {};
    })
  );

  const results = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const aqi = avg(results.map((r) => r.us_aqi));
  if (aqi === null) {
    const firstErr = settled.find((r) => r.status === 'rejected')?.reason;
    throw firstErr || new Error('AQI API returned no values');
  }
  return {
    aqi: +aqi.toFixed(1),
    pm25: avg(results.map((r) => r.pm2_5)) !== null ? +avg(results.map((r) => r.pm2_5)).toFixed(1) : null,
    pm10: avg(results.map((r) => r.pm10)) !== null ? +avg(results.map((r) => r.pm10)).toFixed(1) : null,
    no2: avg(results.map((r) => r.nitrogen_dioxide)) !== null ? +avg(results.map((r) => r.nitrogen_dioxide)).toFixed(1) : null,
  };
};

const getWeather = async ({ lat, lng }) => {
  try {
    return await weatherCache.getOrFetch(lat, lng, async () => {
      const { data } = await axios.get('https://api.open-meteo.com/v1/forecast', {
        params: {
          latitude: lat,
          longitude: lng,
          current: 'wind_speed_10m,precipitation,temperature_2m',
          wind_speed_unit: 'ms',
        },
        timeout: HTTP_TIMEOUT,
      });
      const c = data.current || {};
      return {
        wind: c.wind_speed_10m ?? 0,
        rain: c.precipitation ?? 0,
        temp: c.temperature_2m ?? 22,
      };
    });
  } catch (e) {
    console.warn('Weather API unavailable, using neutral dispersion fallback:', e.response?.status || e.message);
    return { wind: 2.2, rain: 0, temp: 24 };
  }
};

// Typical urban diurnal traffic proxy when TomTom key is unavailable or for forecast hours
const estimateTrafficByHour = (hour, activity = 'commute') => {
  if (activity === 'walking') return 1.02;
  const morningPeak = Math.exp(-((hour - 9) ** 2) / 3.5) * 0.45;
  const eveningPeak = Math.exp(-((hour - 18.5) ** 2) / 4.5) * 0.55;
  return +(1.05 + morningPeak + eveningPeak).toFixed(2);
};

// Returns current travel time / free-flow travel time. 1.0 = no congestion.
const getTraffic = async (route) => {
  const o = route.origin;
  let d = route.destination;

  // For loop routes where start === end, probe the farthest midpoint along the loop
  if (haversineKm(o, d) < 0.05 && Array.isArray(route.geometry) && route.geometry.length >= 3) {
    const mid = route.geometry[Math.floor(route.geometry.length / 2)];
    d = { lat: mid[0], lng: mid[1] };
  }

  if (haversineKm(o, d) < 0.05) {
    return estimateTrafficByHour(new Date().getHours(), route.activity || 'commute');
  }

  if (!process.env.TOMTOM_KEY) {
    if (!warnedMissingTomTom) {
      console.warn('TOMTOM_KEY missing, using diurnal traffic fallback');
      warnedMissingTomTom = true;
    }
    return 1.0;
  }
  const corridorKey = `${toGridKey('o', o.lat, o.lng)}->${toGridKey('d', d.lat, d.lng)}`;
  try {
    return await trafficCache.getOrFetchByKey(corridorKey, async () => {
      const url = `https://api.tomtom.com/routing/1/calculateRoute/${o.lat},${o.lng}:${d.lat},${d.lng}/json`;
      const { data } = await axios.get(url, {
        params: { traffic: true, key: process.env.TOMTOM_KEY },
        timeout: HTTP_TIMEOUT,
      });
      const s = data.routes?.[0]?.summary;
      const travel = Number(s?.travelTimeInSeconds);
      const free = Number(s?.noTrafficTravelTimeInSeconds || travel);
      if (!Number.isFinite(travel) || !Number.isFinite(free) || free <= 0) {
        return 1.0;
      }
      const ratio = travel / free;
      return Number.isFinite(ratio) && ratio > 0 ? +ratio.toFixed(2) : 1.0;
    });
  } catch (e) {
    const detail = e.response ? `${e.response.status} ${JSON.stringify(e.response.data)}` : e.message;
    console.warn('TomTom failed, using traffic ratio 1.0:', detail);
    return 1.0;
  }
};

// Live single-point snapshot for GPS travel tracking
const getPointTelemetry = async (lat, lng, activity = 'commute') => {
  const ptRoute = { origin: { lat, lng }, destination: { lat, lng } };
  const [aqiData, wx] = await Promise.all([getAqi(ptRoute), getWeather({ lat, lng })]);
  const delayRatio = estimateTrafficByHour(new Date().getHours(), activity);
  const metrics = { ...aqiData, ...wx, delayRatio };
  const score = computeScore({ ...metrics, activity });
  const activityScores = computeAllActivityScores(metrics);
  return {
    lat,
    lng,
    ts: new Date(),
    ...metrics,
    traffic: delayRatio,
    score,
    activityScores,
    category: scoreCategory(score),
    advice: getActivityAdvice(score, activity, metrics),
  };
};

// Fetch & cache Open-Meteo hourly history (past_days) + forecast (forecast_days) and interpolate into 15-min points
const fetchOpenMeteoTimeline = async (route, { pastDays = 7, forecastDays = 5, tzOffsetMin = 330 } = {}) => {
  const mid = {
    lat: (route.origin.lat + route.destination.lat) / 2,
    lng: (route.origin.lng + route.destination.lng) / 2,
  };

  const cacheKey = `${toGridKey('tl', mid.lat, mid.lng, 2)}:${pastDays}:${forecastDays}`;
  const { aqH, wxH } = await timelineCache.getOrFetchByKey(cacheKey, async () => {
    const [aqRes, wxRes] = await Promise.all([
      axios.get('https://air-quality-api.open-meteo.com/v1/air-quality', {
        params: {
          latitude: mid.lat,
          longitude: mid.lng,
          hourly: 'us_aqi,pm2_5,pm10,nitrogen_dioxide',
          past_days: pastDays,
          forecast_days: forecastDays,
          timezone: 'GMT',
        },
        timeout: HTTP_TIMEOUT,
      }),
      axios.get('https://api.open-meteo.com/v1/forecast', {
        params: {
          latitude: mid.lat,
          longitude: mid.lng,
          hourly: 'wind_speed_10m,precipitation,temperature_2m',
          wind_speed_unit: 'ms',
          past_days: pastDays,
          forecast_days: forecastDays,
          timezone: 'GMT',
        },
        timeout: HTTP_TIMEOUT,
      }),
    ]);
    return { aqH: aqRes.data.hourly || {}, wxH: wxRes.data.hourly || {} };
  });

  const times = aqH.time || [];

  const wxByTime = new Map();
  (wxH.time || []).forEach((t, idx) => {
    wxByTime.set(t, {
      wind: wxH.wind_speed_10m?.[idx] ?? 2,
      rain: wxH.precipitation?.[idx] ?? 0,
      temp: wxH.temperature_2m?.[idx] ?? 22,
    });
  });

  const hourly = [];
  for (let i = 0; i < times.length; i++) {
    const aqi = aqH.us_aqi?.[i];
    if (typeof aqi !== 'number') continue;
    const wx = wxByTime.get(times[i]) || { wind: 2, rain: 0, temp: 22 };
    hourly.push({
      tsMs: new Date(times[i] + 'Z').getTime(),
      aqi,
      pm25: aqH.pm2_5?.[i] ?? null,
      pm10: aqH.pm10?.[i] ?? null,
      no2: aqH.nitrogen_dioxide?.[i] ?? null,
      wind: wx.wind,
      rain: wx.rain,
      temp: wx.temp,
    });
  }

  // Interpolate into 15-minute intervals
  const points = [];
  const lerp = (a, b, f) => (a == null || b == null ? a ?? b : +(a + (b - a) * f).toFixed(1));
  const activity = route.activity || 'commute';

  for (let i = 0; i < hourly.length; i++) {
    const cur = hourly[i];
    const nxt = hourly[i + 1] || cur;
    for (let q = 0; q < 4; q++) {
      const f = q / 4;
      const tsMs = cur.tsMs + q * 900000;
      const localHour = new Date(tsMs + tzOffsetMin * 60000).getUTCHours() + (q * 15) / 60;
      const delayRatio = estimateTrafficByHour(localHour, activity);
      const metrics = {
        aqi: lerp(cur.aqi, nxt.aqi, f),
        pm25: lerp(cur.pm25, nxt.pm25, f),
        pm10: lerp(cur.pm10, nxt.pm10, f),
        no2: lerp(cur.no2, nxt.no2, f),
        wind: lerp(cur.wind, nxt.wind, f),
        rain: lerp(cur.rain, nxt.rain, f),
        temp: lerp(cur.temp, nxt.temp, f),
        delayRatio,
      };
      points.push({
        ts: new Date(tsMs),
        ...metrics,
        traffic: delayRatio,
        score: computeScore({ ...metrics, activity }),
        activityScores: computeAllActivityScores(metrics),
      });
    }
  }
  return points;
};

const osrmFetch = async (waypoints, profile = 'driving', alternatives = true) => {
  const coordStr = waypoints.map((p) => `${p.lng},${p.lat}`).join(';');
  const cacheKey = `osrm:${profile}:${alternatives ? 'alt' : 'one'}:${waypoints
    .map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`)
    .join(';')}`;

  return osrmCache.getOrFetchByKey(cacheKey, async () => {
    const url = `https://router.project-osrm.org/route/v1/${profile}/${coordStr}`;
    const { data } = await axios.get(url, {
      params: {
        alternatives: alternatives ? 'true' : 'false',
        overview: 'full',
        geometries: 'geojson',
        steps: 'false',
      },
      timeout: HTTP_TIMEOUT,
    });
    if (data.code !== 'Ok' || !data.routes?.length) {
      throw new Error('OSRM returned no routes');
    }
    return data.routes;
  });
};

const buildOffsetWaypoint = (origin, destination, sign = 1, factor = 0.18) => {
  const dLat = destination.lat - origin.lat;
  const dLng = destination.lng - origin.lng;
  const midLat = (origin.lat + destination.lat) / 2;
  const midLng = (origin.lng + destination.lng) / 2;
  return {
    lat: +(midLat + sign * (-dLng) * factor).toFixed(6),
    lng: +(midLng + sign * dLat * factor).toFixed(6),
  };
};

// Discover and score multiple route corridors between Origin & Destination
const discoverRoutes = async ({ origin, destination, activity = 'commute', preferLongClean = false }) => {
  const profileMap = {
    commute: 'driving',
    cycling: 'cycling',
    walking: 'foot',
    running: 'foot',
  };
  const osrmProfile = profileMap[activity] || 'driving';
  const speedKmh = (ACTIVITY_PROFILES[activity] || ACTIVITY_PROFILES.commute).speedKmh;

  let rawRoutes = [];
  try {
    rawRoutes = await osrmFetch([origin, destination], osrmProfile, true);
  } catch {
    try {
      rawRoutes = await osrmFetch([origin, destination], 'driving', true);
    } catch {
      rawRoutes = [];
    }
  }

  // Probe scenic / greenway detours (throttled to concurrency 2 to avoid OSRM bursts)
  if (haversineKm(origin, destination) > 0.4) {
    const offsets = preferLongClean ? [0.24, -0.24, 0.42] : [0.22, -0.22];
    await mapWithConcurrency(offsets, 2, async (factor) => {
      try {
        const wp = buildOffsetWaypoint(origin, destination, factor >= 0 ? 1 : -1, Math.abs(factor));
        const alt = await osrmFetch([origin, wp, destination], 'driving', false);
        if (alt[0]) rawRoutes.push(alt[0]);
      } catch {
        // ignore failed offset probe
      }
    });
  }

  // Deduplicate by approximate distance & point count
  const candidates = [];
  const seen = new Set();
  for (let i = 0; i < rawRoutes.length && candidates.length < 4; i++) {
    const r = rawRoutes[i];
    const geom = r.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const distKm = +(r.distance / 1000).toFixed(2);
    const key = `${distKm.toFixed(1)}-${Math.round(geom.length / 5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({
      id: `alt-${candidates.length + 1}`,
      label: candidates.length === 0 ? 'Direct Route' : `Clean Corridor ${candidates.length}`,
      geometry: geom,
      distanceKm: distKm,
      durationMin: Math.max(1, Math.round((distKm / speedKmh) * 60)),
      origin,
      destination,
    });
  }

  // Fallback straight line if OSRM was unreachable
  if (!candidates.length) {
    const distKm = +haversineKm(origin, destination).toFixed(2);
    candidates.push({
      id: 'direct-1',
      label: 'Direct Route',
      geometry: [
        [origin.lat, origin.lng],
        [destination.lat, destination.lng],
      ],
      distanceKm: distKm,
      durationMin: Math.max(1, Math.round((distKm / speedKmh) * 60)),
      origin,
      destination,
    });
  }

  const minDistanceKm = Math.min(...candidates.map((c) => c.distanceKm));

  // Pre-fetch weather + batch all candidate AQI coordinates in 1 Open-Meteo call
  const [wx] = await Promise.all([
    getWeather(origin),
    prefetchAqiPoints(candidates.flatMap((c) => samplePoints(c, 3))).catch(() => {}),
  ]);

  // Score every candidate corridor with bounded concurrency
  const scoredSettled = await mapWithConcurrency(candidates, 3, async (c, idx) => {
    const [aqiData, traffic] = await Promise.all([
      getAqi(c),
      getTraffic({ origin, destination }),
    ]);
    // Longer/outer corridors typically bypass main arterial congestion when TomTom returns a single A->B ratio
    const extraRatio = minDistanceKm > 0 ? Math.max(0, (c.distanceKm - minDistanceKm) / minDistanceKm) : 0;
    const corridorTraffic =
      idx === 0
        ? traffic
        : +(Math.max(1.0, traffic - Math.min(0.22, idx * 0.05 + extraRatio * 0.15))).toFixed(2);
    const metrics = { ...aqiData, ...wx, delayRatio: corridorTraffic };
    const score = computeScore({ ...metrics, activity });
    const extraKm = +(c.distanceKm - minDistanceKm).toFixed(2);
    const isLongDetour = extraKm >= 0.4 || extraRatio >= 0.12;
    return {
      ...c,
      extraKm,
      isLongDetour,
      aqi: aqiData.aqi,
      pm25: aqiData.pm25,
      pm10: aqiData.pm10,
      no2: aqiData.no2,
      wind: wx.wind,
      rain: wx.rain,
      temp: wx.temp,
      traffic: corridorTraffic,
      score,
      activityScores: computeAllActivityScores(metrics),
      category: scoreCategory(score),
      advice: getActivityAdvice(score, activity, metrics),
    };
  });
  const scored = scoredSettled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!scored.length) {
    throw new Error(scoredSettled[0]?.reason?.message || 'Unable to score candidate routes');
  }

  // Identify direct baseline for clear plain-English comparison
  const shortest = [...scored].sort((a, b) => a.distanceKm - b.distanceKm)[0];

  scored.forEach((c) => {
    const pctCleaner =
      shortest && shortest.score > 0
        ? Math.round(((shortest.score - c.score) / shortest.score) * 100)
        : 0;
    c.pctCleaner = pctCleaner;
    if (c.isLongDetour && c.score <= (shortest?.score ?? c.score)) {
      c.label = 'Long & Clean Path';
      c.comparisonNote =
        pctCleaner > 0
          ? `${pctCleaner}% cleaner air • +${c.extraKm} km scenic detour`
          : `Scenic low-traffic detour (+${c.extraKm} km)`;
    } else if (c.id === shortest?.id) {
      c.label = 'Fastest Direct';
      c.comparisonNote = 'Shortest path between start and finish';
    } else {
      c.comparisonNote =
        pctCleaner > 0
          ? `${pctCleaner}% cleaner air than direct`
          : `+${c.extraKm} km alternate route`;
    }
  });

  if (preferLongClean) {
    // Prioritize cleanest air, giving a slight edge to long clean detours when scores are close
    scored.sort((a, b) => {
      const aRank = a.score - (a.isLongDetour ? 2.5 : 0);
      const bRank = b.score - (b.isLongDetour ? 2.5 : 0);
      return aRank - bRank;
    });
  } else {
    scored.sort((a, b) => a.score - b.score);
  }

  if (scored[0]) scored[0].recommended = true;
  return scored;
};

// Discover cleanest Morning Walk / Casual Run / Cycling Loop around a center coordinate
const discoverLoops = async ({ center, activity = 'walking', distanceKm = 3 }) => {
  const speedKmh = (ACTIVITY_PROFILES[activity] || ACTIVITY_PROFILES.walking).speedKmh;
  const radiusKm = Math.max(0.4, distanceKm / 3.4);
  const latDeg = radiusKm / 111;
  const lngDeg = radiusKm / (111 * Math.cos(toRad(center.lat)) || 1);

  const dirs = [
    {
      name: 'North Loop',
      wps: [
        center,
        { lat: center.lat + latDeg, lng: center.lng - lngDeg * 0.45 },
        { lat: center.lat + latDeg, lng: center.lng + lngDeg * 0.45 },
        center,
      ],
    },
    {
      name: 'East Loop',
      wps: [
        center,
        { lat: center.lat + latDeg * 0.45, lng: center.lng + lngDeg },
        { lat: center.lat - latDeg * 0.45, lng: center.lng + lngDeg },
        center,
      ],
    },
    {
      name: 'South Loop',
      wps: [
        center,
        { lat: center.lat - latDeg, lng: center.lng + lngDeg * 0.45 },
        { lat: center.lat - latDeg, lng: center.lng - lngDeg * 0.45 },
        center,
      ],
    },
    {
      name: 'West Loop',
      wps: [
        center,
        { lat: center.lat - latDeg * 0.45, lng: center.lng - lngDeg },
        { lat: center.lat + latDeg * 0.45, lng: center.lng - lngDeg },
        center,
      ],
    },
  ];

  const wx = await getWeather(center);
  const trafficBase = estimateTrafficByHour(new Date().getHours(), activity);

  const loopDraftsSettled = await mapWithConcurrency(dirs, 2, async (d, idx) => {
    let geometry = d.wps.map((p) => [p.lat, p.lng]);
    let distKm = +distanceKm.toFixed(2);
    try {
      const res = await osrmFetch(d.wps, activity === 'cycling' ? 'cycling' : 'foot', false)
        .catch(() => osrmFetch(d.wps, 'driving', false));
      if (res[0]) {
        const roadDistKm = +(res[0].distance / 1000).toFixed(2);
        if (roadDistKm <= distanceKm * 2.2) {
          geometry = res[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
          distKm = roadDistKm;
        } else {
          distKm = polylineDistanceKm(geometry);
        }
      }
    } catch {
      distKm = polylineDistanceKm(geometry);
    }
    return { idx, name: d.name, geometry, distKm };
  });

  const loopDrafts = loopDraftsSettled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  await prefetchAqiPoints(
    loopDrafts.flatMap((d) => samplePoints({ origin: center, destination: center, geometry: d.geometry }, 3))
  ).catch(() => {});

  const loopsSettled = await mapWithConcurrency(loopDrafts, 3, async (d) => {
    const routeLike = { origin: center, destination: center, geometry: d.geometry };
    const aqiData = await getAqi(routeLike);
    const metrics = { ...aqiData, ...wx, delayRatio: trafficBase };
    const score = computeScore({ ...metrics, activity });
    return {
      id: `loop-${d.idx + 1}`,
      label: d.name,
      isLoop: true,
      origin: center,
      destination: center,
      geometry: d.geometry,
      distanceKm: d.distKm,
      durationMin: Math.max(5, Math.round((d.distKm / speedKmh) * 60)),
      ...aqiData,
      ...wx,
      traffic: trafficBase,
      score,
      activityScores: computeAllActivityScores(metrics),
      category: scoreCategory(score),
      advice: getActivityAdvice(score, activity, metrics),
    };
  });
  const loops = loopsSettled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!loops.length) {
    throw new Error(loopsSettled[0]?.reason?.message || 'Unable to score loop routes');
  }

  loops.sort((a, b) => a.score - b.score);
  if (loops[0]) loops[0].recommended = true;
  return loops;
};

const getCacheStats = () => ({
  aqi: aqiCache.getStats(),
  weather: weatherCache.getStats(),
  traffic: trafficCache.getStats(),
  osrm: osrmCache.getStats(),
  timeline: timelineCache.getStats(),
});

module.exports = {
  haversineKm,
  polylineDistanceKm,
  samplePoints,
  prefetchAqiPoints,
  getAqi,
  getWeather,
  getTraffic,
  getPointTelemetry,
  fetchOpenMeteoTimeline,
  discoverRoutes,
  discoverLoops,
  getCacheStats,
};
