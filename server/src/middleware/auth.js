const jwt = require('jsonwebtoken');
const User = require('../models/User');

const getSecret = () => process.env.JWT_SECRET || 'anti-pollution-routes-dev-secret-change-me';

const signToken = (user) =>
  jwt.sign({ sub: user._id.toString(), email: user.email }, getSecret(), { expiresIn: '14d' });

const requireAuth = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : null;
    const token = bearer || (typeof req.query?.token === 'string' ? req.query.token : null);
    if (!token) return res.status(401).json({ error: 'Authentication required' });

    const payload = jwt.verify(token, getSecret());
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'User not found' });

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
};

module.exports = { signToken, requireAuth };
