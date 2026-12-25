// Trades on a MetaTrader 5 demo account. MetaTrader can only be controlled from Python, so this runs
// mt5/worker.py beside it and talks to it in lines of JSON: one request, one answer.
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');
const { money } = require('../format');
const { CANDLES } = require('./strategy');

const FOLDER = path.join(__dirname, 'mt5', 'python');
const PYTHON = process.env.MT5_PYTHON || path.join(FOLDER, 'python.exe');
const WORKER = path.join(__dirname, 'mt5', 'worker.py');
const ANSWER_TIME = 30_000;
const CONNECT_TIME = 120_000; // MetaTrader may have to open and log in first
const MISSING_CHECKS = 30;

// "unsure" marks an error after which an order may or may not have gone through.
const problem = (message, unsure = true) => Object.assign(new Error(message), { unsure });

// "npm run mt5:setup" writes the file "ready" last, so a setup that was interrupted does not count.
const isReady = () => Boolean(process.env.MT5_PYTHON) || fs.existsSync(path.join(FOLDER, 'ready'));

function startWorker() {
  if (!isReady()) {
    throw new Error('The MetaTrader 5 connection is not set up yet. Run "npm run mt5:setup" in the project folder once, then start the bot again.');
  }
  // Python's own error reports go to the server console, not to the website. Without the setting for OpenBLAS, a part
  // of Python's number library, it reserves 500 MB of memory that it never uses.
  const child = spawn(PYTHON, ['-I', '-u', WORKER], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, OPENBLAS_NUM_THREADS: '1' },
  });
  const waiting = new Map(); // request id -> { resolve, reject, timer }
  let lastId = 0;

  const worker = {
    ended: false,

    request(method, params, time = ANSWER_TIME) {
      return new Promise((resolve, reject) => {
        if (worker.ended) return reject(problem('The MetaTrader connection has ended', false));
        const id = ++lastId;
        const timer = setTimeout(() => worker.end('MetaTrader 5 did not answer in time'), time);
        waiting.set(id, { resolve, reject, timer });
        child.stdin.write(`${JSON.stringify({ id, method, params })}\n`);
      });
    },

    end(reason) {
      if (worker.ended) return;
      worker.ended = true;
      for (const { reject, timer } of waiting.values()) {
        clearTimeout(timer);
        reject(problem(reason));
      }
      waiting.clear();
      child.stdin.end(); // the worker says goodbye to MetaTrader and quits
      setTimeout(() => child.kill(), 3000).unref();
    },
  };

  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let answer;
    try {
      answer = JSON.parse(line);
    } catch {
      return console.error('MetaTrader worker:', line);
    }
    const request = waiting.get(answer.id);
    if (!request) return;
    waiting.delete(answer.id);
    clearTimeout(request.timer);
    if (answer.error) request.reject(problem(answer.error, answer.kind !== 'refused'));
    else request.resolve(answer.result);
    if (answer.kind === 'lost') worker.end(answer.error); // the next request makes a new connection
  });
  child.stdin.on('error', () => {}); // the worker is gone, which "close" reports
  child.on('error', (err) => worker.end(`The MetaTrader connection could not start (${err.message})`));
  child.on('close', () => worker.end('The MetaTrader connection stopped unexpectedly'));
  return worker;
}

