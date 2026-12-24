/*
 * PASTE YOUR TRADING BOT HERE.
 *
 * The platform calls start(ctx) when an admin presses "Start bot" and stop(ctx)
 * when they press "Stop bot". Everything you report through ctx shows up on the
 * dashboard. After changing this file, stop and start the bot to load it.
 *
 *   ctx.settings                     Values from the Bot page: mode ('paper' or 'live'), symbol,
 *                                    timeframe, currency, orderSize, stopLoss, takeProfit, maxOpenTrades
 *   ctx.running                      true until the bot is stopped
 *   ctx.every(ms, fn)                Run fn now, then again ms after each run. Errors are logged
 *                                    and the next run still happens. Use this, not setInterval:
 *                                    an error inside a plain setInterval would crash the website.
 *   await ctx.sleep(ms)              Wait; returns early if the bot is stopped
 *   ctx.log(message, level)          Write to the bot log. level: 'info' (default), 'warn', 'error'
 *   ctx.setBalance(amount)           Show your account balance on the dashboard
 *   ctx.openTrade({ symbol, side, quantity, price })   side: 'long' or 'short'. Returns the trade id
 *   ctx.updatePrice(id, price)       Update an open trade's current price
 *   ctx.closeTrade(id, { price, fee })   fee is the total for the trade (optional). Returns the profit
 *   ctx.openTrades()                 Trades still open, including from before a restart
 *
 * IMPORTANT: these functions only RECORD trades. Placing real orders on an exchange is your
 * bot's job, and your bot must check ctx.settings.mode before it does that.
 * Keep exchange API keys in the .env file (process.env.MY_KEY), never in this file.
 *
 * Example:
 *
 *   module.exports = {
 *     async start(ctx) {
 *       ctx.every(60_000, async () => {
 *         const price = await getPrice(ctx.settings.symbol);
 *         if (shouldBuy(price)) {
 *           ctx.openTrade({ symbol: ctx.settings.symbol, side: 'long', quantity: 0.01, price });
 *         }
 *       });
 *     },
 *     async stop(ctx) {
 *       // close connections, cancel orders, ...
 *     },
 *   };
 */

module.exports = {
  async start() {
    throw new Error('There is no bot yet. Paste your bot code into bot/bot.js, then press Start again.');
  },
};
