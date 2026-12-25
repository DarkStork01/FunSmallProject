// What is going on right now, for the dashboard and for Telegram.
const db = require('./db');
const engine = require('./bot/engine');
const { modes } = require('./format');

module.exports = () => {
  const settings = db.settings.get();
  const account = db.settings.getAccount(settings.mode);
  const book = { mode: settings.mode, account: account.id };
  return {
    book,
    settings,
    modeName: modes[settings.mode],
    currency: account.currency || settings.currency,
    bot: engine.getStatus(),
    auto: db.settings.getAuto(),
    balance: db.settings.getBalance(settings.mode),
    pricesAt: db.settings.getPricesAt(settings.mode),
    stats: db.trades.stats(book),
    open: db.trades.openList(book),
  };
};
