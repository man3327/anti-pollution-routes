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
  return vals.reduce((a, c) => a + c, 0) / vals.length;
};

exports.getWeather = async ({ lat, lng }) => {
  const { data } = await axios.get('https://api.open-meteo.com/v1/forecast', {
    params: { latitude: lat, longitude: lng, current: 'wind_speed_10m,precipitation', wind_speed_unit: 'ms' },
  });
  return { wind: data.current.wind_speed_10m, rain: data.current.precipitation };
};

exports.getTraffic = async (route) => {
  const { origin: o, destination: d } = route;
  const url = `https://api.tomtom.com/routing/1/calculateRoute/${o.lat},${o.lng}:${d.lat},${d.lng}/json`;
  const { data } = await axios.get(url, { params: { traffic: true, key: process.env.TOMTOM_KEY } });
  const s = data.routes[0].summary;
  return s.travelTimeInSeconds / s.noTrafficTravelTimeInSeconds;
};