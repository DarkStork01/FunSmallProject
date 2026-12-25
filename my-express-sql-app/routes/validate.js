// Checks shared by every form that changes a user or the bot's settings, and by Telegram.
// Each function returns an error message, or null when the value is fine.
const { modes } = require('../format');

const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];

const text = (value) => (typeof value === 'string' ? value.trim() : '');

// The symbol in a form or a message. A broker's own name, such as EURUSDm, has to stay as it was typed. Paper trading uses
// the prices of Binance, which trades in USDT instead of US dollars, so there EUR/USD means EUR/USDT.
const readSymbol = (symbol, mode) => (mode === 'demo' ? symbol : symbol.toUpperCase().replace(/(?<=\W|\w{3})USD$/, 'USDT'));

function checkProfile({ username, email }) {
  if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username)) {
    return 'Username must be 3 to 30 characters: letters, numbers, dots, dashes or underscores.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
  return null;
}

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters.';
  if (Buffer.byteLength(password) > 72) return 'Password is too long (72 characters at most).';
  return null;
}

function checkSettings({ mode, symbol, timeframe, currency, orderSize, lots, stopLoss, takeProfit, maxOpenTrades }) {
  if (!Object.hasOwn(modes, mode)) return 'Choose a trading type.';
  if (!/^[A-Za-z0-9/:._+#&() -]{2,40}$/.test(symbol)) return 'Enter a symbol such as BTC/USDT, or EURUSD for MetaTrader 5.';
  if (!TIMEFRAMES.includes(timeframe)) return 'Choose a timeframe.';
  if (!/^[A-Z0-9]{2,10}$/.test(currency)) return 'Enter a currency such as USDT.';
  if (!(orderSize > 0 && Number.isFinite(orderSize))) return 'Order size must be above 0.';
  if (!(lots > 0 && lots <= 1000)) return 'Order size must be above 0 lots, for example 0.01.';
  if (!(stopLoss >= 0 && stopLoss <= 100)) return 'Stop loss must be from 0 to 100%.';
  if (!(takeProfit >= 0 && takeProfit <= 10000)) return 'Take profit must be from 0 to 10,000%.';
  if (!(Number.isInteger(maxOpenTrades) && maxOpenTrades >= 1 && maxOpenTrades <= 1000)) {
    return 'Max open trades must be a whole number from 1 to 1000.';
  }
  return null;
}

const isDuplicate = (err) => err.code === 'SQLITE_CONSTRAINT_UNIQUE';

module.exports = { TIMEFRAMES, text, readSymbol, checkProfile, checkPassword, checkSettings, isDuplicate };
