const { Schema, model } = require('mongoose');

const s = new Schema({
  route: { type: Schema.Types.ObjectId, ref: 'Route', index: true },
  ts: { type: Date, index: true },
  score: Number,
  activityScores: {
    commute: Number,
    cycling: Number,
    walking: Number,
    running: Number,
  },
  aqi: Number,
  pm25: Number,
  pm10: Number,
  no2: Number,
  traffic: Number,
  wind: Number,
  rain: Number,
  temp: Number,
  source: { type: String, enum: ['live', 'backfill'], default: 'live' },
});

s.index({ route: 1, ts: -1 });
s.index({ route: 1, ts: 1 }, { unique: true });

module.exports = model('Score', s);
