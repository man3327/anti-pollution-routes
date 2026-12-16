export const ACTIVITIES = [
  { key: 'commute', label: 'Daily Commute', short: 'Commute', desc: 'Balanced AQI, traffic exhaust & weather' },
  { key: 'cycling', label: 'Cyclist', short: 'Cyclist', desc: 'Avoids heavy traffic NO2 & high-ventilation exhaust' },
  { key: 'walking', label: 'Morning Walk', short: 'Walk', desc: 'Crisp early-morning air & low particulate corridors' },
  { key: 'running', label: 'Casual Run', short: 'Run', desc: 'Protects deep cardio breathing from PM2.5 & heat' },
];

export const activityLabel = (key) =>
  ACTIVITIES.find((a) => a.key === key)?.label || 'Daily Commute';

export const scoreMeta = (score) => {
  if (score == null) return { label: 'No Data', short: 'No Data', color: '#94a3b8', bg: 'rgba(148,163,184,0.16)' };
  if (score <= 25) return { label: 'Great Air', short: 'Great', color: '#10b981', bg: 'rgba(16,185,129,0.18)' };
  if (score <= 45) return { label: 'Good Air', short: 'Good', color: '#34d399', bg: 'rgba(52,211,153,0.16)' };
  if (score <= 65) return { label: 'Fair Air', short: 'Fair', color: '#f59e0b', bg: 'rgba(245,158,11,0.18)' };
  if (score <= 82) return { label: 'Polluted', short: 'Poor', color: '#f97316', bg: 'rgba(249,115,22,0.18)' };
  return { label: 'Avoid Outdoors', short: 'High', color: '#ef4444', bg: 'rgba(239,68,68,0.18)' };
};

export const formatClock12 = (hhmm) => {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '—';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
};

export const trafficLabel = (ratio = 1) => {
  if (ratio <= 1.15) return 'Light Traffic';
  if (ratio <= 1.4) return 'Moderate Traffic';
  return 'Heavy Traffic';
};

export const haversineKm = (a, b) => {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
};

export const getRoutePath = (route) => {
  if (!route) return [];
  if (Array.isArray(route.geometry) && route.geometry.length >= 2) {
    return route.geometry;
  }
  if (route.origin && route.destination) {
    return [
      [route.origin.lat, route.origin.lng],
      [route.destination.lat, route.destination.lng],
    ];
  }
  return [];
};

// Interpolate a point along a polyline at progress [0..1]
export const pointAtProgress = (coords, progress) => {
  if (!coords || coords.length === 0) return null;
  if (coords.length === 1 || progress <= 0) return { lat: coords[0][0], lng: coords[0][1] };
  if (progress >= 1) {
    const last = coords[coords.length - 1];
    return { lat: last[0], lng: last[1] };
  }

  const segLengths = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversineKm(
      { lat: coords[i - 1][0], lng: coords[i - 1][1] },
      { lat: coords[i][0], lng: coords[i][1] }
    );
    segLengths.push(d);
    total += d;
  }
  if (total === 0) return { lat: coords[0][0], lng: coords[0][1] };

  const target = total * progress;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const seg = segLengths[i];
    if (acc + seg >= target) {
      const f = seg === 0 ? 0 : (target - acc) / seg;
      return {
        lat: coords[i][0] + (coords[i + 1][0] - coords[i][0]) * f,
        lng: coords[i][1] + (coords[i + 1][1] - coords[i][1]) * f,
      };
    }
    acc += seg;
  }
  const last = coords[coords.length - 1];
  return { lat: last[0], lng: last[1] };
};
