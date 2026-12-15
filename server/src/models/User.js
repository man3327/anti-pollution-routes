const { Schema, model } = require('mongoose');

const userSchema = new Schema({
  name: { type: String, trim: true, default: '' },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, select: false },
  notify: { type: Boolean, default: true },
  preferredActivity: {
    type: String,
    enum: ['commute', 'cycling', 'walking', 'running'],
    default: 'commute',
  },
  alertThreshold: { type: Number, default: 60, min: 0, max: 100 },
  preferredWindow: {
    startHour: { type: Number, default: 5, min: 0, max: 23 },
    endHour: { type: Number, default: 21, min: 0, max: 23 },
  },
  tzOffsetMin: { type: Number, default: 330 },
}, { timestamps: true });

module.exports = model('User', userSchema);
