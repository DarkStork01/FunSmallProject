// Start, stop and set up the bot. Admins only.
const express = require('express');
const db = require('../db');
const engine = require('../bot/engine');
const mt5 = require('../bot/mt5');
const { modes } = require('../format');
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
    openTrades: openTrades(),
    mt5Ready: mt5.isReady(),
    logs: db.botLogs.latest(100),
  });
}

function openTrades() {
  const { mode } = db.settings.get();
  return db.trades.openList({ mode, account: db.settings.getAccount(mode).id }).length;
}

router.get('/', (req, res) => show(res, { success: req.query.saved ? 'Settings saved.' : null }));

router.post('/start', (req, res) => {
  if (engine.isActive()) return show(res.status(409), { error: 'The bot is already running.' });
  engine.start();
  db.logs.add('Bot', `${req.user.username} started the bot (${modes[db.settings.get().mode]})`);
  res.redirect('/bot');
});

router.post('/stop', async (req, res, next) => {
  try {
    const closeTrades = req.body.close === '1';
    await engine.stop({ closeTrades });
    db.logs.add('Bot', `${req.user.username} stopped the bot${closeTrades ? ' and told it to close its trades' : ''}`);
    res.redirect('/bot');
  } catch (err) {
    next(err);
  }
});

router.post('/settings', (req, res) => {
  const number = (value) => (text(value) === '' ? NaN : Number(value));
  const mode = text(req.body.mode);
  const symbol = text(req.body.symbol);
  const demo = mode === 'demo'; // MetaTrader has its own currency and counts in lots. The form hides what is not used
  const before = db.settings.get();
  const settings = {
    mode,
    symbol: demo ? symbol : symbol.toUpperCase(), // brokers use names such as EURUSDm
    timeframe: text(req.body.timeframe),
    currency: demo ? before.currency : text(req.body.currency).toUpperCase(),
    orderSize: demo ? before.orderSize : number(req.body.orderSize),
    lots: demo ? number(req.body.lots) : before.lots,
    stopLoss: number(req.body.stopLoss),
    takeProfit: number(req.body.takeProfit),
    maxOpenTrades: number(req.body.maxOpenTrades),
  };

  let error = null;
  if (engine.isActive()) error = 'Stop the bot before changing its settings.';
  else if (!Object.hasOwn(modes, mode)) error = 'Choose a trading type.';
  else if (!/^[A-Za-z0-9/:._+#&() -]{2,40}$/.test(settings.symbol)) error = 'Enter a symbol such as BTC/USDT, or EURUSD for MetaTrader 5.';
  else if (!TIMEFRAMES.includes(settings.timeframe)) error = 'Choose a timeframe.';
  else if (!/^[A-Z0-9]{2,10}$/.test(settings.currency)) error = 'Enter a currency such as USDT.';
  else if (!(settings.orderSize > 0 && Number.isFinite(settings.orderSize))) error = 'Order size must be above 0.';
  else if (!(settings.lots > 0 && settings.lots <= 1000)) error = 'Order size must be above 0 lots, for example 0.01.';
  else if (!(settings.stopLoss >= 0 && settings.stopLoss <= 100)) error = 'Stop loss must be from 0 to 100%.';
  else if (!(settings.takeProfit >= 0 && settings.takeProfit <= 10000)) error = 'Take profit must be from 0 to 10,000%.';
  else if (!(Number.isInteger(settings.maxOpenTrades) && settings.maxOpenTrades >= 1 && settings.maxOpenTrades <= 1000)) {
    error = 'Max open trades must be a whole number from 1 to 1000.';
  }
  if (error) return show(res.status(400), { error, settings });

  db.settings.save(settings);
  db.logs.add('Bot', `${req.user.username} changed the bot settings (${modes[mode]}, ${settings.symbol})`);
  res.redirect('/bot?saved=1');
});

module.exports = router;
