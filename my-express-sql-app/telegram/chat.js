// One conversation. It shows one page at a time: a message that changes when a button below it is tapped.
//
// There are two kinds of buttons. One that opens a page always works. One that does something, such as closing a trade,
// works once, for 2 minutes, and only on the page shown now: nobody should close a trade by tapping a forgotten message.
const crypto = require('crypto');
const { setTimeout: sleep } = require('timers/promises');
const overview = require('../overview');
const api = require('./api');
const pages = require('./pages');
const { html, lines, plain } = require('./text');

const BUTTON_TIME = 120_000;
const ORDER_TIME = 20_000; // an order that could not be carried out this soon after the tap is dropped
const LIVE_TIME = 300_000; // how long a page keeps itself up to date
const SOON = 1500; // a page that takes longer than this, because a price is slow to come, is announced first
const COMMANDS = { trades: 'trades', new: 'new', buy: 'new', sell: 'new' }; // any other opens the menu
const OLD_PAGE = 'This page was old, so nothing was done. This is how it is now:';

// What Telegram gets for a page. A button may carry 64 bytes at most.
function message({ text, note, buttons = [], address }, number) {
  const data = ({ to, key }) => to ?? `!${number}!${key}!${address}`;
  return {
    text: String(note ? lines(note, '', text) : lines(text)),
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: {
      inline_keyboard: buttons.map((row) => row.map((button) => ({
        text: button.text,
        style: button.style,
        callback_data: Buffer.byteLength(data(button)) <= 64 ? data(button) : 'menu',
      }))),
    },
  };
}

async function render(chat, address, note = null) {
  const [name, ...details] = address.split(':');
  const build = Object.hasOwn(pages, name) ? pages[name] : pages.menu;
  try {
    const page = await build(chat, ...details);
    return page.show ? await render(chat, page.show, page.note ?? note) : { address, note, ...page };
  } catch (err) {
    console.error('Telegram page:', err);
    return { address, note, text: html`❌ ${err.message}`, buttons: [[{ text: '‹ Menu', to: 'menu' }]] };
  }
}

// What the note above a page is about. Once this has changed, the note may not be true any more.
function situation() {
  const { bot, auto, open } = overview();
  return [bot.state, auto, ...open.map((t) => t.id)].join();
}

