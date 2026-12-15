const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const api = require('./routes/api');
const scheduler = require('./workers/scheduler');

const app = express();
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
  : null;

app.use(cors(allowedOrigins ? { origin: allowedOrigins, credentials: true } : undefined));
app.use(express.json({ limit: '1mb' }));

app.use('/api', api);

// Serve built React frontend in production / unified deployments
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(path.join(clientDist, 'index.html'))) {
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => res.send('Anti-Pollution Routes API running'));
}

(async () => {
  try {
    await connectDB();
    await Promise.all([
      require('./models/Score').syncIndexes(),
      require('./models/User').syncIndexes(),
      require('./models/Route').syncIndexes(),
      require('./models/NotificationLog').syncIndexes(),
    ]);
    scheduler.start();
    if (process.env.RUN_ON_BOOT === 'true') scheduler.runCycle();
    const port = process.env.PORT || 5000;
    app.listen(port, () => console.log(`Server running on port ${port}`));
  } catch (e) {
    console.error('Startup failed:', e.message);
    process.exit(1);
  }
})();
