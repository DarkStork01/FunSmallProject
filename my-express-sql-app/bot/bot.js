/*
 * THE TRADING BOT
 *
 * Every 10 seconds it looks at the market and holds a trade in the direction of the trend.
 *   strategy.js   decides which way the trend goes. Change this to trade by your own rule
 *   paper.js      trades practice money at live Binance prices
 *   mt5.js        trades on a MetaTrader 5 demo account
 * It also carries out orders that a person gives by hand, for example in Telegram.
 *
 * To run a completely different bot, replace this file with one that exports start(ctx) and stop(ctx).
 * After any change in this folder, stop and start the bot to load it. What ctx offers:
 *
 *   ctx.settings                     Values from the Bot page: mode ('paper', 'demo' or 'live'), symbol, timeframe,
 *                                    currency, orderSize, lots, stopLoss, takeProfit, maxOpenTrades
 *   ctx.running                      true until the bot is stopped
 *   ctx.auto                         false while automatic trading is switched off
 *   ctx.every(ms, fn)                Run fn now, then again ms after each run. Errors are logged and the next
 *                                    run still happens. Use this, not setInterval: an error inside a plain
 *                                    setInterval would crash the website
 *   await ctx.sleep(ms)              Wait; returns early if the bot is stopped
 *   ctx.log(message, level)          Write to the bot log. level: 'info' (default), 'warn', 'error'
 *   ctx.note(text)                   What the bot is doing right now, shown next to its status
 *   ctx.tell(text)                   Something people must know: a warning in the bot log and a message in Telegram
 *   ctx.trouble(text)                Something does not work right now. Repeat it while it lasts; Telegram tells after 5 minutes
 *   ctx.setBalance(amount)           Show your account balance on the dashboard
 *   ctx.setAccount(id, currency)     Which broker account is used. Each account has its own trades and totals
 *   ctx.openTrade({ symbol, side, quantity, price, stopLoss, takeProfit, ticket, manual, time })
 *                                    side: 'long' or 'short'. The last five are optional. Returns the trade id
 *   ctx.updatePrice(id, price, profit)   Update an open trade
 *   ctx.pricesUpdated()              The prices of all open trades are up to date now
 *   ctx.setLevels(id, { stopLoss, takeProfit, since })   Note a new stop loss and take profit. null means none
 *   ctx.setQuantity(id, quantity)    Note a new size
 *   ctx.closeTrade(id, { price, fee, profit, time, why })   fee is the total for the trade. Returns the profit
 *                                    profit, here and above: only when the broker reports it, otherwise it is calculated
 *   ctx.openTrades()                 Trades still open, including from before a restart
 *   ctx.totalProfit()                Profit of all closed trades
 *   ctx.showChart({ symbol, candles, lines })   Fill "Bot trades" on the dashboard. candles, oldest first:
 *                                    [{ time (seconds, UTC), open, high, low, close }]. lines, two at most: [{ name, values }]
 *   ctx.save(key, value), ctx.load(key)   Remember something, also after a restart
 *
 * To take orders by hand it can also export open, close, setLevels, quote, estimate and settled, as at the end of this file.
 *
 * IMPORTANT: openTrade and closeTrade only RECORD trades. Placing real orders is the bot's own job, and it must
 * check ctx.settings.mode before it does. Keep API keys in the .env file (process.env.MY_KEY), never in this folder.
 */
const strategy = require('./strategy');
const format = require('../format');

const ACCOUNTS = { paper: require('./paper'), demo: require('./mt5') };
const CHECK_EVERY = 10_000;
const RETRY_AFTER = 60_000; // what was refused is tried again after a minute
const DOUBT_ENDS = 60_000; // an order without a clear answer that has no effect within a minute did not go through

let account = null;
let connected = false;
let busy = Promise.resolve(); // done when the last job in the queue is done
const refused = new Map(); // what was refused -> { why, until }
const doubts = new Set(); // orders by hand without a clear answer: { symbol, id, known, since }

// Checks and orders wait for each other here, so they never get in each other's way.
function inTurn(job) {
  const result = busy.then(job);
  busy = result.catch(() => {});
  return result;
}

async function check(ctx) {
  if (!ctx.running) return;
  await account.update(); // prices, and trades that reached their stop loss or take profit
  ctx.pricesUpdated();
  settleDoubts(ctx);

  // Any other symbol in which the strategy still has a trade from earlier settings.
  const others = ctx.openTrades().filter((t) => !t.manual && t.symbol !== account.symbol).map((t) => t.symbol);
  for (const symbol of ctx.auto ? new Set(others) : []) {
    await attempt(ctx, `Could not follow ${symbol}`, async () => {
      const { candles, wait } = await account.candles(symbol);
      if (!wait) await exit(ctx, symbol, strategy.read(candles.slice(0, -1)));
    });
  }

  const { symbol } = account;
  const { candles, wait } = await account.candles(symbol); // wait: why these prices are not good enough to trade on now
  const signal = strategy.read(candles.slice(0, -1)); // the newest candle is still moving
  ctx.showChart({ symbol, lines: signal.lines, candles: candles.map((c) => ({ ...c, time: c.time - account.clockShift })) });
  if (wait) return ctx.note(wait);
  if (!ctx.auto) return ctx.note('Automatic trading is off. Only orders given by hand are carried out');
  await exit(ctx, symbol, signal);
  await enter(ctx, signal);
}

