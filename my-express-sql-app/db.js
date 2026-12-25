// The app's built-in database. It is a single SQLite file (data/app.db) that is
// created automatically the first time the app starts. No database server needed.
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const file = process.env.DB_FILE || path.join(__dirname, 'data', 'app.db');
fs.mkdirSync(path.dirname(file), { recursive: true });

const db = new Database(file);
db.pragma('journal_mode = WAL');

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

  CREATE TABLE IF NOT EXISTS trades (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol        TEXT NOT NULL,
    side          TEXT NOT NULL CHECK (side IN ('long', 'short')),
    mode          TEXT NOT NULL CHECK (mode IN ('paper', 'live')),
    status        TEXT NOT NULL CHECK (status IN ('open', 'closed')),
    quantity      REAL NOT NULL,
    entry_price   REAL NOT NULL,
    current_price REAL NOT NULL,
    exit_price    REAL,
    fee           REAL NOT NULL DEFAULT 0,
    pnl           REAL,
    opened_at     TEXT NOT NULL,
    closed_at     TEXT
  );
  CREATE INDEX IF NOT EXISTS trades_by_status ON trades (mode, status, closed_at);

  CREATE TABLE IF NOT EXISTS bot_logs (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    level   TEXT NOT NULL,
    message TEXT NOT NULL,
    time    TEXT NOT NULL
  );
`);

// Databases made before passwords could be viewed do not have this column yet.
if (!db.pragma('table_info(users)').some((column) => column.name === 'password_view')) {
  db.exec('ALTER TABLE users ADD COLUMN password_view TEXT');
}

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
  getBalance: (mode) => readKey(`balance_${mode}`) ?? null,
  setBalance: (mode, amount) => writeKey(`balance_${mode}`, amount),
};

/* ---------- Trades ---------- */

function profit(trade, price, fee) {
  const move = trade.side === 'long' ? price - trade.entry_price : trade.entry_price - price;
  return move * trade.quantity - fee;
}

const trades = {
  byId: (id) => db.prepare('SELECT * FROM trades WHERE id = ?').get(id),

  open({ symbol, side, mode, quantity, price }) {
    return Number(
      db
        .prepare(
          `INSERT INTO trades (symbol, side, mode, status, quantity, entry_price, current_price, opened_at)
           VALUES (?, ?, ?, 'open', ?, ?, ?, ?)`
        )
        .run(symbol, side, mode, quantity, price, price, now()).lastInsertRowid
    );
  },

  setPrice: (id, price) =>
    db.prepare("UPDATE trades SET current_price = ? WHERE id = ? AND status = 'open'").run(price, id),

  close(trade, { price, fee }) {
    const pnl = profit(trade, price, fee);
    db.prepare(
      `UPDATE trades SET status = 'closed', current_price = ?, exit_price = ?, fee = ?, pnl = ?, closed_at = ?
       WHERE id = ?`
    ).run(price, price, fee, pnl, now(), trade.id);
    return pnl;
  },

  // Open trades, with "pnl" being the profit if they were closed at the current price.
  openList: (mode) =>
    db
      .prepare("SELECT * FROM trades WHERE mode = ? AND status = 'open' ORDER BY id DESC")
      .all(mode)
      .map((t) => ({ ...t, pnl: profit(t, t.current_price, t.fee) })),

  recentClosed: (mode, limit) =>
    db
      .prepare("SELECT * FROM trades WHERE mode = ? AND status = 'closed' ORDER BY closed_at DESC, id DESC LIMIT ?")
      .all(mode, limit),

  stats(mode) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return db
      .prepare(
        `SELECT COUNT(*) AS closed,
                COALESCE(SUM(pnl > 0), 0) AS wins,
                COALESCE(SUM(pnl), 0) AS total,
                COALESCE(SUM(CASE WHEN closed_at >= ? THEN pnl END), 0) AS today
         FROM trades WHERE mode = ? AND status = 'closed'`
      )
      .get(today.toISOString(), mode);
  },

  // Running total of profit after each closed trade, thinned to about 400 points for the chart.
  profitCurve(mode) {
    const rows = db
      .prepare(
        `SELECT closed_at AS time, SUM(pnl) OVER (ORDER BY closed_at, id) AS total
         FROM trades WHERE mode = ? AND status = 'closed' ORDER BY closed_at, id`
      )
      .all(mode);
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
        .map((t) => (t.status === 'open' ? { ...t, pnl: profit(t, t.current_price, t.fee) } : t)),
    };
  },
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

module.exports = { file, users, logs, settings, trades, botLogs, close: () => db.close() };
