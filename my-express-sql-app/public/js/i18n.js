// The language of the site. Used by the pages in the browser and, through language.js, by the server.
// The English text itself is the key: say('Page {page} of {pages}', { page: 1, pages: 3 }).
// {n|trade|trades} picks the form that goes with the number n. Russian has three: {n|сделка|сделки|сделок}.
(() => {
  const FORMS = { en: ['one', 'other'], ru: ['one', 'few', 'many', 'other'] };

  function fill(text, values, lang) {
    return text.replace(/\{(\w+)(?:\|([^}]*))?\}/g, (_, name, forms) => {
      if (forms === undefined) return String(values[name] ?? '');
      const list = forms.split('|');
      const kind = FORMS[lang].indexOf(new Intl.PluralRules(lang).select(Number(values[name])));
      return list[Math.min(kind, list.length - 1)];
    });
  }

  // texts: { English: translation }. A text that is missing there is shown in English.
  const sayIn = (lang, texts) => (text, values = {}) => (Object.hasOwn(texts, text) ? fill(texts[text], values, lang) : fill(text, values, 'en'));

  if (typeof module === 'object') module.exports = { sayIn };
  else {
    const { lang } = document.documentElement;
    window.say = sayIn(lang, window.TEXTS || {}); // js/ru.js, which only Russian pages load, sets TEXTS
    window.dateLocale = lang === 'ru' ? 'ru-RU' : 'en-GB';
  }
})();
