// The app's built-in database. It is a single SQLite file (data/app.db) that is
// created automatically the first time the app starts. No database server needed.
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const file = process.env.DB_FILE || path.join(__dirname, 'data', 'app.db');
fs.mkdirSync(path.dirname(file), { recursive: true });

const db = new Database(file);
db.pragma('journal_mode = WAL');

// mode: paper = simulator, demo = MetaTrader 5 demo account, live = real money.
// account and ticket: the broker's numbers for the account and the trade. Paper trades have none.
// manual: 1 when a person opened it. levels_since: when its stop loss or take profit was changed last.
// closed_by: what ended it, such as "Stop loss".
const TRADES_TABLE = `
  CREATE TABLE IF NOT EXISTS trades (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol        TEXT NOT NULL,
    side          TEXT NOT NULL CHECK (side IN ('long', 'short')),
    mode          TEXT NOT NULL CHECK (mode IN ('paper', 'demo', 'live')),
    account       TEXT NOT NULL DEFAULT '',
    ticket        TEXT,
    status        TEXT NOT NULL CHECK (status IN ('open', 'closed')),
    quantity      REAL NOT NULL,
    entry_price   REAL NOT NULL,
    current_price REAL NOT NULL,
    stop_loss     REAL,
    take_profit   REAL,
    exit_price    REAL,
    fee           REAL NOT NULL DEFAULT 0,
    pnl           REAL,
    opened_at     TEXT NOT NULL,
    closed_at     TEXT,
    manual        INTEGER NOT NULL DEFAULT 0,
    levels_since  TEXT,
    closed_by     TEXT
  )`;

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password      TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin', 'user')),
    token_version INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    type        TEXT NOT NULL,
    description TEXT NOT NULL,
    time        TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bot_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  ${TRADES_TABLE};

  -- Telegram accounts that may use the bot. Each belongs to one admin.
  CREATE TABLE IF NOT EXISTS telegram_links (
    telegram_id   INTEGER PRIMARY KEY,
    user_id       INTEGER NOT NULL,
    token_version INTEGER NOT NULL,
    name          TEXT NOT NULL,
    alerts        INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bot_logs (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    level   TEXT NOT NULL,
    message TEXT NOT NULL,
    time    TEXT NOT NULL
  );
`);

// Databases made by an earlier version do not have every column yet.
const hasColumn = (table, name) => db.pragma(`table_info(${table})`).some((column) => column.name === name);

if (!hasColumn('users', 'password_view')) db.exec('ALTER TABLE users ADD COLUMN password_view TEXT');

// Databases made before MetaTrader 5 support refuse 'demo' trades. SQLite cannot change such a rule,
// so the trades move to a new table. It happens completely or not at all.
if (!hasColumn('trades', 'ticket')) {
  const kept = 'id, symbol, side, mode, status, quantity, entry_price, current_price, exit_price, fee, pnl, opened_at, closed_at';
  db.transaction(() => {
    db.exec('ALTER TABLE trades RENAME TO old_trades');
    db.exec(TRADES_TABLE);
    db.exec(`INSERT INTO trades (${kept}) SELECT ${kept} FROM old_trades`);
    db.exec('DROP TABLE old_trades'); // also drops its index, which is made again below
  }).immediate();
}
for (const [name, type] of [['manual', 'INTEGER NOT NULL DEFAULT 0'], ['levels_since', 'TEXT'], ['closed_by', 'TEXT']]) {
  if (!hasColumn('trades', name)) db.exec(`ALTER TABLE trades ADD COLUMN ${name} ${type}`);
}
db.exec(`
  CREATE INDEX IF NOT EXISTS trades_by_status ON trades (mode, status, closed_at);
  CREATE UNIQUE INDEX IF NOT EXISTS trades_by_ticket ON trades (account, ticket);
`);

const now = () => new Date().toISOString();

/* ---------- Users ---------- */

const users = {
  count: () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
  all: () => db.prepare('SELECT id, username, email, role, created_at, password_view IS NOT NULL AS viewable FROM users ORDER BY id').all(),
  byId: (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id),
  byLogin: (login) => db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(login, login),

  create({ username, email, passwordHash, passwordView, role }) {
    return db
      .prepare('INSERT INTO users (username, email, password, password_view, role, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(username, email, passwordHash, passwordView, role, now()).lastInsertRowid;
  },

  update(id, { username, email, role }) {
    db.prepare('UPDATE users SET username = ?, email = ?, role = ? WHERE id = ?').run(username, email, role, id);
  },

  // Raising token_version logs the user out everywhere.
  setPassword(id, passwordHash, passwordView) {
    db.prepare('UPDATE users SET password = ?, password_view = ?, token_version = token_version + 1 WHERE id = ?')
      .run(passwordHash, passwordView, id);
  },

  remove: (id) => db.prepare('DELETE FROM users WHERE id = ?').run(id),
};

/* ---------- Activity log (logins, user changes, bot start/stop) ---------- */

const logs = {
  add: (type, description) =>
    db.prepare('INSERT INTO logs (type, description, time) VALUES (?, ?, ?)').run(type, description, now()),
  latest: (limit) => db.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT ?').all(limit),
  all: () => db.prepare('SELECT * FROM logs ORDER BY id DESC').all(),
};

/* ---------- Bot settings ---------- */

const DEFAULT_SETTINGS = {
  mode: 'paper',
  symbol: 'BTC/USDT',
  timeframe: '1h',
  currency: 'USDT',
  orderSize: 100,
  lots: 0.01,
  stopLoss: 2,
  takeProfit: 4,
  maxOpenTrades: 3,
};

function readKey(key) {
  const row = db.prepare('SELECT value FROM bot_settings WHERE key = ?').get(key);
  return row ? JSON.parse(row.value) : undefined;
}

function writeKey(key, value) {
  db.prepare(
    'INSERT INTO bot_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'
  ).run(key, JSON.stringify(value));
}

const settings = {
  get: () => ({ ...DEFAULT_SETTINGS, ...readKey('settings') }),
  save: (values) => writeKey('settings', values),
  getCaptcha: () => readKey('captcha') ?? true,
  setCaptcha: (on) => writeKey('captcha', on),
  // Automatic trading. When it is off, the bot only does what a person tells it.
  getAuto: () => readKey('auto') ?? true,
  setAuto: (on) => writeKey('auto', on),
  // Whether trading was on when the app ended, so that people can be told when it is back.
  getWasRunning: () => readKey('was_running') ?? false,
  setWasRunning: (on) => writeKey('was_running', on),
  getBalance: (mode) => readKey(`balance_${mode}`) ?? null,
  setBalance: (mode, amount) => writeKey(`balance_${mode}`, amount),
  // When the prices of the open trades were read last.
  getPricesAt: (mode) => readKey(`prices_at_${mode}`) ?? null,
  setPricesAt: (mode, time) => writeKey(`prices_at_${mode}`, time),
  // The broker account in use: { id, currency }. Empty for paper trading.
  getAccount: (mode) => readKey(`account_${mode}`) ?? { id: '', currency: null },
  setAccount: (mode, account) => writeKey(`account_${mode}`, account),
  // What the bot itself wants to remember.
  getMemory: (mode, key) => readKey(`memory_${mode}_${key}`) ?? null,
  setMemory: (mode, key, value) => writeKey(`memory_${mode}_${key}`, value),
};

/* ---------- Trades ---------- */

// A "book" is { mode, account }: the trades of one account.

function profit(trade, price, fee) {
  const move = trade.side === 'long' ? price - trade.entry_price : trade.entry_price - price;
  return move * trade.quantity - fee;
}

// For an open trade, "pnl" is the profit if it were closed at the current price:
// the broker's own figure when there is one, otherwise calculated.
const withProfit = (t) => (t.status === 'open' && t.pnl === null ? { ...t, pnl: profit(t, t.current_price, t.fee) } : t);

const trades = {
  byId(id) {
    const trade = db.prepare('SELECT * FROM trades WHERE id = ?').get(id);
    return trade && withProfit(trade);
  },

  open({ mode, account }, { symbol, side, quantity, price, stopLoss = null, takeProfit = null, ticket = null, manual = false, time = now() }) {
    return Number(
      db
        .prepare(
          `INSERT INTO trades (symbol, side, mode, account, ticket, status, quantity, entry_price, current_price, stop_loss, take_profit, manual, opened_at)
           VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(symbol, side, mode, account, ticket, quantity, price, price, stopLoss, takeProfit, manual ? 1 : 0, time).lastInsertRowid
    );
  },

  setPrice: (id, price, pnl = null) =>
    db.prepare("UPDATE trades SET current_price = ?, pnl = ? WHERE id = ? AND status = 'open'").run(price, pnl, id),

  setLevels: (id, { stopLoss, takeProfit, since }) =>
    db.prepare("UPDATE trades SET stop_loss = ?, take_profit = ?, levels_since = ? WHERE id = ? AND status = 'open'")
      .run(stopLoss, takeProfit, since, id),

  setQuantity: (id, quantity) => db.prepare("UPDATE trades SET quantity = ? WHERE id = ? AND status = 'open'").run(quantity, id),

  close(trade, { price, fee, pnl = profit(trade, price, fee), time = now(), why = null }) {
    db.prepare(
      `UPDATE trades SET status = 'closed', current_price = ?, exit_price = ?, fee = ?, pnl = ?, closed_at = ?, closed_by = ?
       WHERE id = ?`
    ).run(price, price, fee, pnl, time, why, trade.id);
    return pnl;
  },

  openList: ({ mode, account }) =>
    db
      .prepare("SELECT * FROM trades WHERE mode = ? AND account = ? AND status = 'open' ORDER BY id DESC")
      .all(mode, account)
      .map(withProfit),

  recentClosed: ({ mode, account }, limit) =>
    db
      .prepare("SELECT * FROM trades WHERE mode = ? AND account = ? AND status = 'closed' ORDER BY closed_at DESC, id DESC LIMIT ?")
      .all(mode, account, limit),

  // Trades of one symbol that were open at some moment since the given time, for the chart.
  since: ({ mode, account }, symbol, time) =>
    db
      .prepare("SELECT * FROM trades WHERE mode = ? AND account = ? AND symbol = ? AND (status = 'open' OR closed_at >= ?) ORDER BY id")
      .all(mode, account, symbol, time)
      .map(withProfit),

  stats({ mode, account }) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return db
      .prepare(
        `SELECT COUNT(*) AS closed,
                COALESCE(SUM(pnl > 0), 0) AS wins,
                COALESCE(SUM(pnl), 0) AS total,
                COALESCE(SUM(CASE WHEN closed_at >= ? THEN pnl END), 0) AS today
         FROM trades WHERE mode = ? AND account = ? AND status = 'closed'`
      )
      .get(today.toISOString(), mode, account);
  },

  // Running total of profit after each closed trade, thinned to about 400 points for the chart.
  profitCurve({ mode, account }) {
    const rows = db
      .prepare(
        `SELECT closed_at AS time, SUM(pnl) OVER (ORDER BY closed_at, id) AS total
         FROM trades WHERE mode = ? AND account = ? AND status = 'closed' ORDER BY closed_at, id`
      )
      .all(mode, account);
    const step = Math.ceil(rows.length / 400) || 1;
    return rows.filter((_, i) => i % step === 0 || i === rows.length - 1);
  },

  search({ mode, status }, limit = -1, offset = 0) {
    const where = [];
    const values = [];
    if (mode) { where.push('mode = ?'); values.push(mode); }
    if (status) { where.push('status = ?'); values.push(status); }
    const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return {
      total: db.prepare(`SELECT COUNT(*) AS n FROM trades ${filter}`).get(...values).n,
      rows: db
        .prepare(`SELECT * FROM trades ${filter} ORDER BY id DESC LIMIT ? OFFSET ?`)
        .all(...values, limit, offset)
        .map(withProfit),
    };
  },
};

