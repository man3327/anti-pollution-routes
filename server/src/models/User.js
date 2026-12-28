const { Schema, model } = require('mongoose');

const userSchema = new Schema({
  name: { type: String, trim: true, default: '' },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, select: false },
  preferredActivity: {
    type: String,
    enum: ['commute', 'cycling', 'walking', 'running'],
    default: 'commute',
  },
  tzOffsetMin: { type: Number, default: 330 },
}, { timestamps: true });

module.exports = model('User', userSchema);
