const axios = require('axios');

const samplePoints = (a, b, n = 3) =>
  Array.from({ length: n }, (_, i) => ({
    lat: a.lat + ((b.lat - a.lat) * i) / (n - 1),
    lng: a.lng + ((b.lng - a.lng) * i) / (n - 1),
  }));

exports.getAqi = async (route) => {
  const pts = samplePoints(route.origin, route.destination);
  const vals = await Promise.all(pts.map(async (p) => {
    const { data } = await axios.get('https://air-quality-api.open-meteo.com/v1/air-quality', {
      params: { latitude: p.lat, longitude: p.lng, current: 'us_aqi' },
    });
    return data.current.us_aqi;
  }));
  const valid = vals.filter((v) => typeof v === 'number');
  if (!valid.length) throw new Error('AQI API returned no values');
  return valid.reduce((a, c) => a + c, 0) / valid.length;
};

exports.getWeather = async ({ lat, lng }) => {
  const { data } = await axios.get('https://api.open-meteo.com/v1/forecast', {
    params: {
      latitude: lat,
      longitude: lng,
      current: 'wind_speed_10m,precipitation',
      wind_speed_unit: 'ms',
    },
  });
  return { wind: data.current.wind_speed_10m, rain: data.current.precipitation };
};

// Returns current travel time / free-flow travel time. 1.0 = no congestion.
// If TomTom fails, we log it and use 1.0 so the other data still gets scored.
exports.getTraffic = async (route) => {
  const { origin: o, destination: d } = route;
  if (!process.env.TOMTOM_KEY) {
    console.warn('TOMTOM_KEY missing, using traffic ratio 1.0');
    return 1.0;
  }
  try {
    const url = `https://api.tomtom.com/routing/1/calculateRoute/${o.lat},${o.lng}:${d.lat},${d.lng}/json`;
    const { data } = await axios.get(url, {
      params: { traffic: true, key: process.env.TOMTOM_KEY },
    });
    const s = data.routes[0].summary;
    const free = s.noTrafficTravelTimeInSeconds || s.travelTimeInSeconds;
    return s.travelTimeInSeconds / free;
  } catch (e) {
    const detail = e.response ? `${e.response.status} ${JSON.stringify(e.response.data)}` : e.message;
    console.warn('TomTom failed, using traffic ratio 1.0:', detail);
    return 1.0;
  }
};