/* ---------- Telegram ---------- */

const LINKS = 'SELECT l.*, u.username FROM telegram_links l LEFT JOIN users u ON u.id = l.user_id';
// A link ends when its user is deleted, is no longer an admin, or gets a new password.
const VALID = "u.role = 'admin' AND u.token_version = l.token_version";

const telegram = {
  links: () => db.prepare(`${LINKS} WHERE ${VALID} ORDER BY l.created_at`).all(),
  ended: () => db.prepare(`${LINKS} WHERE u.id IS NULL OR NOT (${VALID})`).all(),
  // A Telegram account belongs to one admin: connecting it again replaces the old link.
  link: (id, user, name) =>
    db.prepare('INSERT OR REPLACE INTO telegram_links (telegram_id, user_id, token_version, name, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, user.id, user.token_version, name, now()),
  unlink: (id) => db.prepare('DELETE FROM telegram_links WHERE telegram_id = ?').run(id).changes > 0,
  setAlerts: (id, on) => db.prepare('UPDATE telegram_links SET alerts = ? WHERE telegram_id = ?').run(on ? 1 : 0, id),
};

/* ---------- Bot log ---------- */

const BOT_LOG_LIMIT = 5000;

const botLogs = {
  add(level, message) {
    const { lastInsertRowid } = db
      .prepare('INSERT INTO bot_logs (level, message, time) VALUES (?, ?, ?)')
      .run(level, message, now());
    db.prepare('DELETE FROM bot_logs WHERE id <= ?').run(Number(lastInsertRowid) - BOT_LOG_LIMIT);
  },
  latest: (limit) => db.prepare('SELECT * FROM bot_logs ORDER BY id DESC LIMIT ?').all(limit),
};

module.exports = { file, users, logs, settings, trades, telegram, botLogs, close: () => db.close() };
