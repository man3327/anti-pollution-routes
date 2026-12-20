const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const api = require('./routes/api');

const createApp = () => {
  const app = express();

  // Required behind Render / Docker / Nginx reverse proxies so express-rate-limit reads client IP accurately
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
    : null;

  app.use(cors(allowedOrigins ? { origin: allowedOrigins, credentials: true } : undefined));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', api);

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

  return app;
};

module.exports = { createApp };
