// Pages every logged-in user can open.
const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');
const vault = require('../vault');
const engine = require('../bot/engine');
const { modes, sendCsv } = require('../format');
const { logIn } = require('../middleware/authMiddleware');
const { checkPassword } = require('./validate');

const router = express.Router();
const PAGE_SIZE = 50;

router.get('/', (req, res) => res.redirect('/dashboard'));

function overview() {
  const settings = db.settings.get();
  const account = db.settings.getAccount(settings.mode);
  const book = { mode: settings.mode, account: account.id };
  return {
    settings,
    modeName: modes[settings.mode],
    currency: account.currency || settings.currency,
    bot: engine.getStatus(),
    balance: db.settings.getBalance(settings.mode),
    stats: db.trades.stats(book),
    curve: db.trades.profitCurve(book),
    open: db.trades.openList(book),
    recent: db.trades.recentClosed(book, 8),
    logs: db.botLogs.latest(8),
  };
}

// The candles the bot looked at last, with its trades. Null until the bot has run with the current trading type.
function botChart() {
  const chart = engine.getChart();
  if (!chart || chart.candles.length === 0 || chart.mode !== db.settings.get().mode) return null;
  const from = new Date(chart.candles[0].time * 1000).toISOString();
  return { ...chart, trades: db.trades.since(chart, chart.symbol, from) };
}

router.get('/dashboard', (req, res) => res.render('dashboard'));
router.get('/api/overview', (req, res) => res.json(overview()));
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
  const columns = ['id', 'symbol', 'side', 'mode', 'account', 'ticket', 'status', 'quantity', 'entry_price', 'current_price',
    'stop_loss', 'take_profit', 'exit_price', 'fee', 'pnl', 'opened_at', 'closed_at'];
  sendCsv(res, 'trades.csv', columns, db.trades.search(tradeFilter(req.query)).rows);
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

    db.users.setPassword(req.user.id, await bcrypt.hash(password, 12), vault.seal(password));
    db.logs.add('Password', `${req.user.username} changed their password`);
    logIn(res, db.users.byId(req.user.id));
    res.render('account', { error: null, success: 'Password changed. Other devices have been logged out.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
