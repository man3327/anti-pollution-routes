const { Schema, model } = require('mongoose');

const notificationLogSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  route: { type: Schema.Types.ObjectId, ref: 'Route' },
  routeName: String,
  activity: String,
  bestTime: String,
  score: Number,
  status: {
    type: String,
    enum: ['sent', 'skipped_no_api_key', 'failed'],
    default: 'sent',
  },
  message: String,
  createdAt: { type: Date, default: Date.now, expires: 30 * 86400 },
});

module.exports = model('NotificationLog', notificationLogSchema);
