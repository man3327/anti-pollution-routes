require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const api = require('./routes/api');
const scheduler = require('./workers/scheduler');

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', api);

(async () => {
  await connectDB();
  scheduler.start();
  if (process.env.RUN_ON_BOOT === 'true') scheduler.runCycle();   // handy while developing
  app.listen(process.env.PORT || 5000, () => console.log('Server running'));
})();