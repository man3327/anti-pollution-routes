const { Schema, model } = require('mongoose');

const point = {
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
};

module.exports = model('Route', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  origin: point,
  destination: point,
  lastNotifiedDate: String,
}, { timestamps: true }));