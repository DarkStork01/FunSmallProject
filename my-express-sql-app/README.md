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
| Your bot | `bot/bot.js` (instructions are inside) |
| Database | `data/app.db`, created automatically. Copy the `data` folder while the app is stopped to back it up |
| Secrets | `.env`. `JWT_SECRET` is required |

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
- `CAPTCHA_ENABLED=false`: always keeps the login CAPTCHA off. Normally you turn it on and off on the Security page
