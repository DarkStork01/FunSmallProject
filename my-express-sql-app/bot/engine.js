// Runs the bot in bot/bot.js and gives it the "ctx" object described in that file.
const path = require('path');
const { EventEmitter } = require('events');
const db = require('../db');
const format = require('../format');

const STOP_TIMEOUT = 10_000;
const TROUBLE_ENDS = 90_000; // a problem that was not seen for this long is over

let status = { state: 'stopped', startedAt: null, error: null, note: null };
let run = null; // the current run: { bot, ctx, account, stopped, wake, loops, starting, ending, trouble }
let chart = null; // what the bot last drew with ctx.showChart

// For whoever wants to tell people what happens: 'opened' (trade), 'closed' (trade), 'news' (text) and 'state' (status).
const events = new EventEmitter();

// A moment later and with errors caught, so a listener can never disturb an order.
function tell(event, detail) {
  setImmediate(() => {
    try {
      events.emit(event, detail);
    } catch (err) {
      console.error(err);
    }
  });
}

function setStatus(next) {
  status = next;
  tell('state', getStatus());
}

function getStatus() {
  const { text, since, seen } = run?.trouble ?? {};
  return { ...status, trouble: text && Date.now() - seen < TROUBLE_ENDS ? { text, since } : null };
}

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

    get auto() {
      return db.settings.getAuto();
    },

    log(message, level = 'info') {
      db.botLogs.add(['info', 'warn', 'error'].includes(level) ? level : 'info', String(message));
    },

    note(text) {
      if (!current.stopped) status = { ...status, note: String(text) };
    },

    tell(text) {
      ctx.log(text, 'warn');
      tell('news', String(text));
    },

    trouble(text) {
      const { since, seen } = current.trouble ?? {};
      const now = Date.now();
      current.trouble = text && { text: String(text), since: now - seen < TROUBLE_ENDS ? since : now, seen: now };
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
            if (problem) {
              ctx.log('Working again');
              ctx.trouble(null);
            }
            problem = null;
          } catch (err) {
            const message = String(err?.message || err);
            if (message !== problem) ctx.log(message, 'error');
            ctx.trouble(message);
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

    openTrade({ symbol = settings.symbol, side, quantity, price, stopLoss, takeProfit, ticket, manual, time }) {
      if (side !== 'long' && side !== 'short') throw new Error(`side must be 'long' or 'short', got: ${side}`);
      const id = db.trades.open(book(), {
        symbol: String(symbol),
        side,
        quantity: positive(quantity, 'quantity'),
        price: positive(price, 'price'),
        stopLoss: stopLoss ? positive(stopLoss, 'stopLoss') : null,
        takeProfit: takeProfit ? positive(takeProfit, 'takeProfit') : null,
        ticket: ticket ? String(ticket) : null,
        manual: Boolean(manual),
        time: isoTime(time),
      });
      ctx.log(`Opened ${side} ${symbol}: ${format.price(quantity)} at ${format.price(price)}${manual ? ' (by hand)' : ''}`);
      tell('opened', db.trades.byId(id));
      return id;
    },

    updatePrice(id, price, profit) {
      openTradeById(id);
      db.trades.setPrice(id, positive(price, 'price'), profit === undefined ? null : finite(profit, 'profit'));
    },

    pricesUpdated() {
      db.settings.setPricesAt(settings.mode, new Date().toISOString());
    },

    setLevels(id, { stopLoss, takeProfit, since }) {
      openTradeById(id);
      db.trades.setLevels(id, {
        stopLoss: stopLoss ? positive(stopLoss, 'stopLoss') : null,
        takeProfit: takeProfit ? positive(takeProfit, 'takeProfit') : null,
        since: isoTime(since) ?? null,
      });
    },

    setQuantity(id, quantity) {
      openTradeById(id);
      db.trades.setQuantity(id, positive(quantity, 'quantity'));
    },

    closeTrade(id, { price, fee = 0, profit, time, why }) {
      const trade = openTradeById(id);
      const pnl = db.trades.close(trade, {
        price: positive(price, 'price'),
        fee: finite(fee, 'fee'),
        pnl: profit === undefined ? undefined : finite(profit, 'profit'),
        time: isoTime(time),
        why,
      });
      ctx.log(`Closed ${trade.side} ${trade.symbol} at ${format.price(price)}: ${format.signed(pnl)}${why ? ` (${why})` : ''}`);
      tell('closed', db.trades.byId(id));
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
  setStatus({ ...status, state: 'stopping', note: null });
  try {
    if (typeof current.bot.stop === 'function') await current.bot.stop(current.ctx, options);
  } catch (err) {
    db.botLogs.add('error', `Error while stopping: ${err?.message || err}`);
  }
  await Promise.allSettled(current.loops);
  run = null;
  setStatus({ startedAt: null, error: null, note: null, ...after });
}

// The bot broke: stop it and show why on the dashboard.
function fail(err) {
  const message = String(err?.message || err);
  db.botLogs.add('error', `Bot stopped because of an error: ${message}`);
  db.settings.setWasRunning(false);
  const after = { state: 'error', error: message };
  if (!run) setStatus({ startedAt: null, note: null, ...after });
  else if (!run.ending) run.ending = end(run, after);
}

function start() {
  if (run) throw new Error('The bot is already running.');

  const settings = Object.freeze(db.settings.get());
  const current = { stopped: false, wake: new Set(), loops: [], ending: null, trouble: null, account: db.settings.getAccount(settings.mode).id };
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
  db.settings.setWasRunning(true);
  setStatus({ state: 'running', startedAt: new Date().toISOString(), error: null, note: null });
  db.botLogs.add('info', `Bot started (${format.modes[settings.mode]}, ${settings.symbol}, ${settings.timeframe})`);

  // Not awaited: a bot may loop inside start() for as long as it runs.
  current.starting = (async () => current.bot.start(current.ctx))().catch((err) => {
    if (run === current && !current.stopped) fail(err);
    else db.botLogs.add('error', `Error while stopping: ${err?.message || err}`);
  });
}

// Resolves when the bot has stopped, or after 10 seconds. If it is not done by then, it stays "stopping".
// closeTrades: also close its open trades. shutdown: the whole app is ending, nobody chose to stop trading.
async function stop({ closeTrades = false, shutdown = false } = {}) {
  if (!shutdown) db.settings.setWasRunning(false);
  if (!run) return;
  const current = run;
  if (!current.ending) {
    current.ending = end(current, { state: 'stopped' }, { closeTrades }).then(() => db.botLogs.add('info', 'Bot stopped'));
  }
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, STOP_TIMEOUT, true); });
  if ((await Promise.race([current.ending, late])) === true) {
    db.botLogs.add('warn', 'The bot is still finishing its last step. It cannot be started again until that is done.');
  }
  clearTimeout(timer);
}

