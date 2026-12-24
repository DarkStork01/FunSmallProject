// Runs the bot in bot/bot.js and gives it the "ctx" object described in that file.
const db = require('../db');

const STOP_TIMEOUT = 10_000;

let status = { state: 'stopped', startedAt: null, error: null };
let run = null; // the current run: { bot, ctx, stopped, wake }

function positive(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(`${name} must be a number above 0, got: ${value}`);
  return number;
}

function openTradeById(id) {
  const trade = db.trades.byId(id);
  if (!trade) throw new Error(`Trade ${id} does not exist`);
  if (trade.status !== 'open') throw new Error(`Trade ${id} is already closed`);
  return trade;
}

function createContext(current, settings) {
  const ctx = {
    settings,

    get running() {
      return !current.stopped;
    },

    log(message, level = 'info') {
      db.botLogs.add(['info', 'warn', 'error'].includes(level) ? level : 'info', String(message));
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
      (async () => {
        while (!current.stopped) {
          try {
            await fn();
          } catch (err) {
            ctx.log(err?.message || err, 'error');
          }
          await ctx.sleep(ms);
        }
      })();
    },

    setBalance(amount) {
      const number = Number(amount);
      if (!Number.isFinite(number)) throw new Error(`Balance must be a number, got: ${amount}`);
      db.settings.setBalance(settings.mode, number);
    },

    openTrade({ symbol = settings.symbol, side, quantity, price }) {
      if (side !== 'long' && side !== 'short') throw new Error(`side must be 'long' or 'short', got: ${side}`);
      const trade = {
        symbol: String(symbol),
        side,
        mode: settings.mode,
        quantity: positive(quantity, 'quantity'),
        price: positive(price, 'price'),
      };
      const id = db.trades.open(trade);
      ctx.log(`Opened ${side} ${trade.symbol}: ${trade.quantity} at ${trade.price}`);
      return id;
    },

    updatePrice(id, price) {
      openTradeById(id);
      db.trades.setPrice(id, positive(price, 'price'));
    },

    closeTrade(id, { price, fee = 0 }) {
      const trade = openTradeById(id);
      const total = Number(fee);
      if (!Number.isFinite(total)) throw new Error(`fee must be a number, got: ${fee}`);
      const pnl = db.trades.close(trade, { price: positive(price, 'price'), fee: total });
      ctx.log(`Closed ${trade.side} ${trade.symbol} at ${price}: ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}`);
      return pnl;
    },

    openTrades: () => db.trades.openList(settings.mode),
  };
  return ctx;
}

function halt(current) {
  current.stopped = true;
  for (const finish of [...current.wake]) finish();
}

// The bot broke: stop it and show why on the dashboard.
function fail(err) {
  const message = String(err?.message || err);
  if (run) halt(run);
  run = null;
  status = { state: 'error', startedAt: null, error: message };
  db.botLogs.add('error', `Bot stopped because of an error: ${message}`);
}

function start() {
  if (run) throw new Error('The bot is already running.');

  const settings = Object.freeze(db.settings.get());
  const current = { stopped: false, wake: new Set() };
  current.ctx = createContext(current, settings);

  try {
    // Load the file fresh, so a newly pasted bot works without restarting the website.
    const botFile = require.resolve(process.env.BOT_FILE || './bot');
    delete require.cache[botFile];
    current.bot = require(botFile);
    if (typeof current.bot.start !== 'function') throw new Error('bot/bot.js must export a start(ctx) function.');
  } catch (err) {
    return fail(err);
  }

  run = current;
  status = { state: 'running', startedAt: new Date().toISOString(), error: null };
  db.botLogs.add('info', `Bot started (${settings.mode}, ${settings.symbol}, ${settings.timeframe})`);

  // Not awaited: a bot may loop inside start() for as long as it runs.
  (async () => current.bot.start(current.ctx))().catch((err) => {
    if (run === current && !current.stopped) fail(err);
    else db.botLogs.add('error', `Error while stopping: ${err?.message || err}`);
  });
}

async function stop() {
  if (!run || run.stopped) return;
  const current = run;
  halt(current);
  status = { ...status, state: 'stopping' };

  let timer;
  try {
    if (typeof current.bot.stop === 'function') {
      await Promise.race([
        current.bot.stop(current.ctx),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('stop() took longer than 10 seconds')), STOP_TIMEOUT);
        }),
      ]);
    }
  } catch (err) {
    db.botLogs.add('error', `Error while stopping: ${err?.message || err}`);
  }
  clearTimeout(timer);

  if (run !== current) return; // it failed while stopping, and fail() already set the status
  run = null;
  status = { state: 'stopped', startedAt: null, error: null };
  db.botLogs.add('info', 'Bot stopped');
}

module.exports = {
  start,
  stop,
  fail,
  isActive: () => run !== null,
  getStatus: () => ({ ...status }),
};
