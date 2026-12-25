/*
 * THE TRADING BOT
 *
 * Every 10 seconds it looks at the market and holds a trade in the direction of the trend.
 *   strategy.js   decides which way the trend goes. Change this to trade by your own rule
 *   paper.js      trades practice money at live Binance prices
 *   mt5.js        trades on a MetaTrader 5 demo account
 *
 * To run a completely different bot, replace this file with one that exports start(ctx) and stop(ctx).
 * After any change in this folder, stop and start the bot to load it. What ctx offers:
 *
 *   ctx.settings                     Values from the Bot page: mode ('paper', 'demo' or 'live'), symbol, timeframe,
 *                                    currency, orderSize, lots, stopLoss, takeProfit, maxOpenTrades
 *   ctx.running                      true until the bot is stopped
 *   ctx.every(ms, fn)                Run fn now, then again ms after each run. Errors are logged and the next
 *                                    run still happens. Use this, not setInterval: an error inside a plain
 *                                    setInterval would crash the website
 *   await ctx.sleep(ms)              Wait; returns early if the bot is stopped
 *   ctx.log(message, level)          Write to the bot log. level: 'info' (default), 'warn', 'error'
 *   ctx.note(text)                   What the bot is doing right now, shown next to its status
 *   ctx.setBalance(amount)           Show your account balance on the dashboard
 *   ctx.setAccount(id, currency)     Which broker account is used. Each account has its own trades and totals
 *   ctx.openTrade({ symbol, side, quantity, price, stopLoss, takeProfit, ticket, time })
 *                                    side: 'long' or 'short'. The last four are optional. Returns the trade id
 *   ctx.updatePrice(id, price, profit)   Update an open trade
 *   ctx.closeTrade(id, { price, fee, profit, time, why })   fee is the total for the trade. Returns the profit
 *                                    profit, here and above: only when the broker reports it, otherwise it is calculated
 *   ctx.openTrades()                 Trades still open, including from before a restart
 *   ctx.totalProfit()                Profit of all closed trades
 *   ctx.showChart({ symbol, candles, lines })   Fill "Bot trades" on the dashboard. candles, oldest first:
 *                                    [{ time (seconds, UTC), open, high, low, close }]. lines, two at most: [{ name, values }]
 *   ctx.save(key, value), ctx.load(key)   Remember something, also after a restart
 *
 * IMPORTANT: openTrade and closeTrade only RECORD trades. Placing real orders is the bot's own job, and it must
 * check ctx.settings.mode before it does. Keep API keys in the .env file (process.env.MY_KEY), never in this folder.
 */
const strategy = require('./strategy');

const ACCOUNTS = { paper: require('./paper'), demo: require('./mt5') };
const CHECK_EVERY = 10_000;
const RETRY_AFTER = 60_000; // what was refused is tried again after a minute

let account = null;
let checking = null; // the check that is running
const refused = new Map(); // what was refused -> { why, until }

async function check(ctx) {
  await account.update(); // prices, and trades that reached their stop loss or take profit

  // Any other symbol that still has a trade from earlier settings.
  const others = ctx.openTrades().map((t) => t.symbol).filter((symbol) => symbol !== account.symbol);
  for (const symbol of new Set(others)) {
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
    refused.delete(failure);
    return true;
  } catch (err) {
    if (err.unsure) throw err; // an order may have gone through after all, which the next update() will show
    if (err.message !== before?.why) ctx.log(`${failure}: ${err.message}`, 'error');
    refused.set(failure, { why: err.message, until: Date.now() + RETRY_AFTER });
    return false;
  }
}

// Closes the trades that go against the trend.
async function exit(ctx, symbol, { trend }) {
  for (const trade of ctx.openTrades()) {
    if (trade.symbol === symbol && trend && trade.side !== trend && ctx.running) {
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
  const mine = open.find((t) => t.symbol === symbol);

  if (since === null) return ctx.note(trend ? 'Waiting for the trend to change' : `Waiting for more price history of ${symbol}`);
  if (mine) {
    if (mine.side !== trend) return ctx.note(`The trend is ${direction}, but the ${mine.side} trade could not be closed yet`);
    if (!traded) ctx.save(memory, since);
    return ctx.note(`The trend is ${direction}. Holding a ${mine.side} trade in ${symbol}`);
  }
  if (traded) return ctx.note(`The trend is ${direction} and was already traded. Waiting for it to change`);
  if (open.length >= maxOpenTrades) return ctx.note(`The trend is ${direction}, but the limit of ${maxOpenTrades} open trade(s) is reached`);
  if (!ctx.running) return;

  // Remembered before ordering: if the connection breaks right now, missing one trade is better than opening it twice.
  ctx.save(memory, since);
  if (await attempt(ctx, `Could not open ${symbol}`, () => account.open(trend))) {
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
    } catch (err) {
      ctx.log(`Could not close ${trade.symbol}: ${err.message}`, 'error');
    }
  }
}

module.exports = {
  async start(ctx) {
    const connectTo = ACCOUNTS[ctx.settings.mode];
    if (!connectTo) throw new Error('This bot trades practice money only. Choose Paper or MetaTrader 5 demo as the trading type.');
    account = connectTo(ctx);
    try {
      await account.connect();
    } catch (err) {
      if (!ctx.running) return; // stopped while connecting
      throw err;
    }
    ctx.every(CHECK_EVERY, () => (checking = check(ctx)));
  },

  // Open trades stay open, unless the person asked to close them.
  async stop(ctx, { closeTrades = false } = {}) {
    if (!account) return;
    try {
      await checking?.catch(() => {}); // an order may be on its way
      if (closeTrades) await closeAll(ctx);
    } finally {
      account.disconnect();
    }
  },
};
