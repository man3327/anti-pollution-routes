require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const api = require('./routes/api');
const scheduler = require('./workers/scheduler');

const app = express();
app.use(cors());
app.use(express.json());
app.get('/', (_req, res) => res.send('Anti-Pollution Routes API running'));
app.use('/api', api);

(async () => {
  try {
    await connectDB();
    await require('./models/Score').syncIndexes();
    scheduler.start();
    if (process.env.RUN_ON_BOOT === 'true') scheduler.runCycle();
    app.listen(process.env.PORT || 5000, () =>
      console.log(`Server running on port ${process.env.PORT || 5000}`));
  } catch (e) {
    console.error('Startup failed:', e.message);
    process.exit(1);
  }
})();