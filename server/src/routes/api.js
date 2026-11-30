const router = require('express').Router();
const User = require('../models/User');
const Route = require('../models/Route');
const Score = require('../models/Score');
const { slotTable, forecast } = require('../workers/forecast');

router.post('/users', async (req, res) => {
  const user = await User.findOneAndUpdate({ email: req.body.email }, req.body, { upsert: true, new: true });
  res.json(user);
});

router.post('/routes', async (req, res) => res.status(201).json(await Route.create(req.body)));

router.get('/routes', async (req, res) => res.json(await Route.find({ user: req.query.userId })));

router.get('/routes/:id/latest', async (req, res) =>
  res.json(await Score.findOne({ route: req.params.id }).sort({ ts: -1 })));

router.get('/routes/:id/slots', async (req, res) => res.json(await slotTable(req.params.id)));

router.get('/routes/:id/forecast', async (req, res) =>
  res.json(await forecast(req.params.id, Number(req.query.days || 1))));

router.delete('/routes/:id', async (req, res) => {
  await Route.findByIdAndDelete(req.params.id);
  await Score.deleteMany({ route: req.params.id });
  res.sendStatus(204);
});

module.exports = router;