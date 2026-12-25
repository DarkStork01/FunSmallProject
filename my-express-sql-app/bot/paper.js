// Paper trading: practice money at real prices. No order is ever sent anywhere.
// Prices come from Binance's public market data, which needs no account and no key.
const { money } = require('../format');
const { CANDLES } = require('./strategy');

const HOST = 'https://data-api.binance.vision';
const START_BALANCE = 10_000;
const FEE = 0.001; // Binance's standard 0.1% of the order, paid when opening and again when closing
const MINUTE = 60;

// BTCUSDT and BTC-USDT are the same market as BTC/USDT, so they get the same name.
const pairName = (symbol) => symbol.replace(/^([A-Z0-9]+?)[^A-Z0-9]?(USDT|USDC|FDUSD|TUSD|BTC|ETH|BNB|EUR|TRY|BRL|JPY)$/, '$1/$2');

async function ask(path, query = {}) {
  let response;
  try {
    response = await fetch(`${HOST}/api/v3/${path}?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(8000) });
  } catch (err) {
    throw new Error(`Cannot reach Binance for prices (${err.cause?.code || err.message})`);
  }
  if (response.status === 400) {
    const message = `Binance has no prices for ${query.symbol}. Paper trading needs a Binance pair such as BTC/USDT, ETH/USDT or EUR/USDT.`;
    throw Object.assign(new Error(message), { noPrices: true });
  }
  if (!response.ok) throw new Error(`Binance answered with error ${response.status}`);
  return response.json();
}

async function getCandles(symbol, options) {
  const rows = await ask('klines', { symbol: symbol.replace(/[^A-Z0-9]/g, ''), ...options });
  return rows.map(([time, open, high, low, close]) => (
    { time: time / 1000, open: Number(open), high: Number(high), low: Number(low), close: Number(close) }
  ));
}

// Now, but never outside the given minute, nor exactly at its start. The candles run on Binance's clock and this
// computer's may be wrong: without this, prices from before a trade opened could close it.
const within = (minute) => Math.min(Math.max(Date.now(), minute.time * 1000 + 1), minute.time * 1000 + 59_999);

// The minute candles from `time` (in seconds) until now. The last one is still moving.
async function minutesSince(symbol, time) {
  const minutes = [];
  let from = Math.floor(time / MINUTE) * MINUTE;
  for (;;) {
    const batch = await getCandles(symbol, { interval: '1m', limit: 1000, startTime: from * 1000 });
    minutes.push(...batch);
    if (batch.length < 1000) return minutes;
    from = batch.at(-1).time + MINUTE;
  }
}

// Finds the moment the price reached the stop loss or take profit, or returns null.
function findExit(trade, minutes) {
  const long = trade.side === 'long';
  const opened = Date.parse(trade.opened_at) / 1000;
  const { time: newest, close: price } = minutes.at(-1);
  const now = { time: newest, open: price, high: price, low: price };

  // The minute in which the trade opened also holds earlier prices, so only its last price counts.
  for (const minute of [...minutes.filter((m) => m.time >= opened), now]) {
    const { open, high, low } = minute;
    const stopped = trade.stop_loss && (long ? low <= trade.stop_loss : high >= trade.stop_loss);
    const reached = trade.take_profit && (long ? high >= trade.take_profit : low <= trade.take_profit);
    // Both in one minute: count the loss, because nobody knows which came first.
    // A price that jumps past the stop closes the trade at that worse price, as it would for real.
    if (stopped) return { minute, why: 'Stop loss', price: long ? Math.min(open, trade.stop_loss) : Math.max(open, trade.stop_loss) };
    if (reached) return { minute, why: 'Take profit', price: trade.take_profit };
  }
  return null;
}

// What closing at this price costs and earns.
function result(trade, price) {
  const move = trade.side === 'long' ? price - trade.entry_price : trade.entry_price - price;
  const fee = (trade.entry_price + price) * trade.quantity * FEE;
  return { fee, profit: move * trade.quantity - fee };
}

module.exports = (ctx) => {
  const { timeframe, currency, orderSize, stopLoss, takeProfit } = ctx.settings;
  const symbol = pairName(ctx.settings.symbol);
  const checkedUntil = new Map(); // trade id -> the newest minute seen, so each check only asks for what is new
  const withoutPrices = new Set(); // ids of trades that Binance has no prices for

  const balance = () => START_BALANCE + ctx.totalProfit();
  const candles = async (name) => ({ candles: await getCandles(name, { interval: timeframe, limit: CANDLES }), wait: null });
  const newestMinute = async (name) => (await getCandles(name, { interval: '1m', limit: 1 }))[0];

  function finish(trade, { price, why, minute }) {
    ctx.closeTrade(trade.id, { price, why, time: minute && within(minute), ...result(trade, price) });
    ctx.setBalance(balance());
  }

  async function follow(trade) {
    const minutes = await minutesSince(trade.symbol, checkedUntil.get(trade.id) ?? Date.parse(trade.opened_at) / 1000);
    if (minutes.length === 0) return;
    const exit = findExit(trade, minutes);
    const { time, close } = minutes.at(-1);
    if (exit) finish(trade, exit);
    else ctx.updatePrice(trade.id, close, result(trade, close).profit);
    checkedUntil.set(trade.id, time);
  }

  return {
    id: 'paper',
    symbol,
    clockShift: 0, // Binance gives times in UTC
    candles,

    async connect() {
      const minute = await newestMinute(symbol); // a wrong symbol should fail now, not later
      const { serverTime } = await ask('time');
      if (!minute || serverTime / 1000 - minute.time > 3600) throw new Error(`${symbol} is not traded on Binance any more. Choose another symbol.`);
      const wrong = Math.round(Math.abs(Date.now() - serverTime) / 60_000);
      if (wrong > 1) ctx.log(`The clock of this computer is ${wrong} minutes wrong. Correct it, or times on this site will be wrong too.`, 'warn');
      ctx.setBalance(balance());
      ctx.log(`Paper trading ${symbol} at live Binance prices. Balance: ${money(balance())} ${currency}`);
    },

    // Brings the open trades up to date and closes those that reached their stop loss or take profit,
    // also when that happened while the app was off.
    async update() {
      for (const trade of ctx.openTrades()) {
        try {
          await follow(trade);
        } catch (err) {
          if (!err.noPrices) throw err;
          withoutPrices.add(trade.id); // skip it, the others must go on. bot.js reports it when it asks for its candles
        }
      }
    },

    async open(side) {
      if (orderSize > balance()) throw new Error(`The order size of ${orderSize} ${currency} is more than the balance of ${money(balance())}`);
      const minute = await newestMinute(symbol);
      const price = minute.close;
      const up = side === 'long' ? 1 : -1;
      const level = (percent) => (percent ? Math.max(0, price * (1 + percent / 100)) : 0); // 0 means none
      ctx.openTrade({
        symbol, side, price,
        time: within(minute),
        quantity: orderSize / price,
        stopLoss: level(-up * stopLoss),
        takeProfit: level(up * takeProfit),
      });
    },

    async close(trade, why) {
      if (withoutPrices.has(trade.id)) return finish(trade, { price: trade.current_price, why }); // the last one known
      const minute = await newestMinute(trade.symbol);
      finish(trade, { price: minute.close, why, minute });
    },

    disconnect() {},
  };
};
