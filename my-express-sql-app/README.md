# TITAN

## Start

```
npm install
npm start
```

Open https://localhost:3000. The browser warns about the certificate because it is self-signed;
choose Advanced, then continue. On the first start you create the admin account.

## Where things are

| What | Where |
| --- | --- |
| The bot | `bot/bot.js` (how to change or replace it is explained inside) |
| Its trading rule | `bot/strategy.js` |
| Database | `data/app.db`, created automatically. Copy the `data` folder while the app is stopped to back it up |
| Secrets | `.env`. `JWT_SECRET` is required |

## The bot

Set it up and start it on the Bot page. It follows the trend: it opens a long trade when the average of the last
9 candles (EMA 9) crosses above that of the last 21 (EMA 21), and a short trade when it crosses below. A trade closes at
its stop loss, at its take profit, or when the trend turns.

This rule is for practice, not for profit: replayed on the 1h prices of 2026 with the default settings, it lost money
after fees on BTC/USDT, ETH/USDT and EUR/USDT. Do not use it with real money.

There are two kinds of practice money. Live trading is refused for now.

- **Paper**: simulated trades at live Binance prices. There is nothing to install.
- **MetaTrader 5 demo**: real orders on a demo account.

Stopping the bot, or the app, leaves its trades open. The bot does not start by itself when the app starts again. Once you
start it, it also finds a stop loss or take profit that was reached in the meantime.

## Connect a MetaTrader 5 demo account

This needs Windows, with MetaTrader 5 on the same computer as this app.

1. Install [MetaTrader 5](https://download.mql5.com/cdn/web/metaquotes.software.corp/mt5/mt5setup.exe) and open a demo
   account in it: File, then Open an Account.
2. Click **Algo Trading** in its toolbar, so that it turns green.
3. In this folder, run `npm run mt5:setup` once. MetaTrader can only be controlled from Python, so this downloads
   Python and MetaTrader's own package for it (25 MB) into `bot/mt5/python`. Nothing else on the computer changes.
4. On the Bot page, choose "MetaTrader 5 demo" and a symbol from the Market Watch window, such as EURUSD. Save, then start
   the bot. If something is missing, the page says what to do.

Most markets are closed at weekends and on holidays. The bot then waits for new prices. To try it on such a day, choose
BTCUSD, if your broker has it.

The bot trades on the account MetaTrader is logged in to, so this app never needs that password. It refuses every account
that is not a demo account, and leaves trades you open yourself alone. Stop loss and take profit are kept by the broker, so
they also work while the app is off.

## Accounts

There is no sign-up page. Admins add people on the Users page.
**User** can view the dashboard and trades. **Admin** can also run the bot and manage users.

Admins can view passwords on the Users page, and each view is written to the activity log. For this,
an encrypted copy of each password is kept in the database, readable with `PASSWORD_VIEW_KEY` from `.env`.
Keep that key private and never store it together with a copy of the database.

## Options in `.env`

- `PORT`: default 3000
- `JWT_EXPIRES_IN`: how long a login lasts, default `1h`
- `PASSWORD_VIEW_KEY`: 64 hex characters. Remove it to stop keeping viewable passwords
- `MT5_PATH`: only when several MetaTrader 5 are installed: the full path of the `terminal64.exe` to use
- `CAPTCHA_ENABLED=false`: always keeps the login CAPTCHA off. Normally you turn it on and off on the Security page
