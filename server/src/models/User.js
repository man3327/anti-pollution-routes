const { Schema, model } = require('mongoose');
module.exports = model('User', new Schema({
  name: String,
  email: { type: String, required: true, unique: true },
  notify: { type: Boolean, default: true },
}, { timestamps: true }));