# Trading bot platform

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
| Your bot | `bot/bot.js` (instructions are inside) |
| Database | `data/app.db`, created automatically. Copy the `data` folder while the app is stopped to back it up |
| Secrets | `.env`. `JWT_SECRET` is required |

## Accounts

There is no sign-up page. Admins add people on the Users page.
**User** can view the dashboard and trades. **Admin** can also run the bot and manage users.

## Options in `.env`

- `PORT`: default 3000
- `JWT_EXPIRES_IN`: how long a login lasts, default `1h`
- `CAPTCHA_ENABLED=false`: turns off the CAPTCHA on the login page