// Does something that can be refused, such as an order while the market is closed. The reason is logged once and it is
// tried again after a minute, while everything else goes on. Returns whether it worked.
async function attempt(ctx, failure, action) {
  const before = refused.get(failure);
  if (before && Date.now() < before.until) return false;
  try {
    await action();
    if (refused.delete(failure)) ctx.trouble(null);
    return true;
  } catch (err) {
    if (err.unsure) throw err; // an order may have gone through after all, which the next update() will show
    const problem = `${failure}: ${err.message}`;
    if (err.message !== before?.why) ctx.log(problem, 'error');
    ctx.trouble(problem);
    refused.set(failure, { why: err.message, until: Date.now() + RETRY_AFTER });
    return false;
  }
}

// Closes the trades of the strategy that go against the trend. Trades opened by hand are left alone.
async function exit(ctx, symbol, { trend }) {
  for (const trade of ctx.openTrades()) {
    if (trade.symbol === symbol && !trade.manual && trend && trade.side !== trend && ctx.running && ctx.auto) {
      await attempt(ctx, `Could not close ${symbol}`, () => account.close(trade, 'Trend changed'));
    }
  }
}

// Opens a trade in the direction of the trend, once per trend: after a stop loss or take profit it waits
// for the trend to change.
async function enter(ctx, { trend, since }) {
  const { symbol } = account;
  const { timeframe, maxOpenTrades } = ctx.settings;
  const direction = trend === 'long' ? 'up' : 'down';
  const memory = `last trend of ${account.id} ${symbol} ${timeframe}`;
  const last = ctx.load(memory); // when the trend began that was traded last
  const traded = last !== null && since <= last;
  const open = ctx.openTrades();
  const mine = open.find((t) => t.symbol === symbol && !t.manual);

  if (since === null) return ctx.note(trend ? 'Waiting for the trend to change' : `Waiting for more price history of ${symbol}`);
  if (mine) {
    if (mine.side !== trend) return ctx.note(`The trend is ${direction}, but the ${mine.side} trade could not be closed yet`);
    if (!traded) ctx.save(memory, since);
    return ctx.note(`The trend is ${direction}. Holding a ${mine.side} trade in ${symbol}`);
  }
  if (traded) return ctx.note(`The trend is ${direction} and was already traded. Waiting for it to change`);
  if (open.length >= maxOpenTrades) return ctx.note(`The trend is ${direction}, but the limit of ${maxOpenTrades} open trade(s) is reached`);
  if (!ctx.running || !ctx.auto) return;

  // Remembered before ordering: if the connection breaks right now, missing one trade is better than opening it twice.
  ctx.save(memory, since);
  if (await attempt(ctx, `Could not open ${symbol}`, () => account.open({ side: trend }))) {
    ctx.note(`The trend is ${direction}. Opened a ${trend} trade in ${symbol}`);
  } else {
    ctx.save(memory, last); // surely not opened, so it can be tried again
    ctx.note(`The trend is ${direction}, but the trade was refused. Trying again every minute`);
  }
}

async function closeAll(ctx) {
  // An order that got no answer may have become a trade, so look once more.
  await account.update().catch((err) => ctx.log(err.message, 'error'));
  for (const trade of ctx.openTrades()) {
    try {
      await account.close(trade, 'Bot stopped');
      if (ctx.openTrades().some((t) => t.id === trade.id)) throw new Error('the order did not go through, or only in part');
    } catch (err) {
      ctx.log(`Could not close ${trade.symbol}: ${err.message}`, 'error');
    }
  }
}

/* ---------- Orders by hand ---------- */

// until: the time after which the order is too late, because the price would no longer be the one the person saw.
// The job gets a function to check that again right before it sends the order.
function byHand(ctx, until, job) {
  if (!connected) throw new Error('Still connecting. Try again in a moment.');
  const inTime = () => {
    if (!ctx.running) throw new Error('Trading was stopped. Nothing was done.');
    if (Date.now() > until) throw new Error('The connection was too slow, so nothing was done. Try again.');
  };
  return inTurn(() => {
    inTime();
    return job(inTime);
  });
}

// Brings one trade up to date, because it may have reached its stop loss a moment ago. Undefined when it has ended.
async function current(ctx, id) {
  const find = () => ctx.openTrades().find((t) => t.id === id);
  if (find()) await account.update(find());
  return find();
}

