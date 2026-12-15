const mongoose = require('mongoose');

module.exports = async () => {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('Set MONGO_URI in server/.env');
  await mongoose.connect(uri);
  console.log('MongoDB connected');
};