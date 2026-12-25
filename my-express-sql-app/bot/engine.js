// Runs the bot in bot/bot.js and gives it the "ctx" object described in that file.
const path = require('path');
const db = require('../db');
const format = require('../format');

const STOP_TIMEOUT = 10_000;

let status = { state: 'stopped', startedAt: null, error: null, note: null };
let run = null; // the current run: { bot, ctx, account, stopped, wake, loops, ending }
let chart = null; // what the bot last drew with ctx.showChart

function finite(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`${name} must be a number, got: ${value}`);
  return number;
}

function positive(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(`${name} must be a number above 0, got: ${value}`);
  return number;
}

const isoTime = (time) => (time === undefined ? undefined : new Date(time).toISOString());

function openTradeById(id) {
  const trade = db.trades.byId(id);
  if (!trade) throw new Error(`Trade ${id} does not exist`);
  if (trade.status !== 'open') throw new Error(`Trade ${id} is already closed`);
  return trade;
}

function createContext(current, settings) {
  const book = () => ({ mode: settings.mode, account: current.account });

  const ctx = {
    settings,

    get running() {
      return !current.stopped;
    },

    log(message, level = 'info') {
      db.botLogs.add(['info', 'warn', 'error'].includes(level) ? level : 'info', String(message));
    },

    note(text) {
      if (!current.stopped) status = { ...status, note: String(text) };
    },

    sleep(ms) {
      if (current.stopped) return Promise.resolve();
      return new Promise((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          current.wake.delete(finish);
          resolve();
        };
        const timer = setTimeout(finish, ms);
        current.wake.add(finish);
      });
    },

    every(ms, fn) {
      positive(ms, 'ms');
      const loop = async () => {
        let problem = null; // the last error, so one that lasts is logged once instead of filling the log
        while (!current.stopped) {
          try {
            await fn();
            if (problem) ctx.log('Working again');
            problem = null;
          } catch (err) {
            const message = String(err?.message || err);
            if (message !== problem) ctx.log(message, 'error');
            problem = message;
          }
          await ctx.sleep(ms);
        }
      };
      current.loops.push(loop());
    },

    setAccount(id, currency) {
      current.account = String(id);
      db.settings.setAccount(settings.mode, { id: current.account, currency });
    },

    setBalance(amount) {
      db.settings.setBalance(settings.mode, finite(amount, 'Balance'));
    },

    openTrade({ symbol = settings.symbol, side, quantity, price, stopLoss, takeProfit, ticket, time }) {
      if (side !== 'long' && side !== 'short') throw new Error(`side must be 'long' or 'short', got: ${side}`);
      const id = db.trades.open(book(), {
        symbol: String(symbol),
        side,
        quantity: positive(quantity, 'quantity'),
        price: positive(price, 'price'),
        stopLoss: stopLoss ? positive(stopLoss, 'stopLoss') : null,
        takeProfit: takeProfit ? positive(takeProfit, 'takeProfit') : null,
        ticket: ticket ? String(ticket) : null,
        time: isoTime(time),
      });
      ctx.log(`Opened ${side} ${symbol}: ${format.price(quantity)} at ${format.price(price)}`);
      return id;
    },

    updatePrice(id, price, profit) {
      openTradeById(id);
      db.trades.setPrice(id, positive(price, 'price'), profit === undefined ? null : finite(profit, 'profit'));
    },

    closeTrade(id, { price, fee = 0, profit, time, why }) {
      const trade = openTradeById(id);
      const pnl = db.trades.close(trade, {
        price: positive(price, 'price'),
        fee: finite(fee, 'fee'),
        pnl: profit === undefined ? undefined : finite(profit, 'profit'),
        time: isoTime(time),
      });
      ctx.log(`Closed ${trade.side} ${trade.symbol} at ${format.price(price)}: ${format.signed(pnl)}${why ? ` (${why})` : ''}`);
      return pnl;
    },

    openTrades: () => db.trades.openList(book()),
    totalProfit: () => db.trades.stats(book()).total,

    showChart({ symbol, candles, lines = [] }) {
      chart = { ...book(), symbol, timeframe: settings.timeframe, candles, lines };
    },

    save: (key, value) => db.settings.setMemory(settings.mode, key, value),
    load: (key) => db.settings.getMemory(settings.mode, key),
  };
  return ctx;
}

function halt(current) {
  current.stopped = true;
  for (const finish of [...current.wake]) finish();
}

// Ends a run and waits for the bot's own stop() and its ctx.every() functions. They may still be busy with an order,
// so "run" is kept until they are done: a new start is refused meanwhile, and two bots never trade at the same time.
async function end(current, after, options) {
  halt(current);
  status = { ...status, state: 'stopping', note: null };
  try {
    if (typeof current.bot.stop === 'function') await current.bot.stop(current.ctx, options);
  } catch (err) {
    db.botLogs.add('error', `Error while stopping: ${err?.message || err}`);
  }
  await Promise.allSettled(current.loops);
  run = null;
  status = { startedAt: null, error: null, note: null, ...after };
}

// The bot broke: stop it and show why on the dashboard.
function fail(err) {
  const message = String(err?.message || err);
  db.botLogs.add('error', `Bot stopped because of an error: ${message}`);
  const after = { state: 'error', error: message };
  if (!run) status = { startedAt: null, note: null, ...after };
  else if (!run.ending) run.ending = end(run, after);
}

function start() {
  if (run) throw new Error('The bot is already running.');

  const settings = Object.freeze(db.settings.get());
  const current = { stopped: false, wake: new Set(), loops: [], ending: null, account: db.settings.getAccount(settings.mode).id };
  current.ctx = createContext(current, settings);

  try {
    // Load the bot's files fresh, so changes to them work without restarting the website.
    const botFile = require.resolve(process.env.BOT_FILE || './bot');
    for (const file of Object.keys(require.cache)) {
      if (file === botFile || (path.dirname(file) === __dirname && file !== __filename)) delete require.cache[file];
    }
    current.bot = require(botFile);
    if (typeof current.bot.start !== 'function') throw new Error('bot/bot.js must export a start(ctx) function.');
  } catch (err) {
    return fail(err);
  }

  run = current;
  chart = null;
  status = { state: 'running', startedAt: new Date().toISOString(), error: null, note: null };
  db.botLogs.add('info', `Bot started (${format.modes[settings.mode]}, ${settings.symbol}, ${settings.timeframe})`);

  // Not awaited: a bot may loop inside start() for as long as it runs.
  (async () => current.bot.start(current.ctx))().catch((err) => {
    if (run === current && !current.stopped) fail(err);
    else db.botLogs.add('error', `Error while stopping: ${err?.message || err}`);
  });
}

// Resolves when the bot has stopped, or after 10 seconds. If it is not done by then, it stays "stopping".
async function stop(options) {
  if (!run) return;
  const current = run;
  if (!current.ending) {
    current.ending = end(current, { state: 'stopped' }, options).then(() => db.botLogs.add('info', 'Bot stopped'));
  }
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, STOP_TIMEOUT, true); });
  if ((await Promise.race([current.ending, late])) === true) {
    db.botLogs.add('warn', 'The bot is still finishing its last step. It cannot be started again until that is done.');
  }
  clearTimeout(timer);
}

module.exports = {
  start,
  stop,
  fail,
  isActive: () => run !== null,
  getStatus: () => ({ ...status }),
  getChart: () => chart,
};
