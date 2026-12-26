// Start, stop and set up the bot, and connect Telegram. Admins only.
const express = require('express');
const qrcode = require('qrcode-generator');
const db = require('../db');
const engine = require('../bot/engine');
const mt5 = require('../bot/mt5');
const telegram = require('../telegram');
const { modes } = require('../format');
const { TIMEFRAMES, text, readSymbol, checkSettings } = require('./validate');

const router = express.Router();

function show(res, { error = null, success = null, settings = db.settings.get() } = {}) {
  res.render('bot', {
    error, success,
    config: settings,
    timeframes: TIMEFRAMES,
    bot: engine.getStatus(),
    active: engine.isActive(),
    auto: db.settings.getAuto(),
    openTrades: openTrades(),
    mt5Ready: mt5.isReady(),
    logs: db.botLogs.latest(100),
    telegram: aboutTelegram(res.locals.user),
    shown: shown(res.locals.user),
  });
}

function aboutTelegram(user) {
  const status = telegram.getStatus();
  const found = status.state === 'on' ? telegram.codeOf(user) : null;
  if (!found) return { ...status, links: telegram.links(), code: null };
  const address = `https://t.me/${status.name}?start=${found.code}`;
  const qr = qrcode(0, 'M');
  qr.addData(address);
  qr.make();
  return {
    ...status,
    links: telegram.links(),
    code: `${found.code.slice(0, 4)}-${found.code.slice(4)}`,
    until: new Date(found.until).toISOString(),
    address,
    qr: qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true }),
  };
}

// Changes whenever this page has something new to show. js/bot.js asks for it every few seconds.
function shown(user) {
  const { state, problem } = telegram.getStatus();
  return [
    engine.getStatus().state, db.settings.getAuto(), db.botLogs.latest(1)[0]?.id, state, problem, telegram.codeOf(user)?.until,
    ...telegram.links().map((link) => link.created_at),
    ...Object.values(db.settings.get()), // otherwise saving here would undo what was changed in Telegram
  ].join(' ');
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

router.get('/state', (req, res) => res.json({ shown: shown(req.user), note: res.locals.translate(engine.getStatus().note) }));

router.post('/auto', async (req, res, next) => {
  try {
    const on = req.body.on === '1';
    await engine.setAuto(on);
    db.logs.add('Bot', `${req.user.username} turned automatic trading ${on ? 'on' : 'off'}`);
    res.redirect('/bot');
  } catch (err) {
    next(err);
  }
});

router.post('/telegram/connect', (req, res) => {
  telegram.createCode(req.user);
  res.redirect('/bot#telegram');
});

router.post('/telegram/disconnect', (req, res) => {
  telegram.disconnect(Number(req.body.id), req.user.username);
  res.redirect('/bot#telegram');
});

router.post('/settings', (req, res) => {
  const number = (value) => (text(value) === '' ? NaN : Number(value));
  const mode = text(req.body.mode);
  const demo = mode === 'demo'; // MetaTrader has its own currency and counts in lots. The form hides what is not used
  const before = db.settings.get();
  const settings = {
    mode,
    symbol: readSymbol(text(req.body.symbol), mode),
    timeframe: text(req.body.timeframe),
    currency: demo ? before.currency : text(req.body.currency).toUpperCase(),
    orderSize: demo ? before.orderSize : number(req.body.orderSize),
    lots: demo ? number(req.body.lots) : before.lots,
    stopLoss: number(req.body.stopLoss),
    takeProfit: number(req.body.takeProfit),
    maxOpenTrades: number(req.body.maxOpenTrades),
  };

  const error = engine.isActive() ? 'Stop the bot before changing its settings.' : checkSettings(settings);
  if (error) return show(res.status(400), { error, settings });

  db.settings.save(settings);
  db.logs.add('Bot', `${req.user.username} changed the bot settings (${modes[mode]}, ${settings.symbol})`);
  res.redirect('/bot?saved=1');
});

module.exports = router;
