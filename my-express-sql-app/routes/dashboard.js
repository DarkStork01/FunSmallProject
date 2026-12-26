// Pages every logged-in user can open.
const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');
const vault = require('../vault');
const engine = require('../bot/engine');
const overview = require('../overview');
const { modes, sendCsv } = require('../format');
const { logIn } = require('../middleware/authMiddleware');
const { checkPassword } = require('./validate');

const router = express.Router();
const PAGE_SIZE = 50;

router.get('/', (req, res) => res.redirect('/dashboard'));

// The candles the bot looked at last, with its trades. Null until the bot has run with the current trading type.
function botChart() {
  const chart = engine.getChart();
  if (!chart || chart.candles.length === 0 || chart.mode !== db.settings.get().mode) return null;
  const from = new Date(chart.candles[0].time * 1000).toISOString();
  return { ...chart, trades: db.trades.since(chart, chart.symbol, from) };
}

router.get('/dashboard', (req, res) => res.render('dashboard'));
router.get('/api/overview', (req, res) => {
  const { say, translate } = res.locals;
  const now = overview();
  res.json({
    ...now,
    modeName: say(now.modeName),
    bot: { ...now.bot, note: translate(now.bot.note), error: translate(now.bot.error) },
    curve: db.trades.profitCurve(now.book),
    recent: db.trades.recentClosed(now.book, 8),
    logs: db.botLogs.latest(8).map((log) => ({ ...log, message: translate(log.message) })),
  });
});
router.get('/api/chart', (req, res) => res.json(botChart()));

/* ---------- Trades ---------- */

function tradeFilter(query) {
  return {
    mode: Object.hasOwn(modes, query.mode) ? query.mode : '',
    status: ['open', 'closed'].includes(query.status) ? query.status : '',
  };
}

router.get('/trades', (req, res) => {
  const filter = tradeFilter(req.query);
  const wanted = Math.max(1, parseInt(req.query.page, 10) || 1);
  const { total } = db.trades.search(filter, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(wanted, pages);
  const { rows } = db.trades.search(filter, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  res.render('trades', { filter, rows, total, page, pages });
});

router.get('/trades/download', (req, res) => {
  const columns = ['id', 'symbol', 'side', 'mode', 'account', 'ticket', 'opened_by', 'status', 'quantity', 'entry_price', 'current_price',
    'stop_loss', 'take_profit', 'exit_price', 'fee', 'pnl', 'opened_at', 'closed_at', 'closed_by'];
  const { rows } = db.trades.search(tradeFilter(req.query));
  sendCsv(res, 'trades.csv', columns, rows.map((t) => ({ ...t, opened_by: t.manual ? 'hand' : 'bot' })));
});

/* ---------- Own account ---------- */

router.get('/account', (req, res) => res.render('account', { error: null, success: null }));

router.post('/account/password', async (req, res, next) => {
  try {
    const { current, password, confirm } = req.body;
    const fail = (error) => res.status(400).render('account', { error, success: null });

    if (typeof current !== 'string' || !(await bcrypt.compare(current, req.user.password))) {
      return fail('Current password is wrong.');
    }
    const error = checkPassword(password) || (password !== confirm ? 'The new passwords do not match.' : null);
    if (error) return fail(error);

    const phones = db.telegram.links().filter((link) => link.user_id === req.user.id);
    db.users.setPassword(req.user.id, await bcrypt.hash(password, 12), vault.seal(password));
    db.logs.add('Password', `${req.user.username} changed their password`);
    logIn(res, db.users.byId(req.user.id));
    const success = `Password changed. Other devices have been logged out${phones.length ? ', and Telegram is disconnected. Connect it again on the Bot page' : ''}.`;
    res.render('account', { error: null, success });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