module.exports = (link) => {
  const id = link.telegram_id;
  let page = null; // what is shown now
  let line = Promise.resolve();
  let waiting = 0;
  let expecting = 0; // until when the answer to an order is still expected
  let ended = false;
  const pressed = new Set(); // numbers of the pages whose button is being carried out
  const own = new Map(); // what is happening because of this chat -> how many times

  // Everything in a chat happens one after the other. Errors end here: they must never reach the trading bot.
  function inTurn(job) {
    waiting++;
    line = line
      .then(() => (ended ? null : job()))
      .catch((err) => console.error('Telegram:', err.message))
      .finally(() => { waiting--; });
    return line;
  }

  async function deliver(method, params) {
    const wanted = () => !ended;
    try {
      return await api.deliver(method, { chat_id: id, ...params }, wanted);
    } catch (err) {
      if (!/can't parse entities/.test(err.message)) throw err;
      return api.deliver(method, { chat_id: id, ...params, parse_mode: undefined, text: plain(params.text) }, wanted);
    }
  }

  // Shows this in an existing message, or in a new one when there is none or it cannot be changed. Returns its number.
  async function put(content, into) {
    if (into) {
      try {
        await deliver('editMessageText', { message_id: into, ...content });
        return into;
      } catch (err) {
        if (/not modified/.test(err.message)) return into;
        if (err.code !== 400) throw err;
      }
    }
    return (await deliver('sendMessage', content)).message_id;
  }

  // Goes on to another page. Only one message at a time has a page with buttons.
  async function turnTo(next, content, into) {
    const before = page?.shownIn;
    page = Object.assign(next, { shownIn: into });
    next.shownIn = await put(content, into);
    if (before && before !== next.shownIn) {
      await api.call('editMessageReplyMarkup', { chat_id: id, message_id: before }).catch(() => {});
    }
    next.openedAt = Date.now();
  }

  // "shownAt" is when the page was written: when it arrives late, its prices are old and its buttons do nothing any more.
  function place(next, into) {
    const number = crypto.randomBytes(3).toString('hex');
    const content = message(next, number);
    const now = Date.now();
    return turnTo({ ...next, number, content, about: situation(), shownAt: now, openedAt: now }, content, into);
  }

  // Shows that something is being done. It is not waited for, so the person can open other pages meanwhile.
  function announce(doing, work, into, done) {
    const progress = {};
    work.then((result) => inTurn(() => done(result, progress)));
    return turnTo(progress, message(doing), into);
  }

  async function show(address, { note, into } = {}) {
    const work = render(chat, address, note);
    const next = await Promise.race([work, sleep(SOON, null, { ref: false })]);
    if (next) return place(next, into);
    return announce({ note, text: '⏳ One moment…' }, work, into, (late, progress) => (
      page === progress ? place(late, progress.shownIn) : finish({ note: late.note }, progress)));
  }

  async function press(data, into, received) {
    const [, number, key, address] = data.split('!');
    if (pressed.has(number)) return; // the second half of a double tap
    const fresh = page?.number === number && received - page.shownAt < BUTTON_TIME;
    const button = fresh && page.buttons.flat().find((b) => b.key === key);
    if (!button) return show(address, { into, note: OLD_PAGE });

    pressed.add(number);
    const work = Promise.resolve()
      .then(() => button.job(received + ORDER_TIME))
      .catch((err) => ({ show: address, note: html`❌ ${err.message}` }))
      .finally(() => setTimeout(() => pressed.delete(number), 3000).unref());
    return announce({ text: html`⏳ ${button.doing}` }, work, into, finish);
  }

  async function finish({ show: address, note }, progress) {
    if (page === progress) return address ? show(address, { note, into: progress.shownIn }) : put(message({ text: note }), progress.shownIn);
    // The person is somewhere else by now, so it is told in a message of its own.
    if (progress.shownIn !== page.shownIn) await api.call('deleteMessage', { chat_id: id, message_id: progress.shownIn }).catch(() => {});
    if (note) await put(message({ text: note }));
  }

  function tap({ data = 'menu', message: { message_id, date } }, received) {
    const into = date ? message_id : null; // Telegram gives no date for a message that is too old to be changed
    if (data.startsWith('!')) return press(data, into, received);
    if (data.startsWith('+')) return show(data.slice(1)); // below an alert, which should stay as it is
    return show(data, { into });
  }

  async function type(text) {
    const command = /^\/(\w+)/.exec(text)?.[1].toLowerCase();
    if (command) return show(COMMANDS[command] ?? 'menu');
    if (!page?.typed) return show('menu', { note: 'Please use the buttons.' });
    return show(page.typed(text.trim()));
  }

  const chat = {
    id,
    link,
    order: null, // the trade that is being prepared on the page "New trade"

    receive({ message: typed, callback_query: query }) {
      const received = Date.now();
      inTurn(async () => {
        try {
          await (query ? tap(query, received) : type(typed.text ?? ''));
        } finally { // until this is sent, the phone shows that it is waiting
          if (query) api.call('answerCallbackQuery', { callback_query_id: query.id }).catch(() => {});
        }
      });
    },

    open: (address, note) => inTurn(() => show(address, { note })),

    // A message about something that happened. The page above it stays as it is.
    tell: (text, buttons, silent) => inTurn(() => put({ ...message({ text, buttons }), disable_notification: silent })),

    refresh() {
      if (!page?.live || waiting) return;
      inTurn(async () => {
        const before = page;
        if (!before?.live) return;
        const now = Date.now();
        const next = await render(chat, before.address, situation() === before.about ? before.note : null);
        const last = now - before.openedAt > LIVE_TIME;
        if (last) {
          next.live = false;
          next.text = lines(next.text, '', html`<i>This page is no longer updated.</i>`);
          next.buttons = [[{ text: '🔄 Update', to: before.address }], ...next.buttons];
        }
        const content = message(next, before.number);
        if (JSON.stringify(content) !== JSON.stringify(before.content)) {
          const params = { chat_id: id, message_id: before.shownIn, ...content };
          try {
            await (last ? deliver : api.call)('editMessageText', params);
          } catch (err) {
            if (err.code === 400) page = { ...before, live: false }; // the person deleted the message
            if (!/not modified/.test(err.message)) return; // the next time is soon
          }
        }
        page = { ...before, ...next, content, shownAt: now };
      });
    },

    // Does something for this chat. It shows the result itself, so it needs no alert about these events.
    async quietly(events, job) {
      const count = (by) => events.forEach((event) => own.set(event, (own.get(event) ?? 0) + by));
      count(1);
      try {
        return await job();
      } finally {
        setImmediate(count, -1); // the engine tells about what happened a moment later, but before this
      }
    },
    causes: (event) => own.get(event) > 0,

    // The result of an order is not certain yet. It is told later, also to a person who wants no messages about trades.
    expect() { expecting = Date.now() + 180_000; },
    wantsNews: () => Boolean(chat.link.alerts) || Date.now() < expecting,

    // Drops whatever still waits to be sent. Resolves when nothing more will be.
    end() {
      ended = true;
      return line;
    },
  };
  return chat;
};
