const norm = (v, lo, hi) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));

exports.computeScore = ({ aqi, delayRatio, wind, rain }) => {
  const aqiN = norm(aqi, 0, 300);
  const trafficN = norm(delayRatio, 1.0, 2.5);
  const weatherN = 0.7 * (100 - norm(wind, 0, 8)) + 0.3 * (100 - norm(rain, 0, 5));
  return +(0.6 * aqiN + 0.25 * trafficN + 0.15 * weatherN).toFixed(1);
};