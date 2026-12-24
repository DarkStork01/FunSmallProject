// Start, stop and set up the bot. Admins only.
const express = require('express');
const db = require('../db');
const engine = require('../bot/engine');
const { text } = require('./validate');

const router = express.Router();
const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];

function show(res, { error = null, success = null, settings = db.settings.get() } = {}) {
  res.render('bot', {
    error, success,
    config: settings,
    timeframes: TIMEFRAMES,
    bot: engine.getStatus(),
    active: engine.isActive(),
    logs: db.botLogs.latest(100),
  });
}

router.get('/', (req, res) => show(res, { success: req.query.saved ? 'Settings saved.' : null }));

router.post('/start', (req, res) => {
  if (engine.isActive()) return show(res.status(409), { error: 'The bot is already running.' });
  engine.start();
  db.logs.add('Bot', `${req.user.username} started the bot (${db.settings.get().mode})`);
  res.redirect('/bot');
});

router.post('/stop', async (req, res, next) => {
  try {
    await engine.stop();
    db.logs.add('Bot', `${req.user.username} stopped the bot`);
    res.redirect('/bot');
  } catch (err) {
    next(err);
  }
});

router.post('/settings', (req, res) => {
  const number = (value) => (text(value) === '' ? NaN : Number(value));
  const settings = {
    mode: text(req.body.mode),
    symbol: text(req.body.symbol).toUpperCase(),
    timeframe: text(req.body.timeframe),
    currency: text(req.body.currency).toUpperCase(),
    orderSize: number(req.body.orderSize),
    stopLoss: number(req.body.stopLoss),
    takeProfit: number(req.body.takeProfit),
    maxOpenTrades: number(req.body.maxOpenTrades),
  };

  let error = null;
  if (engine.isActive()) error = 'Stop the bot before changing its settings.';
  else if (!['paper', 'live'].includes(settings.mode)) error = 'Choose paper or live trading.';
  else if (!/^[A-Z0-9/:._-]{2,30}$/.test(settings.symbol)) error = 'Enter a symbol such as BTC/USDT.';
  else if (!TIMEFRAMES.includes(settings.timeframe)) error = 'Choose a timeframe.';
  else if (!/^[A-Z0-9]{2,10}$/.test(settings.currency)) error = 'Enter a currency such as USDT.';
  else if (!(settings.orderSize > 0 && Number.isFinite(settings.orderSize))) error = 'Order size must be above 0.';
  else if (!(settings.stopLoss >= 0 && settings.stopLoss <= 100)) error = 'Stop loss must be from 0 to 100%.';
  else if (!(settings.takeProfit >= 0 && settings.takeProfit <= 10000)) error = 'Take profit must be from 0 to 10,000%.';
  else if (!(Number.isInteger(settings.maxOpenTrades) && settings.maxOpenTrades >= 1 && settings.maxOpenTrades <= 1000)) {
    error = 'Max open trades must be a whole number from 1 to 1000.';
  }
  if (error) return show(res.status(400), { error, settings });

  db.settings.save(settings);
  db.logs.add('Bot', `${req.user.username} changed the bot settings (${settings.mode}, ${settings.symbol})`);
  res.redirect('/bot?saved=1');
});

module.exports = router;