// Waits for the answer to an order. When there is none, or an unclear one, settleDoubts() finds out what became of it.
async function certain(ctx, action) {
  try {
    return await action();
  } catch (err) {
    if (!err.unsure) throw err;
    ctx.log(err.message, 'warn');
    return null;
  }
}

// final: nobody looks again after this, because the bot is stopped.
function settleDoubts(ctx, final = false) {
  const open = ctx.openTrades();
  for (const doubt of doubts) {
    const { symbol, id, known, since } = doubt;
    const settled = id ? !open.some((t) => t.id === id) : open.some((t) => t.manual && t.symbol === symbol && !known.has(t.id));
    if (!settled && !final && Date.now() - since < DOUBT_ENDS) continue;
    doubts.delete(doubt);
    if (!settled) {
      ctx.tell(id
        ? `The trade in ${symbol} is still open: the order to close it did not go through, or only in part. You can try again.`
        : `The order in ${symbol} did not become an open trade, so it seems it did not go through. Look in MetaTrader before you try again.`);
    }
  }
}

module.exports = {
  async start(ctx) {
    const connectTo = ACCOUNTS[ctx.settings.mode];
    if (!connectTo) throw new Error('This bot trades practice money only. Choose Paper or MetaTrader 5 demo as the trading type.');
    account = connectTo(ctx);
    ctx.note('Connecting');
    try {
      await inTurn(() => account.connect());
    } catch (err) {
      if (!ctx.running) return; // stopped while connecting
      throw err;
    }
    connected = true;
    ctx.every(CHECK_EVERY, () => inTurn(() => check(ctx)));
  },

  // Open trades stay open, unless the person asked to close them.
  async stop(ctx, { closeTrades = false } = {}) {
    if (!account) return;
    try {
      if (connected || closeTrades) await busy; // an order may be on its way. Those still waiting refuse by themselves
      if (closeTrades) await closeAll(ctx);
      else if (doubts.size) await account.update().then(() => settleDoubts(ctx, true)).catch((err) => ctx.log(err.message, 'error'));
    } finally {
      account.disconnect();
    }
  },

  // Done when everything asked for so far is done.
  settled: () => busy,

  // An order is { side, symbol, size, stopLoss, takeProfit }. The size is in the account's currency, or in lots with
  // MetaTrader. Stop loss and take profit are in %, 0 for none.
  // Before it is given, quote() tells { symbol, buy, sell, lose, earn }: the exact name, the prices, and about how much
  // money the stop loss would lose and the take profit would earn, or null. "free" and "lots" are the limits of the size.
  // With "strict" it fails when MetaTrader does not accept the number of lots.
  quote: (ctx, order) => byHand(ctx, Date.now() + 20_000, () => account.quote(order)),
  estimate: (ctx, trade, price) => account.estimate(trade, price),

  // Returns the trade id, or null when it is not certain yet.
  open: (ctx, order, until) => byHand(ctx, until, async (inTime) => {
    const { symbol } = order;
    const { maxOpenTrades } = ctx.settings;
    const open = ctx.openTrades();
    if (open.length >= maxOpenTrades) throw new Error(`The limit of ${maxOpenTrades} open trade(s) is reached.`);
    if ([...doubts].some((d) => !d.id && d.symbol === symbol)) {
      throw new Error(`It is not certain yet whether your last order in ${symbol} went through. Wait a minute.`);
    }
    const id = await certain(ctx, () => account.open({ ...order, manual: true }, inTime));
    if (!id) doubts.add({ symbol, known: new Set(open.map((t) => t.id)), since: Date.now() });
    return id;
  }),

  close: (ctx, id, until) => byHand(ctx, until, async (inTime) => {
    const trade = await current(ctx, id);
    if (!trade) return; // it has just ended by itself
    await certain(ctx, () => account.close(trade, 'Closed by hand', inTime));
    const known = [...doubts].some((d) => d.id === id); // asked twice, told once
    if (!known && ctx.openTrades().some((t) => t.id === id)) doubts.add({ symbol: trade.symbol, id, since: Date.now() });
  }),

  // levels: { stopLoss, takeProfit } as prices. One that is left out stays as it is, null removes it.
  setLevels: (ctx, id, levels, until) => byHand(ctx, until, async (inTime) => {
    const trade = await current(ctx, id);
    if (!trade) throw new Error('This trade has already ended.');
    const price = trade.current_price;
    const up = trade.side === 'long' ? 1 : -1;
    const wrong = (name, where) => new Error(`The ${name} of this trade must be ${where} the price now (${format.price(price)}).`);
    if (levels.stopLoss && (price - levels.stopLoss) * up <= 0) throw wrong('stop loss', up > 0 ? 'below' : 'above');
    if (levels.takeProfit && (levels.takeProfit - price) * up <= 0) throw wrong('take profit', up > 0 ? 'above' : 'below');
    await account.setLevels(trade, levels, inTime);
  }),
};
