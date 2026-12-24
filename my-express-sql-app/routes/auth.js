const express = require('express');
const bcrypt = require('bcrypt');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { logIn, logOut, currentUser } = require('../middleware/authMiddleware');
const { text, checkProfile, checkPassword } = require('./validate');

const router = express.Router();

/* ---------- First start: create the admin account ----------
   Works only while there are no users, and only from this computer. */

const isThisComputer = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

function setupOnly(req, res, next) {
  if (db.users.count() > 0) return res.redirect('/login');
  if (!isThisComputer(req)) {
    return res.status(403).render('message', {
      title: 'Setup is not finished',
      text: 'Open this site on the computer it runs on to create the admin account.',
    });
  }
  next();
}

router.get('/setup', setupOnly, (req, res) => res.render('setup', { error: null, values: {} }));

router.post('/setup', setupOnly, async (req, res, next) => {
  try {
    const values = { username: text(req.body.username), email: text(req.body.email) };
    const error =
      checkProfile(values) ||
      checkPassword(req.body.password) ||
      (req.body.password !== req.body.confirm ? 'The passwords do not match.' : null);
    if (error) return res.status(400).render('setup', { error, values });

    const passwordHash = await bcrypt.hash(req.body.password, 12);
    if (db.users.count() > 0) return res.redirect('/login'); // someone else finished setup meanwhile
    const id = db.users.create({ ...values, passwordHash, role: 'admin' });
    db.logs.add('Setup', `Admin account created: ${values.username}`);
    logIn(res, db.users.byId(id));
    res.redirect('/dashboard');
  } catch (err) {
    next(err);
  }
});

/* ---------- Log in / log out ---------- */

// Used when CAPTCHA keys are set in .env. CAPTCHA_ENABLED=false turns it off.
const captchaKey =
  process.env.CAPTCHA_ENABLED !== 'false' && process.env.RECAPTCHA_SECRET_KEY && process.env.RECAPTCHA_SITE_KEY;

async function captchaPassed(answer) {
  if (typeof answer !== 'string' || !answer) return false;
  const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: process.env.RECAPTCHA_SECRET_KEY, response: answer }),
    signal: AbortSignal.timeout(10_000),
  });
  return (await response.json()).success === true;
}

const showLogin = (res, error = null, login = '') => res.render('login', { error, login, captchaKey });

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  handler: (req, res) => showLogin(res.status(429), 'Too many failed attempts. Try again in 15 minutes.'),
});

// Compared against when the user does not exist, so both cases take equally long.
const dummyHash = bcrypt.hashSync('no such user', 12);

router.get('/login', (req, res) => {
  if (db.users.count() === 0) return res.redirect('/setup');
  if (currentUser(req)) return res.redirect('/dashboard');
  showLogin(res);
});

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const login = text(req.body.login);
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (captchaKey) {
      let passed;
      try {
        passed = await captchaPassed(req.body['g-recaptcha-response']);
      } catch (err) {
        console.error('CAPTCHA check failed:', err);
        return showLogin(res.status(503), 'Could not reach the CAPTCHA service. Try again.', login);
      }
      if (!passed) return showLogin(res.status(400), 'Please complete the CAPTCHA.', login);
    }

    const user = db.users.byLogin(login);
    const correct = await bcrypt.compare(password, user ? user.password : dummyHash);
    if (!user || !correct) {
      db.logs.add('Failed login', `Someone tried to log in as: ${login.slice(0, 100)}`);
      return showLogin(res.status(401), 'Wrong username or password.', login);
    }

    logIn(res, user);
    db.logs.add('Login', `${user.username} logged in`);
    res.redirect('/dashboard');
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res) => {
  logOut(res);
  res.redirect('/login');
});

module.exports = router;