// Waits until the bot has finished what it is doing, for 10 seconds at most.
async function settled() {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, STOP_TIMEOUT); });
  await Promise.race([run?.bot.settled?.(), late]);
  clearTimeout(timer);
}

// Resolves once the bot has connected and looked at the prices. Fails with the reason when it could not connect.
async function connected() {
  const current = run;
  if (current) { // none when start() failed at once
    if (typeof current.bot.open !== 'function') return; // another bot may never come back from start()
    await current.starting;
    if (!current.ending) await settled();
    if (!current.ending) return;
    await current.ending;
  }
  throw new Error(status.error || 'Trading was stopped.');
}

/* ---------- Orders a person gives, for example in Telegram. The end of bot.js carries them out. ---------- */

async function order(action, ...details) {
  if (!run) throw new Error('Trading is stopped. Start it first.');
  if (run.stopped) throw new Error('Trading is being stopped. Nothing was done.');
  if (typeof run.bot[action] !== 'function') throw new Error('This bot does not take orders by hand.');
  return run.bot[action](run.ctx, ...details);
}

// Only trades of the account in use can be closed or changed: the broker of another one is not connected.
async function orderFor(id, action, ...details) {
  const trade = db.trades.byId(id);
  if (!trade) throw new Error('This trade does not exist.');
  if (run && (trade.mode !== run.ctx.settings.mode || trade.account !== run.account)) {
    throw new Error('This trade belongs to another account, which is not connected now.');
  }
  await order(action, id, ...details);
  return db.trades.byId(id);
}

// Can be switched at any time. When this resolves, the strategy has also finished what it was doing.
async function setAuto(on) {
  db.settings.setAuto(on);
  if (!run) return;
  status = { ...status, note: null };
  await settled();
}

module.exports = {
  start,
  stop,
  fail,
  connected,
  events,
  getStatus,
  setAuto,
  isActive: () => run !== null,
  getChart: () => chart,

  // "until" is the time after which an order is too late to be carried out.
  // open() gives the trade, or null when it is not certain yet whether the order went through.
  // close() gives the trade as it is now: "closed", or still "open" when the broker has not confirmed it yet.
  quote: (details) => order('quote', details),
  open: async (details, until) => db.trades.byId(await order('open', details, until)) ?? null,
  close: (id, until) => orderFor(id, 'close', until),
  setLevels: (id, levels, until) => orderFor(id, 'setLevels', levels, until),
  // What a trade would earn if it closed at this price, or null when that is not known.
  estimate: (trade, price) => run?.bot.estimate?.(run.ctx, trade, price) ?? null,
};
