const { Schema, model } = require('mongoose');

const s = new Schema({
  route: { type: Schema.Types.ObjectId, ref: 'Route', index: true },
  ts: { type: Date, index: true },
  score: Number,
  aqi: Number,
  traffic: Number,
  wind: Number,
  rain: Number,
});
s.index({ route: 1, ts: -1 });
s.index({ route: 1, ts: 1 }, { unique: true });

module.exports = model('Score', s);