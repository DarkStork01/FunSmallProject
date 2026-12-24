const jwt = require('jsonwebtoken');
const db = require('../db');

const COOKIE = 'token';
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'lax' };

function logIn(res, user) {
  const token = jwt.sign({ id: user.id, version: user.token_version }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1h',
  });
  res.cookie(COOKIE, token, { ...cookieOptions, expires: new Date(jwt.decode(token).exp * 1000) });
}

function logOut(res) {
  res.clearCookie(COOKIE, cookieOptions);
}

// The user is read from the database on every request, so deleting a user or
// changing their role or password takes effect immediately.
function currentUser(req) {
  try {
    const { id, version } = jwt.verify(req.cookies[COOKIE], process.env.JWT_SECRET);
    const user = db.users.byId(id);
    return user && user.token_version === version ? user : null;
  } catch {
    return null;
  }
}

function requireLogin(req, res, next) {
  const user = currentUser(req);
  if (!user) {
    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Please log in.' });
    return res.redirect('/login');
  }
  req.user = user;
  res.locals.user = user;
  res.set('Cache-Control', 'no-store');
  next();
}

function requireAdmin(req, res, next) {
  if (req.user.role === 'admin') return next();
  res.status(403).render('message', { title: 'Admins only', text: 'Your account cannot open this page.' });
}

module.exports = { logIn, logOut, currentUser, requireLogin, requireAdmin };
