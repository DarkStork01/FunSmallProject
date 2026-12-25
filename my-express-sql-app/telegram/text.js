// Writes the texts for Telegram, which formats them with a few HTML tags, and reads the numbers that people type.

class Html {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}

const isNothing = (value) => value === null || value === undefined || value === false;
const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const put = (value) => (value instanceof Html ? value.text : isNothing(value) ? '' : escape(value));

// html`<b>${name}</b>` escapes every value in it, unless that was made by html itself.
const html = (parts, ...values) => new Html(parts.map((part, i) => part + (i < values.length ? put(values[i]) : '')).join(''));

// One line for each item. null and false are left out, '' makes an empty line.
const lines = (...items) => new Html(items.filter((item) => !isNothing(item)).map(put).join('\n'));

const plain = (text) => String(text).replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// Telegram shows a time in the time zone of the phone. The text inside is for apps that are too old to do that.
// style: T = 14:20:05, t = 14:20, dt = with the date
function time(when, style = 'T') {
  const date = new Date(when);
  const clock = date.toLocaleTimeString('en-GB', style === 'T' ? undefined : { hour: '2-digit', minute: '2-digit' });
  const day = style === 'dt' ? `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ` : '';
  return html`<tg-time unix="${Math.floor(date / 1000)}" format="${style}">${day}${clock}</tg-time>`;
}

// Reads a number, or returns null. In some countries 64,000 is 64 thousand, in others it is 64. When "near" is given,
// the reading closest to that counts. Otherwise a comma stands for thousands only where it looks like that.
function readNumber(text, near) {
  const typed = String(text).replace(/[\s'$€]/g, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(typed)) return null;
  const comma = Number(typed.replace(/\./g, '').replace(',', '.')); // the comma marks the decimals
  const dot = Number(typed.replace(/,/g, '')); // the dot does
  const readings = [dot, comma].filter(Number.isFinite);
  if (readings.length < 2) return readings[0] ?? null;
  if (near) {
    const distance = (n) => (n > 0 ? Math.abs(Math.log(n / near)) : Infinity);
    return distance(comma) < distance(dot) ? comma : dot;
  }
  const thousands = /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(typed);
  return typed.lastIndexOf(',') > typed.lastIndexOf('.') && !thousands ? comma : dot;
}

module.exports = { html, lines, plain, time, readNumber };
