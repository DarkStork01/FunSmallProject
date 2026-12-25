// User management and the activity log. Admins only.
// This is the only place where new users can be created.
const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');
const vault = require('../vault');
const captcha = require('../captcha');
const { sendCsv } = require('../format');
const { logIn } = require('../middleware/authMiddleware');
const { text, checkProfile, checkPassword, isDuplicate } = require('./validate');

const router = express.Router();
const DUPLICATE = 'That username or email is already used.';

const readForm = (body) => ({
  username: text(body.username),
  email: text(body.email),
  role: body.role === 'admin' ? 'admin' : 'user',
});

router.get('/', (req, res) => res.redirect('/admin/users'));

/* ---------- Users ---------- */

router.get('/users', (req, res) => res.render('users', { users: db.users.all() }));

router.get('/users/download', (req, res) =>
  sendCsv(res, 'users.csv', ['id', 'username', 'email', 'role', 'created_at'], db.users.all()));

router.get('/users/new', (req, res) => res.render('user-form', { target: null, values: { role: 'user' }, error: null }));

router.post('/users/new', async (req, res, next) => {
  const values = readForm(req.body);
  const fail = (error) => res.status(400).render('user-form', { target: null, values, error });
  try {
    const error = checkProfile(values) || checkPassword(req.body.password);
    if (error) return fail(error);
    db.users.create({
      ...values,
      passwordHash: await bcrypt.hash(req.body.password, 12),
      passwordView: vault.seal(req.body.password),
    });
    db.logs.add('Users', `${req.user.username} created ${values.username} (${values.role})`);
    res.redirect('/admin/users');
  } catch (err) {
    if (isDuplicate(err)) return fail(DUPLICATE);
    next(err);
  }
});

router.param('id', (req, res, next, id) => {
  req.target = /^\d+$/.test(id) ? db.users.byId(Number(id)) : null;
  if (!req.target) return res.status(404).render('message', { title: 'User not found', text: 'This user does not exist.' });
  next();
});

router.get('/users/:id', (req, res) => res.render('user-form', { target: req.target, values: req.target, error: null }));

router.post('/users/:id', async (req, res, next) => {
  const { target } = req;
  const isSelf = target.id === req.user.id;
  const values = readForm(req.body);
  if (isSelf) values.role = 'admin'; // you cannot demote yourself, so one admin always remains
  const fail = (error) => res.status(400).render('user-form', { target, values, error });
  try {
    const { password } = req.body; // empty means: keep the current password
    const error = checkProfile(values) || (password ? checkPassword(password) : null);
    if (error) return fail(error);

    const passwordHash = password ? await bcrypt.hash(password, 12) : null;
    db.users.update(target.id, values);
    if (passwordHash) {
      db.users.setPassword(target.id, passwordHash, vault.seal(password));
      if (isSelf) logIn(res, db.users.byId(target.id));
    }
    db.logs.add('Users', `${req.user.username} edited ${values.username} (${values.role})${password ? ' and set a new password' : ''}`);
    res.redirect('/admin/users');
  } catch (err) {
    if (isDuplicate(err)) return fail(DUPLICATE);
    next(err);
  }
});

// Every view is written to the activity log.
router.post('/users/:id/password', (req, res) => {
  const password = vault.open(req.target.password_view);
  if (password !== null) db.logs.add('Password', `${req.user.username} viewed the password of ${req.target.username}`);
  res.json({ password });
});

router.post('/users/:id/delete', (req, res) => {
  if (req.target.id === req.user.id) {
    return res.status(400).render('message', { title: 'Not possible', text: 'You cannot delete your own account.' });
  }
  db.users.remove(req.target.id);
  db.logs.add('Users', `${req.user.username} deleted ${req.target.username}`);
  res.redirect('/admin/users');
});

/* ---------- Security ---------- */

router.get('/security', (req, res) => res.render('security', { captchaOn: captcha.isOn(), blocked: captcha.blocked }));

router.post('/security/captcha', (req, res) => {
  const on = req.body.on === '1';
  if (!captcha.blocked && ['0', '1'].includes(req.body.on) && on !== captcha.isOn()) {
    db.settings.setCaptcha(on);
    db.logs.add('Security', `${req.user.username} turned the login CAPTCHA ${on ? 'on' : 'off'}`);
  }
  res.redirect('/admin/security');
});

/* ---------- Activity log ---------- */

router.get('/logs', (req, res) => res.render('logs', { logs: db.logs.latest(200) }));

router.get('/logs/download', (req, res) =>
  sendCsv(res, 'activity.csv', ['id', 'type', 'description', 'time'], db.logs.all()));

module.exports = router;
