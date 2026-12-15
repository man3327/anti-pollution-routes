const router = require('express').Router();
const User = require('../models/User');
const Route = require('../models/Route');
const Score = require('../models/Score');
const { slotTable, forecast } = require('../workers/forecast');
const { scoreRoute } = require('../workers/scheduler');

const wrap = (fn) => (req, res) =>
  fn(req, res).catch((e) => {
    console.error(e);
    res.status(e.status || 500).json({ error: e.message });
  });

router.post('/users', wrap(async (req, res) => {
  if (!req.body.email) return res.status(400).json({ error: 'email is required' });
  const email = req.body.email.trim().toLowerCase();
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { email } },
    { upsert: true, new: true }
  );
  res.json(user);
}));

router.post('/routes', wrap(async (req, res) => {
  const route = await Route.create(req.body);
  let firstScore = null;
  let scoreError = null;
  try {
    firstScore = await scoreRoute(route);
  } catch (e) {
    scoreError = e.message;
    console.error('First score failed:', e.message);
  }
  res.status(201).json({ route, firstScore, scoreError });
}));

router.get('/routes', wrap(async (req, res) => {
  res.json(await Route.find({ user: req.query.userId }));
}));

router.get('/routes/:id/latest', wrap(async (req, res) => {
  res.json(await Score.findOne({ route: req.params.id }).sort({ ts: -1 }));
}));

router.post('/routes/:id/refresh', wrap(async (req, res) => {
  const route = await Route.findById(req.params.id);
  if (!route) return res.status(404).json({ error: 'Route not found' });
  res.json(await scoreRoute(route));
}));

router.get('/routes/:id/slots', wrap(async (req, res) => {
  res.json(await slotTable(req.params.id));
}));

router.get('/routes/:id/forecast', wrap(async (req, res) => {
  res.json(await forecast(req.params.id, Number(req.query.days || 1)));
}));

router.delete('/routes/:id', wrap(async (req, res) => {
  await Route.findByIdAndDelete(req.params.id);
  await Score.deleteMany({ route: req.params.id });
  res.sendStatus(204);
}));

module.exports = router;