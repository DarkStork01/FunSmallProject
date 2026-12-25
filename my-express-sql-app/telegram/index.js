// The Telegram bot: follow, open and close trades from a phone. It runs inside this app and asks Telegram for new
// messages again and again, so nothing on this computer has to be reachable from the internet.
const crypto = require('crypto');
const { setTimeout: sleep } = require('timers/promises');
const db = require('../db');
const engine = require('../bot/engine');
const overview = require('../overview');
const { signed, price } = require('../format');
const api = require('./api');
const openChat = require('./chat');
const { html, lines, time } = require('./text');

const LONG_POLL = 25; // seconds that Telegram waits for a new message before it answers with none
const LOOK_EVERY = 10_000;
const TOO_LATE = 20_000; // a message that reaches us this long after it was sent is not acted on
const CODE_TIME = 600_000;
const TROUBLE_TIME = 300_000; // a problem that lasts this long is told
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // without those that look alike

const COMMANDS = [
  { command: 'menu', description: 'How it goes, and everything you can do' },
  { command: 'trades', description: 'Open trades' },
  { command: 'new', description: 'Open a new trade' },
];
const STRANGER = 'This bot is private. To use it, open TITAN on your computer, go to the Bot page and press “Connect Telegram”. ' +
  'The code you get there works once, for 10 minutes.';
const GOODBYE = 'This Telegram account is not connected to TITAN any more. To connect it again, open the Bot page of TITAN on your computer.';
const MISSED = 'I was off or had no internet, and I do not act on old messages. This is how it is now:';

let me = null; // the name of the Telegram bot, once Telegram has answered
let problem = null; // why it does not work right now
let closing = false;
const chats = new Map(); // Telegram id -> conversation
const codes = new Map(); // code -> { user, version, until }

function chatOf(link) {
  if (!chats.has(link.telegram_id)) chats.set(link.telegram_id, openChat(link));
  const chat = chats.get(link.telegram_id);
  chat.link = link;
  return chat;
}

/* ---------- Who may use it ---------- */

// The code with which an admin connects a phone. A new one replaces the one before.
function createCode(user) {
  for (const [code, { id }] of codes) if (id === user.id) codes.delete(code);
  const code = Array.from(crypto.randomBytes(8), (byte) => LETTERS[byte % LETTERS.length]).join('');
  codes.set(code, { id: user.id, version: user.token_version, until: Date.now() + CODE_TIME });
}

function codeOf(user) {
  const found = [...codes].find(([, c]) => c.id === user.id && c.version === user.token_version && c.until > Date.now());
  return found ? { code: found[0], until: found[1].until } : null;
}

