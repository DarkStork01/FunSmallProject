// The language of the website: English or Russian. Each visitor chooses with the switch on every page; the choice is
// kept in a cookie. Before that, the page follows the language of the browser.
//
// For the views: say(text, values)      a text of the page, from locales/ru.js
//                sayHtml(text, values)  the same for a text with HTML in it; the values are made safe
//                translate(message)     a finished message, such as an error or a line of the bot log
// The app writes and stores its messages in English. They are only translated when a page shows them, so the logs can be
// read in both languages, also what was written before.
const express = require('express');
const { escapeXML } = require('ejs');
const { sayIn } = require('./public/js/i18n');
const { texts, messages } = require('./locales/ru');

const COOKIE = 'lang';
const LANGUAGES = ['en', 'ru'];
const YEAR = 365 * 24 * 3600_000;

// Values of a message that are messages or words themselves, and so have to be translated too.
const INNER = new Set(['error', 'why', 'side', 'trend', 'mode', 'role', 'action']);

const sayRussian = sayIn('ru', { ...texts, ...messages });

// 'Closed {side} {symbol}' becomes a pattern that recognizes such messages and reads the values out of them.
const patterns = Object.keys(messages).filter((text) => text.includes('{')).map((text) => {
  const source = text.split(/\{(\w+)\}/).map((part, i) => (
    i % 2 === 0 ? part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : `(?<${part}>${part === 'user' ? '\\S+' : '.+?'})`
  )).join('');
  return { text, pattern: new RegExp(`^${source}$`, 's') };
});

function toRussian(message) {
  if (Object.hasOwn(messages, message) || Object.hasOwn(texts, message)) return sayRussian(message);
  for (const { text, pattern } of patterns) {
    const values = pattern.exec(message)?.groups;
    if (!values) continue;
    return sayRussian(text, Object.fromEntries(
      Object.entries(values).map(([name, value]) => [name, INNER.has(name) ? toRussian(value) : value])
    ));
  }
  return message; // not known, for example from a bot of your own
}

const LOCALS = {
  en: { say: sayIn('en', {}), translate: (message) => message },
  ru: { say: sayRussian, translate: (message) => (typeof message === 'string' ? toRussian(message) : message) },
};
for (const locals of Object.values(LOCALS)) {
  locals.sayHtml = (text, values = {}) =>
    locals.say(text, Object.fromEntries(Object.entries(values).map(([name, value]) => [name, escapeXML(value)])));
}

function useLanguage(req, res, next) {
  const chosen = req.cookies[COOKIE];
  const lang = LANGUAGES.includes(chosen) ? chosen : req.acceptsLanguages(LANGUAGES) || 'en';
  // Where the switch leads back to. A page that answers a form is not shown again by its own address, but the page
  // with that form is.
  const back = req.method === 'GET' ? req.originalUrl : req.originalUrl.replace(/\/(password|settings|start|stop|delete)$/, '');
  Object.assign(res.locals, LOCALS[lang], { lang, back });
  next();
}

const router = express.Router();

router.post('/language', (req, res) => {
  if (LANGUAGES.includes(req.body.lang)) {
    res.cookie(COOKIE, req.body.lang, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: YEAR });
  }
  // Only to a page of this site: "//name" and "/\name" would lead to another one.
  const { back } = req.body;
  res.redirect(303, typeof back === 'string' && /^\/(?![/\\])[^\\\s]*$/.test(back) ? back : '/');
});

module.exports = { useLanguage, router };
