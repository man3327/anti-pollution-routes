const { Schema, model } = require('mongoose');
const point = { lat: { type: Number, required: true }, lng: { type: Number, required: true } };
module.exports = model('Route', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  name: String,
  origin: point,
  destination: point,
  lastNotifiedDate: String,        // "YYYY-MM-DD" so we email at most once a day
}, { timestamps: true }));