// Connects the account that sent a code. Returns false when the text is none.
function connect({ text = '', from }) {
  const code = text.replace(/^\/start/i, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const found = codes.get(code);
  if (!found) return false;
  codes.delete(code);
  const user = db.users.byId(found.id);
  if (found.until < Date.now() || user?.role !== 'admin' || user.token_version !== found.version) return false;

  const name = [...(from.username ? `@${from.username}` : [from.first_name, from.last_name].filter(Boolean).join(' '))].slice(0, 60).join('');
  const others = db.telegram.links().filter((l) => l.user_id === user.id && l.telegram_id !== from.id);
  chats.get(from.id)?.end();
  chats.delete(from.id);
  db.telegram.link(from.id, user, name || String(from.id));
  db.logs.add('Telegram', `${user.username} connected the Telegram account ${name}`);
  chatOf(db.telegram.links().find((l) => l.telegram_id === from.id))
    .open('menu', html`✅ Connected to TITAN as ${user.username}. You get a message here when a trade opens or closes.`);
  for (const other of others) {
    chatOf(other).tell(html`⚠️ Another Telegram account was connected to TITAN: ${name}. If that was not you, change your password on the website: that disconnects every phone.`);
  }
  return true;
}

function sayGoodbye(id) {
  const chat = chats.get(id);
  chats.delete(id);
  Promise.resolve(chat?.end()).then(() => api.deliver('sendMessage', { chat_id: id, text: GOODBYE })).catch(() => {});
}

function disconnect(id, username) {
  const link = db.telegram.links().find((l) => l.telegram_id === id);
  if (!link || !db.telegram.unlink(id)) return;
  db.logs.add('Telegram', `${username} disconnected the Telegram account ${link.name}`);
  sayGoodbye(id);
}

// Anyone can write to a Telegram bot. Strangers get a few answers, never so many that they keep it busy.
const answers = new Map(); // Telegram id -> answers in this hour
function answerStranger(id, query) {
  const given = answers.get(id) ?? 0;
  if (given >= 5 || (given === 0 && answers.size >= 100)) return;
  answers.set(id, given + 1);
  const answer = query
    ? api.call('answerCallbackQuery', { callback_query_id: query.id, text: GOODBYE, show_alert: true })
    : api.call('sendMessage', { chat_id: id, text: STRANGER });
  answer.catch(() => {});
}

/* ---------- Messages from Telegram ---------- */

// Who wrote something that came too late. They are told so once, after everything that waited has been looked at.
const missed = new Set();

function receive(updates, late) {
  const links = new Map(db.telegram.links().map((link) => [link.telegram_id, link]));
  for (const { message, callback_query: query } of updates) {
    const from = (query ?? message)?.from;
    const chat = (query ? query.message : message)?.chat;
    if (!from || chat?.type !== 'private' || chat.id !== from.id) continue; // groups get no answer
    if (message && connect(message)) continue;
    if (!links.has(from.id)) answerStranger(from.id, query);
    else if (late) missed.add(from.id);
    else chatOf(links.get(from.id)).receive({ message, callback_query: query });
  }
}

function answerMissed() {
  for (const link of db.telegram.links()) if (missed.has(link.telegram_id)) chatOf(link).open('menu', MISSED);
  missed.clear();
}

async function sayHello() {
  const { username } = await api.call('getMe');
  await api.call('deleteWebhook'); // another program may have used this bot before
  await api.call('setMyCommands', { commands: COMMANDS });
  me = username;
}

async function listen() {
  let next; // number of the next message. Without it, Telegram begins with the oldest that was never confirmed
  let behind = true; // messages may have piled up
  let heard = 0; // when it was certain last that nothing was waiting
  let failures = 0;
  let conflicts = 0; // how often another program got in the way

  while (!closing) {
    try {
      if (!me) await sayHello();
      const asked = Date.now();
      const wait = behind ? 0 : LONG_POLL;
      const updates = await api.call('getUpdates', { offset: next, timeout: wait, allowed_updates: ['message', 'callback_query'] }, wait + 15);
      const now = Date.now();
      // After a time without internet, Telegram delivers taps that are long out of date. Also when this computer slept.
      const late = now - (behind ? heard : asked) > wait * 1000 + TOO_LATE;
      // An empty answer confirms all before it. The number is forgotten then, because Telegram may begin to count anew.
      next = updates.length > 0 ? updates.at(-1).update_id + 1 : undefined;
      behind = updates.length === 100; // there may be more
      if (!behind) heard = now;
      failures = 0;
      if (wait > 0) conflicts = 0; // a short question also works while another program is listening
      if (conflicts < 2) problem = null;
      try {
        receive(updates, late);
        if (!behind) answerMissed();
      } catch (err) {
        console.error('Telegram:', err);
      }
    } catch (err) {
      failures++;
      behind = true;
      if (err.code === 401 || err.code === 404) {
        problem = 'Telegram does not accept the token in the .env file. Copy it again from @BotFather, then start TITAN again.';
        return;
      }
      if (err.code === 409) conflicts++;
      if (conflicts > 1) {
        problem = 'Another program uses this Telegram bot, maybe a second TITAN. Close that one. If you know of none, somebody ' +
          'else has your token: send /revoke to @BotFather and put the new token into the .env file.';
        codes.clear(); // it would see them, and it could be a stranger's
      } else if (failures > 2) {
        problem = err.message;
      }
      await sleep(Math.max(err.wait, conflicts > 1 ? 30 : Math.min(2 ** failures, 60)) * 1000);
    }
  }
}

/* ---------- Messages about what happens ---------- */

const MENU = { text: 'Menu', to: '+menu' };

// "cause" is what a chat may have done itself: it shows the result already. "important" goes to everyone, also to
// people who want no messages about trades.
function tell(text, { cause, buttons = [[MENU]], silent = false, important = false }) {
  if (closing || !api.looksRight) return;
  for (const chat of db.telegram.links().map(chatOf)) {
    if ((important || chat.wantsNews()) && !chat.causes(cause)) chat.tell(text, buttons, silent);
  }
}

const aboutOpenTrades = () => {
  const { open, settings } = overview();
  if (open.length === 0) return null;
  return `Open trades: ${open.length}. ${settings.mode === 'demo'
    ? 'The broker still carries out their stop loss and take profit.'
    : 'Nobody watches them until trading is on again.'}`;
};

engine.events.on('opened', (t) => {
  tell(lines(
    html`${t.manual ? '✋' : '🤖'} <b>${t.symbol} ${t.side} is open</b>, ${t.manual ? 'by hand' : 'by the robot'}`,
    html`At ${price(t.entry_price)} (${time(t.opened_at, 'dt')}). Stop loss: ${t.stop_loss ? price(t.stop_loss) : 'none'}, take profit: ${t.take_profit ? price(t.take_profit) : 'none'}`,
  ), { cause: t.manual && `opened:${t.symbol}`, buttons: [[{ text: 'Show trade', to: `+trade:${t.id}` }, MENU]], silent: true });
});

engine.events.on('closed', (t) => {
  tell(lines(
    html`${t.pnl < 0 ? '🔴' : '🟢'} <b>${t.symbol} ${t.side} is closed: ${signed(t.pnl)} ${overview().currency}</b>`,
    html`${t.closed_by ?? 'Closed'}, at ${price(t.exit_price)} (${time(t.closed_at, 'dt')})`,
  ), { cause: `closed:${t.id}`, buttons: [[{ text: 'Open trades', to: '+trades' }, MENU]] });
});

engine.events.on('news', (text) => tell(html`⚠️ ${text}`, { important: true }));

let state = 'stopped';
engine.events.on('state', (status) => {
  if (status.state === state || status.state === 'stopping') return;
  state = status.state;
  if (state === 'running') tell(`▶️ Trading was started, ${overview().auto ? 'automatic' : 'only by hand'}.`, { cause: 'state', silent: true });
  if (state === 'stopped') tell(lines('⏹ Trading was stopped.', aboutOpenTrades()), { cause: 'state', silent: true });
  if (state === 'error') tell(lines(html`🔴 <b>Trading was stopped by an error</b>`, status.error, aboutOpenTrades()), { cause: 'state', important: true });
});

let told = null; // the beginning of the problem that people know about
function watchTrouble() {
  const { trouble } = engine.getStatus();
  if (trouble && trouble.since !== told && Date.now() - trouble.since > TROUBLE_TIME) {
    told = trouble.since;
    tell(lines(html`⚠️ <b>There is a problem since ${time(trouble.since, 't')}</b>`, trouble.text, 'You get a message when it is over.'), { important: true });
  } else if (!trouble && told) {
    told = null;
    if (engine.isActive()) tell('✅ The problem is over.', { important: true });
  }
}

/* ---------- For the app and the website ---------- */

function start() {
  if (!api.hasToken) return;
  if (!api.looksRight) {
    problem = 'The token in the .env file is not complete. Copy it again from @BotFather, then start TITAN again.';
    return;
  }
  const open = aboutOpenTrades();
  if (db.settings.getWasRunning() || open) {
    tell(lines('TITAN is on again. Trading does not start by itself: you can start it in the menu.', open), { important: true });
  }
  listen();
  setInterval(() => {
    for (const { telegram_id: id } of db.telegram.ended()) {
      db.telegram.unlink(id);
      sayGoodbye(id);
    }
    watchTrouble();
    for (const link of db.telegram.links()) chatOf(link).refresh();
  }, LOOK_EVERY).unref();
  setInterval(() => answers.clear(), 3600_000).unref();
}

// The app is being closed. Resolves after 3 seconds at the latest.
async function stop() {
  closing = true;
  if (!me || !engine.isActive()) return;
  const text = String(lines('TITAN was closed on the computer, so trading is stopped.', aboutOpenTrades()));
  await Promise.allSettled(db.telegram.links().map((link) => api.call('sendMessage', { chat_id: link.telegram_id, text }, 3)));
}

module.exports = {
  start,
  stop,
  createCode,
  codeOf,
  disconnect,
  links: () => db.telegram.links(),
  getStatus: () => ({ state: !api.hasToken ? 'none' : problem ? 'problem' : me ? 'on' : 'connecting', problem, name: me }),
};
