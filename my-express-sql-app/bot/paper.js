// Paper trading: practice money at real prices. No order is ever sent anywhere.
// Prices come from Binance's public market data, which needs no account and no key.
const { money, roundLike } = require('../format');
const { CANDLES } = require('./strategy');

const HOST = 'https://data-api.binance.vision';
const START_BALANCE = 10_000;
const FEE = 0.001; // Binance's standard 0.1% of the order, paid when opening and again when closing
const MINUTE = 60;

// One name for each market, however a person writes it: ETH, eth-usdt and ETHUSDT are all ETH/USDT.
// Every pair must be paid for in the account's own currency, or its profits could not be added up. For an account in US
// dollars that is USDT, which is worth one dollar: Binance does not trade in dollars.
function pairFor(text, currency) {
  const own = currency === 'USD' ? 'USDT' : currency;
  const [name, paidIn] = text.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  if (!name) throw new Error('Enter a symbol such as BTC/USDT.');
  if (paidIn && paidIn !== own && paidIn !== currency) {
    throw new Error(`${name}/${paidIn} is traded in ${paidIn}, but this account is in ${currency}. Choose ${name}/${own}, or change the currency in the settings.`);
  }
  const end = !paidIn && [own, currency].find((c) => name.endsWith(c) && name !== c); // written in one word
  return `${end ? name.slice(0, -end.length) : name}/${own}`;
}

async function ask(path, query = {}) {
  let response;
  try {
    response = await fetch(`${HOST}/api/v3/${path}?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(8000) });
  } catch (err) {
    throw Object.assign(new Error(`Cannot reach Binance for prices (${err.cause?.code || err.message})`), { offline: true });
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

// Since when the stop loss and take profit of a trade count, in seconds.
const countsFrom = (trade) => Date.parse(trade.levels_since ?? trade.opened_at) / 1000;

// Finds the moment the price reached the stop loss or take profit, or returns null.
function findExit(trade, minutes) {
  const long = trade.side === 'long';
  const from = countsFrom(trade);
  const { time: newest, close: price } = minutes.at(-1);
  const now = { time: newest, open: price, high: price, low: price };

  // The minute in which they began to count also holds earlier prices, so only its last price counts.
  for (const minute of [...minutes.filter((m) => m.time >= from), now]) {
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
  const symbol = pairFor(ctx.settings.symbol, currency);
  const checkedUntil = new Map(); // trade id -> the newest minute seen, so each check only asks for what is new
  const withoutPrices = new Set(); // ids of trades that Binance has no prices for

  const balance = () => START_BALANCE + ctx.totalProfit();
  const free = () => ctx.openTrades().reduce((left, t) => left - t.entry_price * t.quantity, balance());
  const candles = async (name) => ({ candles: await getCandles(name, { interval: timeframe, limit: CANDLES }), wait: null });
  const newestMinute = async (name) => (await getCandles(name, { interval: '1m', limit: 1 }))[0];

  // The newest minute of a market in which a trade can be opened. Binance still answers for pairs it dropped long ago.
  async function market(name) {
    const [minute, { serverTime }] = await Promise.all([newestMinute(name), ask('time')]);
    if (!minute || serverTime / 1000 - minute.time > 3600) throw new Error(`${name} is not traded on Binance any more. Choose another symbol.`);
    return { minute, serverTime };
  }

  function finish(trade, { price, why, minute }) {
    ctx.closeTrade(trade.id, { price, why, time: minute && within(minute), ...result(trade, price) });
    ctx.setBalance(balance());
  }

  async function follow(trade) {
    const minutes = await minutesSince(trade.symbol, checkedUntil.get(trade.id) ?? countsFrom(trade));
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
      const { serverTime } = await market(symbol); // a wrong symbol should fail now, not later
      const wrong = Math.round(Math.abs(Date.now() - serverTime) / 60_000);
      if (wrong > 1) ctx.log(`The clock of this computer is ${wrong} minutes wrong. Correct it, or times on this site will be wrong too.`, 'warn');
      ctx.setBalance(balance());
      ctx.log(`Paper trading ${symbol} at live Binance prices. Balance: ${money(balance())} ${currency}`);
    },

    // Brings the open trades, or only this one, up to date and closes those that reached their stop loss or take profit,
    // also when that happened while the app was off.
    async update(only) {
      let problem = null;
      for (const trade of only ? [only] : ctx.openTrades()) {
        try {
          await follow(trade);
          if (withoutPrices.delete(trade.id)) ctx.tell(`Binance has prices for ${trade.symbol} again. This trade is watched again.`);
        } catch (err) {
          if (err.offline) throw err;
          if (!err.noPrices) problem ??= err; // trouble with one market must not leave the other trades unwatched
          else if (!withoutPrices.has(trade.id)) {
            withoutPrices.add(trade.id);
            ctx.tell(`Binance has no prices for ${trade.symbol} right now, so nobody can watch this trade. Its stop loss does not work.`);
          }
        }
      }
      if (problem) throw problem;
    },

    // What a person wants to know before opening a trade: the price, and about how much there is to lose and to earn.
    async quote({ symbol: wanted, size, stopLoss: stop, takeProfit: take }) {
      const name = pairFor(wanted, currency);
      const { minute: { close: price } } = await market(name);
      const outcome = (percent) => result({ side: 'long', entry_price: price, quantity: size / price }, price * (1 + percent / 100)).profit;
      return {
        symbol: name, buy: price, sell: price, free: Math.max(0, free()),
        lose: stop ? -outcome(-stop) : null,
        earn: take ? outcome(take) : null,
      };
    },

    // Without its own values, a trade gets those of the settings.
    async open({ side, symbol: wanted = symbol, size = orderSize, stopLoss: stop = stopLoss, takeProfit: take = takeProfit, manual }, inTime = () => {}) {
      const name = pairFor(wanted, currency);
      if (size > free()) throw new Error(`The order of ${money(size)} ${currency} is more than the free balance of ${money(Math.max(0, free()))}`);
      const { minute } = await market(name);
      inTime();
      const price = minute.close;
      const quantity = size / price;
      const up = side === 'long' ? 1 : -1;
      const level = (percent) => (percent ? Math.max(0, roundLike(price * (1 + percent / 100), price)) : 0); // 0 means none
      const id = ctx.openTrade({
        symbol: name, side, price, quantity, manual,
        time: within(minute),
        stopLoss: level(-up * stop),
        takeProfit: level(up * take),
      });
      ctx.updatePrice(id, price, result({ side, entry_price: price, quantity }, price).profit); // the fees count at once
      return id;
    },

    async close(trade, why, inTime = () => {}) {
      if (withoutPrices.has(trade.id)) return finish(trade, { price: trade.current_price, why }); // the last one known
      const minute = await newestMinute(trade.symbol);
      inTime();
      finish(trade, { price: minute.close, why, minute });
    },

    // Only prices from now on count for the new levels.
    async setLevels(trade, { stopLoss: stop = trade.stop_loss, takeProfit: take = trade.take_profit }, inTime) {
      const minute = await newestMinute(trade.symbol);
      inTime();
      ctx.setLevels(trade.id, { stopLoss: stop, takeProfit: take, since: within(minute) });
    },

    estimate: (trade, price) => result(trade, price).profit,

    disconnect() {},
  };
};
