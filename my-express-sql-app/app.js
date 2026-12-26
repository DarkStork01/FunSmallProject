const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const fs = require('fs');
const https = require('https');
const express = require('express');
const cookieParser = require('cookie-parser');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is missing. Add a line like JWT_SECRET=<long random text> to the .env file.');
  process.exit(1);
}

const db = require('./db');
const engine = require('./bot/engine');
const telegram = require('./telegram');
const format = require('./format');
const vault = require('./vault');
const language = require('./language');
const { requireLogin, requireAdmin } = require('./middleware/authMiddleware');

const PORT = process.env.PORT || 3000;
const app = express();

app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.locals.format = format;
app.locals.passwordsViewable = vault.enabled;

app.use((req, res, next) => {
  res.set({
    // Only this site's own files may load, plus Google's CAPTCHA on the login page.
    // TradingView's chart is allowed only inside its own frame, where it cannot touch this site.
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self' https://www.google.com https://www.gstatic.com; " +
      "connect-src 'self' https://www.google.com; frame-src https://www.google.com https://www.tradingview-widget.com; " +
      "style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
      "form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  });
  next();
});

// Before everything that can fail, because the error page needs the language too.
app.use(cookieParser());
app.use(language.useLanguage);

app.use(express.static(path.join(__dirname, 'public')));
app.get('/js/lightweight-charts.js', (req, res) =>
  res.sendFile(path.join(__dirname, 'node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js')));
app.use(express.urlencoded({ extended: false }));

app.use(language.router);
app.use(require('./routes/auth'));
app.use(requireLogin, require('./routes/dashboard'));
app.use('/bot', requireAdmin, require('./routes/bot'));
app.use('/admin', requireAdmin, require('./routes/admin'));

app.use((req, res) => {
  res.status(404).render('message', { title: 'Page not found', text: 'This page does not exist.' });
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).render('message', { title: 'Something went wrong', text: 'The error was written to the server console.' });
});

const server = https.createServer(
  {
    key: fs.readFileSync(path.join(__dirname, 'config', 'server.key')),
    cert: fs.readFileSync(path.join(__dirname, 'config', 'server.cert')),
  },
  app
);

server.listen(PORT, () => {
  console.log(`TITAN: https://localhost:${PORT}`);
  console.log(`Database file: ${db.file}`);
  if (db.users.count() === 0) console.log('No users yet. Open the address above to create the admin account.');
  telegram.start();
});

// A forgotten "await" in the bot must stop the bot, not the website.
process.on('unhandledRejection', (err) => {
  console.error('Unhandled error:', err);
  if (engine.isActive()) engine.fail(err);
});

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await Promise.all([telegram.stop(), engine.stop({ shutdown: true })]);
  db.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGHUP', shutdown); // the console window was closed