module.exports = (ctx) => {
  const { settings } = ctx;
  const missing = new Map(); // ticket -> how many checks in a row MetaTrader did not know it
  const reasons = new Map(); // ticket -> why the bot closed it
  const worth = new Map(); // symbol -> what one lot earns when its price rises by 1
  let worker = null;
  let closed = false; // after disconnect() there are no new connections
  let account = null; // { login, server, currency, symbol } once connected
  let clockShift = ctx.load('clockShift'); // seconds the broker's clock is ahead of UTC, null when never known

  function learnClock(shift) {
    if (shift === null || shift === clockShift) return;
    clockShift = shift;
    ctx.save('clockShift', shift);
  }
  const utc = (time) => (clockShift === null ? undefined : Math.min(Date.now(), (time - clockShift) * 1000));

  async function connect() {
    const first = account === null;
    if (first) ctx.log('Connecting to MetaTrader 5...');
    worker = startWorker();
    let answer;
    try {
      answer = await worker.request('connect', {
        symbol: settings.symbol,
        lots: settings.lots,
        path: process.env.MT5_PATH || null,
        account: account && account.login,
      }, CONNECT_TIME);
    } catch (err) {
      worker.end(err.message);
      throw problem(err.message, false); // whatever was to be done after this surely did not happen
    }
    account = answer;
    learnClock(answer.clockShift);
    if (first) {
      const left = ctx.openTrades().filter((t) => t.account !== String(answer.login)).length;
      if (left) ctx.log(`This is another account than last time. The ${left} open trade(s) of that one are not followed here.`, 'warn');
      ctx.log(`Connected to demo account ${answer.login} at ${answer.server}. ` +
        `Trading ${settings.lots} lots of ${answer.symbol}. Balance: ${money(answer.balance)} ${answer.currency}`);
    }
    ctx.setAccount(answer.login, answer.currency);
    ctx.setBalance(answer.balance);
  }

  // inTime() fails when an order has become too late, which connecting again can cause.
  async function call(method, params, inTime = () => {}) {
    if (closed) throw problem('Trading was stopped', false);
    if (!worker || worker.ended) await connect();
    inTime();
    return worker.request(method, params);
  }

  function record({ symbol, side, lots, entry, stopLoss, takeProfit, ticket, manual, time, ...position }) {
    worth.set(symbol, position.worth);
    return ctx.openTrade({ symbol, side, quantity: lots, price: entry, stopLoss, takeProfit, ticket, manual, time: utc(time) });
  }

  // Stop loss, take profit and size can also have been changed in MetaTrader itself.
  function copy(trade, position) {
    const { price, profit, lots, stopLoss, takeProfit } = position;
    worth.set(trade.symbol, position.worth);
    ctx.updatePrice(trade.id, price, profit);
    if (lots !== trade.quantity) ctx.setQuantity(trade.id, lots);
    if (stopLoss !== trade.stop_loss || takeProfit !== trade.take_profit) ctx.setLevels(trade.id, { stopLoss, takeProfit });
  }

  // MetaTrader has the last word: copy which trades are open there and how the others ended.
  async function update() {
    const known = new Map(ctx.openTrades().map((trade) => [trade.ticket, trade]));
    const { balance, open, ended } = await call('sync', { tickets: [...known.keys()] });
    ctx.setBalance(balance);

    for (const position of open) {
      const trade = known.get(position.ticket);
      if (trade) copy(trade, position);
      else record(position); // the bot opened it, but was interrupted before it could note that down
      known.delete(position.ticket);
      missing.delete(position.ticket);
    }
    for (const { ticket, price, fee, profit, why, byItself, time } of ended) {
      const trade = known.get(ticket);
      const end = utc(time);
      ctx.closeTrade(trade.id, {
        price, fee, profit,
        why: (!byItself && reasons.get(ticket)) || why,
        time: end && Math.max(end, Date.parse(trade.opened_at)),
      });
      known.delete(ticket);
    }

    // Not in the list does not prove that a trade ended: MetaTrader can be a moment behind. It stays open here
    // until its result arrives.
    for (const ticket of known.keys()) {
      const checks = (missing.get(ticket) || 0) + 1;
      missing.set(ticket, checks);
      if (checks === MISSING_CHECKS) {
        ctx.log(`MetaTrader 5 shows neither trade ${ticket} nor its result. It stays open here until the result arrives.`, 'warn');
      }
    }
  }

  return {
    get id() { return `mt5 ${account.login}`; },
    get symbol() { return account.symbol; }, // the broker's spelling
    get clockShift() { return clockShift ?? 0; },
    connect,
    update,

    async candles(symbol) {
      const answer = await call('candles', { symbol, timeframe: settings.timeframe, count: CANDLES });
      learnClock(answer.clockShift);
      return {
        candles: answer.rows.map(([time, open, high, low, close]) => ({ time, open, high, low, close })),
        wait: !answer.live ? `No new prices of ${symbol} are coming in right now. The market may be closed`
          : answer.loading ? `Waiting for MetaTrader 5 to load the prices of ${symbol}`
          : null,
      };
    },

    async quote({ symbol, size, stopLoss, takeProfit, strict = false }) {
      const answer = await call('quote', { symbol, lots: strict ? size : null });
      const outcome = (percent) => (percent && answer.worth ? (size * answer.worth * answer.buy * percent) / 100 : null);
      return { ...answer, lose: outcome(stopLoss), earn: outcome(takeProfit) };
    },

    // Without its own values, a trade gets those of the settings.
    async open({ side, symbol = account.symbol, size = settings.lots, stopLoss = settings.stopLoss, takeProfit = settings.takeProfit, manual = false }, inTime) {
      const position = await call('open', { symbol, side, lots: size, stopLoss, takeProfit, manual }, inTime);
      // MetaTrader can be a moment behind and show an older trade as the new one. null: the next update() finds it.
      const isNew = position && !ctx.openTrades().some((t) => t.ticket === position.ticket);
      return isNew ? record(position) : null;
    },

    async close(trade, why, inTime) {
      reasons.set(trade.ticket, why);
      try {
        await call('close', { ticket: trade.ticket }, inTime);
      } catch (err) {
        if (!err.unsure) reasons.delete(trade.ticket); // refused, so it will end for another reason
        throw err;
      }
      try {
        await update();
      } catch (err) {
        throw problem(err.message); // the order did go through, so this must not look as if it was refused
      }
    },

    async setLevels(trade, { stopLoss, takeProfit }, inTime) {
      const position = await call('levels', { ticket: trade.ticket, stopLoss, takeProfit }, inTime);
      if (position) copy(trade, position);
    },

    estimate(trade, price) {
      const move = trade.side === 'long' ? price - trade.entry_price : trade.entry_price - price;
      return worth.get(trade.symbol) ? move * trade.quantity * worth.get(trade.symbol) : null;
    },

    disconnect() {
      closed = true;
      if (worker) worker.end('The bot was stopped');
    },
  };
};
module.exports.isReady = isReady;
