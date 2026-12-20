const { rateLimit } = require('express-rate-limit');

const buildLimiter = ({ windowMs, max, message }) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => process.env.DISABLE_RATE_LIMIT === 'true',
    handler: (_req, res) => {
      res.status(429).json({ error: message });
    },
  });

const authLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

const discoveryLimiter = buildLimiter({
  windowMs: 60 * 1000,
  max: 35,
  message: 'Rate limit reached for route/map lookups. Please slow down briefly.',
});

const apiLimiter = buildLimiter({
  windowMs: 60 * 1000,
  max: 180,
  message: 'Too many API requests. Please try again in a moment.',
});

module.exports = {
  authLimiter,
  discoveryLimiter,
  apiLimiter,
};
