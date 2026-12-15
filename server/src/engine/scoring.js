const norm = (v, lo, hi) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

const ACTIVITY_PROFILES = {
  commute: {
    key: 'commute',
    label: 'Daily Commute',
    speedKmh: 28,
    idealWindow: [7, 21],
    inhalationMultiplier: 1.0,
    weights: { air: 0.58, traffic: 0.27, weather: 0.15 },
    description: 'Balances overall AQI, congestion exhaust, and dispersion.',
  },
  cycling: {
    key: 'cycling',
    label: 'Cyclist',
    speedKmh: 18,
    idealWindow: [5, 10],
    inhalationMultiplier: 2.8,
    weights: { air: 0.56, traffic: 0.34, weather: 0.10 },
    description: 'Weights roadside traffic exhaust and PM2.5 heavily for high-ventilation rides.',
  },
  walking: {
    key: 'walking',
    label: 'Morning Walk',
    speedKmh: 4.8,
    idealWindow: [5, 9],
    inhalationMultiplier: 1.6,
    weights: { air: 0.68, traffic: 0.20, weather: 0.12 },
    description: 'Prioritizes crisp, low-particulate air and comfortable walking conditions.',
  },
  running: {
    key: 'running',
    label: 'Casual Run',
    speedKmh: 9.5,
    idealWindow: [5, 9],
    inhalationMultiplier: 3.5,
    weights: { air: 0.64, traffic: 0.26, weather: 0.10 },
    description: 'Protects deep lung intake during cardio with strict AQI, NO2, and thermal checks.',
  },
};

const computeScore = ({
  aqi = 50,
  pm25 = null,
  pm10 = null,
  no2 = null,
  delayRatio = 1.0,
  wind = 0,
  rain = 0,
  temp = 22,
  activity = 'commute',
}) => {
  const profile = ACTIVITY_PROFILES[activity] || ACTIVITY_PROFILES.commute;
  const aqiN = norm(aqi, 0, 300);

  let airN = aqiN;
  if (typeof pm25 === 'number' || typeof no2 === 'number' || typeof pm10 === 'number') {
    const pm25N = typeof pm25 === 'number' ? norm(pm25, 0, 75) : aqiN;
    const pm10N = typeof pm10 === 'number' ? norm(pm10, 0, 150) : aqiN;
    const no2N = typeof no2 === 'number' ? norm(no2, 0, 120) : aqiN;
    airN = 0.45 * aqiN + 0.30 * pm25N + 0.10 * pm10N + 0.15 * no2N;
  }

  const trafficN = norm(delayRatio, 1.0, 2.5);
  const weatherDispersionN = 0.7 * (100 - norm(wind, 0, 8)) + 0.3 * (100 - norm(rain, 0, 5));

  let raw =
    profile.weights.air * airN +
    profile.weights.traffic * trafficN +
    profile.weights.weather * weatherDispersionN;

  // Outdoor exposure comfort & breathing penalties for active travel
  if (activity === 'cycling' || activity === 'walking' || activity === 'running') {
    if (rain > 1.5) raw += activity === 'walking' ? 8 : 6;
    if (activity === 'running' && typeof temp === 'number' && temp > 31) raw += 5;
    if (activity === 'cycling' && wind > 9) raw += 4;
  }

  return +clamp(raw, 0, 100).toFixed(1);
};

const computeAllActivityScores = (metrics) => ({
  commute: computeScore({ ...metrics, activity: 'commute' }),
  cycling: computeScore({ ...metrics, activity: 'cycling' }),
  walking: computeScore({ ...metrics, activity: 'walking' }),
  running: computeScore({ ...metrics, activity: 'running' }),
});

const scoreCategory = (score) => {
  if (score == null) return { label: 'Unknown', color: '#94a3b8', level: 'unknown' };
  if (score <= 25) return { label: 'Very Clean', color: '#10b981', level: 'clean' };
  if (score <= 45) return { label: 'Good', color: '#34d399', level: 'good' };
  if (score <= 65) return { label: 'Moderate', color: '#f59e0b', level: 'moderate' };
  if (score <= 82) return { label: 'Poor', color: '#f97316', level: 'poor' };
  return { label: 'Hazardous', color: '#ef4444', level: 'hazardous' };
};

const getActivityAdvice = (score, activity = 'commute', metrics = {}) => {
  const cat = scoreCategory(score);
  const rain = metrics.rain || 0;

  if (rain > 2 && activity !== 'commute') {
    return 'Wet weather ahead — pack rain gear or pick a later dry slot.';
  }
  if (cat.level === 'clean' || cat.level === 'good') {
    if (activity === 'walking') return 'Crisp, low-particulate air — ideal for a morning walk.';
    if (activity === 'running') return 'Great lung-friendly window for an outdoor run.';
    if (activity === 'cycling') return 'Low traffic exhaust & clear air — optimal cycling conditions.';
    return 'Clean travel corridor right now.';
  }
  if (cat.level === 'moderate') {
    if (activity === 'running' || activity === 'cycling') {
      return 'Moderate pollution — prefer quieter green streets or target the cleanest window.';
    }
    return 'Moderate pollution — acceptable, though earlier/later slots may be cleaner.';
  }
  if (activity === 'commute') return 'High pollution & exhaust — travel during your cleanest window or keep vents recirculating.';
  return 'High exposure risk for cardio — reschedule to your cleanest window or choose a park loop.';
};

module.exports = {
  ACTIVITY_PROFILES,
  computeScore,
  computeAllActivityScores,
  scoreCategory,
  getActivityAdvice,
};
