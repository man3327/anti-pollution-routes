const { Schema, model } = require('mongoose');

const point = {
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
  label: { type: String, trim: true, default: '' },
};

const routeSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true },
  activity: {
    type: String,
    enum: ['commute', 'cycling', 'walking', 'running'],
    default: 'commute',
  },
  origin: point,
  destination: point,
  geometry: {
    type: [[Number]], // [[lat, lng], ...]
    default: [],
  },
  distanceKm: { type: Number, default: null },
  durationMin: { type: Number, default: null },
  isLoop: { type: Boolean, default: false },
  lastNotifiedDate: String,
  lastNotifiedScore: Number,
  lastNotifiedTime: String,
}, { timestamps: true });

module.exports = model('Route', routeSchema);
