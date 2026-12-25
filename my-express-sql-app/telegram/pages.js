// The pages of the Telegram bot. Each is a function that gets the chat and the details from its address, such as 12 in
// "trade:12", and returns
//   text, buttons   what to show
//   live            true: the page keeps itself up to date for a few minutes
//   typed(text)     what a typed message means here. Returns the address of the page to open: typing never changes anything
// or { show, note }: the address of another page to show instead, and what to say there.
const db = require('../db');
const engine = require('../bot/engine');
const overview = require('../overview');
const { TIMEFRAMES, readSymbol, checkSettings } = require('../routes/validate');
const { money, signed, price, roundLike } = require('../format');
const { html, lines, time, readNumber } = require('./text');

// A button that opens a page, and one that does something. "job" gets the time after which an order is too late, and
// returns { show, note }: the page to open next and what to say there. An error is shown as it is.
const go = (text, to, style) => ({ text, to, style });
const act = (text, key, doing, job, style) => ({ text, key, doing, job, style });
const MENU = go('‹ Menu', 'menu');
const TRADES = go('‹ Open trades', 'trades');

const isOn = (o) => o.bot.state === 'running';
const isDemo = (o) => o.settings.mode === 'demo';

// For what was prepared with other settings than those of now: 100 USDT must not become 100 lots.
function sameType(o) {
  if (overview().settings.mode !== o.settings.mode) throw new Error('The trading type was changed meanwhile, so nothing was done.');
}
const sum = (trades) => trades.reduce((total, t) => total + t.pnl, 0);
const name = (t) => `${t.symbol} ${t.side}`;
const size = (t, currency) => (t.mode === 'demo' ? `${price(t.quantity)} lots` : `${money(t.entry_price * t.quantity)} ${currency}`);
const log = (chat, what) => db.logs.add('Telegram', `${chat.link.username} ${what}`);

function status({ bot, auto }) {
  if (bot.state === 'running') return auto ? '🟢 Trading is on, automatic' : '🟢 Trading is on, only by hand';
  if (bot.state === 'stopping') return '🟠 Trading is being stopped';
  if (bot.state === 'error') return html`🔴 Trading was stopped by an error: ${bot.error}`;
  return '⚪ Trading is stopped';
}

// What to know about the prices of the open trades: an old price must not look like a live one.
function aboutPrices(o) {
  if (o.open.length === 0) return null;
  const fresh = isOn(o) && Date.now() - Date.parse(o.pricesAt) < 60_000;
  const unwatched = engine.isActive() ? null : isDemo(o)
    ? 'The broker still carries out the stop loss and take profit.'
    : '⚠️ Nobody watches the open trades now. A stop loss or take profit that is reached is only carried out when trading is on again.';
  return lines(
    fresh ? html`Prices from ${time(o.pricesAt)}` : html`⚠️ Old prices${o.pricesAt && html`, from ${time(o.pricesAt, 'dt')}`}`,
    unwatched,
  );
}

const trouble = ({ bot }) => bot.trouble && html`⚠️ Since ${time(bot.trouble.since, 't')}: ${bot.trouble.text}`;

/* ---------- Trading on and off ---------- */

// Before anything can be opened or closed, trading has to be on. "back" is the page to show after that.
function startButtons(chat, back) {
  const start = (auto) => async () => {
    if (engine.isActive()) return { show: back, note: 'Trading is already on, or still being stopped.' };
    return chat.quietly(['state'], async () => {
      await engine.setAuto(auto);
      engine.start();
      log(chat, `started trading (${overview().modeName}, ${auto ? 'automatic' : 'only by hand'})`);
      try {
        await engine.connected();
      } catch {
        return { show: 'menu', note: '❌ Trading could not start.' }; // the menu shows the reason
      }
      return { show: back, note: `✅ Trading is on, ${auto ? 'automatic' : 'only by hand'}.` };
    });
  };
  return [
    [act('▶️ Start with automatic trading', 'sa', 'Starting…', start(true))],
    [act('✋ Start, only by hand', 'sh', 'Starting…', start(false))],
  ];
}

const turnOff = (chat, text) => act(text, 'ao', 'Turning it off…', async () => {
  await engine.setAuto(false);
  log(chat, 'turned automatic trading off');
  return { show: 'menu', note: '✅ Automatic trading is off. Open trades stay open until they reach their stop loss or take profit, or until you close them.' };
});

function menu(chat) {
  const o = overview();
  return {
    live: true,
    text: lines(
      html`<b>TITAN</b>, ${{ paper: 'practice money', demo: 'MetaTrader 5 demo account' }[o.settings.mode] ?? o.modeName}`,
      status(o),
      isOn(o) && o.auto && o.bot.note && html`<i>${o.bot.note}</i>`,
      trouble(o),
      '',
      o.balance !== null && html`Balance: <b>${money(o.balance)} ${o.currency}</b>`,
      html`Open trades: <b>${o.open.length}</b>${o.open.length > 0 && html`, together <b>${signed(sum(o.open))}</b>`}`,
      html`Closed today: <b>${signed(o.stats.today)}</b>`,
      aboutPrices(o),
    ),
    buttons: [
      ...(engine.isActive() ? [] : startButtons(chat, 'menu')),
      [go(`📊 Open trades (${o.open.length})`, 'trades'), go('➕ New trade', 'new')],
      ...(isOn(o) ? [
        [o.auto ? turnOff(chat, '✋ Turn automatic trading off') : go('🤖 Turn automatic trading on', 'auto')],
        [go('⏹ Stop trading', 'stop')],
      ] : []),
      [go('🕘 Closed trades', 'closed'), go('⚙️ Settings', 'settings')],
    ],
  };
}

function auto(chat) {
  const o = overview();
  const { symbol, timeframe } = o.settings;
  return {
    text: lines(
      html`<b>Turn automatic trading on?</b>`,
      '',
      html`The robot then opens and closes trades in ${symbol} by itself, ${FIELDS.size.show(o.settings[inSettings('size', o)], o)} each, when the trend changes on ${timeframe} candles. It can open the first one at once.`,
      'It leaves the trades that you opened alone.',
      'Its rule is for practice: on the prices of 2026 it lost money after fees.',
    ),
    buttons: [
      [act('🤖 Yes, turn it on', 'ok', 'Turning it on…', async () => {
        await engine.setAuto(true);
        log(chat, 'turned automatic trading on');
        return { show: 'menu', note: '✅ Automatic trading is on.' };
      })],
      [go('‹ No', 'menu')],
    ],
  };
}

function stop(chat) {
  if (!engine.isActive()) return { show: 'menu' };
  const o = overview();
  const open = o.open.length;
  const end = (closeTrades) => () => chat.quietly(['state', ...(closeTrades ? o.open.map((t) => `closed:${t.id}`) : [])], async () => {
    await engine.stop({ closeTrades });
    log(chat, `stopped trading${closeTrades ? ' and told it to close its trades' : ''}`);
    const left = overview().open.length;
    const note = engine.isActive() ? '⏳ Trading is still finishing its last step.'
      : !closeTrades ? '✅ Trading is stopped.'
      : left ? `⚠️ Trading is stopped, but ${left} of the trades could not be closed. The bot log on the website tells why.`
      : '✅ All trades are closed and trading is stopped.';
    return { show: 'menu', note };
  });
  return {
    text: lines(
      html`<b>Stop trading?</b>`,
      '',
      open === 0 && 'No trades are open.',
      open > 0 && html`Open trades: <b>${open}</b>, together <b>${signed(sum(o.open))} ${o.currency}</b>`,
      open > 0 && (isDemo(o)
        ? 'If they stay open, the broker still carries out their stop loss and take profit.'
        : '⚠️ If they stay open, nobody watches them. A stop loss or take profit that is reached is only carried out when trading is on again.'),
    ),
    buttons: [
      ...(open > 0 && o.auto ? [[turnOff(chat, '✋ Go on, but open no new ones')]] : []),
      ...(open > 0 ? [[act('❌ Close all trades and stop', 'all', 'Closing the trades…', end(true), 'danger')]] : []),
      [act(open > 0 ? '⏹ Stop, leave them open' : '⏹ Yes, stop', 'ok', 'Stopping…', end(false), 'danger')],
      [go('‹ No, go on', 'menu')],
    ],
  };
}

/* ---------- Open trades ---------- */

const SHOWN = 20;

function trades(chat) {
  const o = overview();
  const open = o.open.length;
  const color = (t) => ({ '+': '🟢', '\u2212': '🔴' }[signed(t.pnl)[0]] ?? '⚪');
  return {
    live: true,
    text: lines(
      html`<b>Open trades: ${open}</b>`,
      open > 0 && html`Together now: <b>${signed(sum(o.open))} ${o.currency}</b>`,
      open > 0 && (isOn(o) ? 'Tap a trade to close or change it.' : 'Trades can be closed or changed while trading is on.'),
      open > SHOWN && `These are the newest ${SHOWN}. All of them are on the website.`,
      trouble(o),
      aboutPrices(o),
    ),
    buttons: [
      ...o.open.slice(0, SHOWN).map((t) => [go(`${color(t)} ${name(t)}  ${signed(t.pnl)}`, `trade:${t.id}`)]),
      ...(open > 1 && isOn(o) ? [[go('❌ Close all', 'closeall')]] : []),
      ...(open > 0 && !engine.isActive() ? startButtons(chat, 'trades') : []),
      [go('➕ New trade', 'new'), go('🕘 Closed trades', 'closed')],
      [MENU],
    ],
  };
}

// Whether a trade belongs to the account in use. Others cannot be changed, because their broker is not connected.
const isHere = (t, { book }) => t.mode === book.mode && t.account === book.account;

const UNSURE = 'The broker has not confirmed this yet. You will get a message here when it is certain.';

function trade(chat, id) {
  const t = db.trades.byId(Number(id));
  if (!t) return { text: 'This trade does not exist.', buttons: [[TRADES, MENU]] };
  const o = overview();
  const here = isHere(t, o);
  const currency = here ? o.currency : '';
  const about = (level) => {
    const result = level && here ? engine.estimate(t, level) : null;
    return level ? html`${price(level)}${result !== null && html`, then about ${signed(result)}`}` : 'none';
  };
  const head = [
    html`<b>${name(t)}</b>, opened ${t.manual ? 'by hand' : 'by the robot'}`,
    `${t.side === 'long' ? 'Long' : 'Short'}: it earns when the price goes ${t.side === 'long' ? 'up' : 'down'}.`,
    '',
  ];
  if (t.status === 'closed') {
    return {
      text: lines(
        ...head,
        html`Result: <b>${signed(t.pnl)} ${currency}</b>`,
        t.closed_by && html`Why it closed: ${t.closed_by}`,
        html`Closed at: ${price(t.exit_price)} (${time(t.closed_at, 'dt')})`,
        html`Opened at: ${price(t.entry_price)} (${time(t.opened_at, 'dt')})`,
        html`Size: ${size(t, currency)}`,
      ),
      buttons: [[TRADES, MENU]],
    };
  }
  return {
    live: true,
    text: lines(
      ...head,
      html`Profit now: <b>${signed(t.pnl)} ${currency}</b>${t.mode === 'paper' && ', fees included'}`,
      html`Price now: ${price(t.current_price)}`,
      html`Opened at: ${price(t.entry_price)} (${time(t.opened_at, 'dt')})`,
      html`Size: ${size(t, currency)}`,
      '',
      html`Stop loss: ${about(t.stop_loss)}`,
      html`Take profit: ${about(t.take_profit)}`,
      '',
      here ? aboutPrices(o) : 'This trade belongs to another account, which is not connected now.',
      here && trouble(o),
    ),
    buttons: [
      ...(here && isOn(o) ? [
        [go('❌ Close this trade', `close:${t.id}`)],
        [go('Stop loss', `level:${t.id}:sl`), go('Take profit', `level:${t.id}:tp`)],
      ] : here && !engine.isActive() ? startButtons(chat, `trade:${t.id}`) : []),
      [TRADES, MENU],
    ],
  };
}

const openTrade = (id) => {
  const t = db.trades.byId(Number(id));
  return t?.status === 'open' ? t : null;
};

function close(chat, id) {
  const t = openTrade(id);
  if (!t) return { show: `trade:${id}` };
  const o = overview();
  const now = async (until) => {
    const after = await chat.quietly([`closed:${t.id}`], () => engine.close(t.id, until));
    log(chat, `${after.status === 'closed' ? 'closed' : 'tried to close'} trade ${t.id} (${name(t)})`);
    if (after.status === 'open') {
      chat.expect();
      return { show: `trade:${t.id}`, note: `⏳ ${UNSURE}` };
    }
    const byItself = after.closed_by !== 'Closed by hand' && after.closed_by;
    return { show: 'trades', note: html`✅ ${name(t)} is closed${byItself && html` (${byItself})`}: <b>${signed(after.pnl)} ${o.currency}</b>` };
  };
  return {
    text: lines(html`<b>Close ${name(t)} now?</b>`, '', html`Profit now: <b>${signed(t.pnl)} ${o.currency}</b>`, aboutPrices(o)),
    buttons: [[act('❌ Yes, close it', 'ok', 'Closing…', now, 'danger')], [go('‹ No, keep it', `trade:${t.id}`)]],
  };
}

function closeall(chat) {
  const o = overview();
  if (o.open.length === 0 || !isOn(o)) return { show: 'trades' };
  const now = (until) => chat.quietly(o.open.map((t) => `closed:${t.id}`), async () => {
    const reasons = new Map(); // trade id -> why it is still open, if it is
    let limit = until;
    for (const t of o.open) {
      try {
        await engine.close(t.id, limit);
        reasons.set(t.id, UNSURE);
        limit = Date.now() + 20_000; // the connection is fast enough, so the next one gets its own time
      } catch (err) {
        reasons.set(t.id, err.message);
      }
    }
    // An order without a clear answer may have been carried out by now.
    const after = o.open.map((t) => db.trades.byId(t.id));
    const closed = after.filter((t) => t.status === 'closed');
    const left = after.filter((t) => t.status === 'open');
    const why = new Set(left.map((t) => reasons.get(t.id)));
    if (why.has(UNSURE)) chat.expect();
    log(chat, `closed ${closed.length} of ${o.open.length} trades`);
    return {
      show: 'trades',
      note: lines(
        closed.length > 0 && html`✅ Closed: ${closed.length}, together <b>${signed(sum(closed))} ${o.currency}</b>`,
        left.length > 0 && html`❌ Still open: ${left.map(name).join(', ')}. ${[...why].join(' ')}`,
        overview().auto && isOn(overview()) && 'Automatic trading goes on, so the robot can open new trades.',
      ),
    };
  });
  return {
    text: lines(
      html`<b>Close all ${o.open.length} trades now?</b>`,
      '',
      ...o.open.slice(0, SHOWN).map((t) => html`${name(t)}: ${signed(t.pnl)}`),
      o.open.length > SHOWN && `and ${o.open.length - SHOWN} more`,
      html`Together now: <b>${signed(sum(o.open))} ${o.currency}</b>`,
      aboutPrices(o),
    ),
    buttons: [[act('❌ Yes, close all', 'ok', 'Closing all trades…', now, 'danger')], [go('‹ No, keep them', 'trades')]],
  };
}

/* ---------- Stop loss and take profit of a trade ---------- */

const LEVELS = {
  sl: { key: 'stopLoss', column: 'stop_loss', name: 'stop loss', below: true, steps: [0.5, 1, 2, 3, 5] },
  tp: { key: 'takeProfit', column: 'take_profit', name: 'take profit', below: false, steps: [1, 2, 4, 6, 10] },
};

function level(chat, id, kind) {
  const t = openTrade(id);
  const type = Object.hasOwn(LEVELS, kind) && LEVELS[kind];
  if (!t || !type) return { show: `trade:${id}` };
  const direction = type.below === (t.side === 'long') ? -1 : 1; // on which side of the price it lies
  const now = t.current_price;
  const at = (percent) => roundLike(now * (1 + (direction * percent) / 100), now);
  const offer = (value, text) => {
    const result = engine.estimate(t, value);
    return [go(`${price(value)} (${text}${result === null ? '' : `, ${signed(result)}`})`, `set:${t.id}:${kind}:${value}`)];
  };
  const inProfit = (now - t.entry_price) * (t.side === 'long' ? 1 : -1) > 0;
  return {
    text: lines(
      html`<b>Change the ${type.name} of ${name(t)}</b>`,
      '',
      html`Now: ${t[type.column] ? price(t[type.column]) : 'none'}`,
      html`Price now: ${price(now)}`,
      '',
      html`Tap a new one, or type a price such as ${price(at(3))} or a distance such as 3%.`,
    ),
    buttons: [
      ...(type.below && inProfit ? [offer(t.entry_price, 'where it was opened')] : []),
      ...type.steps.map((percent) => offer(at(percent), `${percent}% away`)),
      ...(t[type.column] ? [[go(`No ${type.name}`, `set:${t.id}:${kind}:none`)]] : []),
      [go('‹ Back', `trade:${t.id}`), MENU],
    ],
    typed(text) {
      const value = text.endsWith('%') ? at(readNumber(text.slice(0, -1)) ?? 0) : readNumber(text, now);
      return `set:${t.id}:${kind}:${NONE.test(text) ? 'none' : value > 0 && value !== now ? value : 'unclear'}`;
    },
  };
}

function set(chat, id, kind, wanted) {
  const t = openTrade(id);
  const type = Object.hasOwn(LEVELS, kind) && LEVELS[kind];
  if (!t || !type) return { show: `trade:${id}` };
  const value = wanted === 'none' ? null : Number(wanted);
  if (value !== null && !(value > 0 && Number.isFinite(value))) {
    return { show: `level:${id}:${kind}`, note: '❌ Please type a price or a distance in percent, such as 3%.' };
  }
  const o = overview();
  const distance = value === null ? 0 : (Math.abs(value - t.current_price) / t.current_price) * 100;
  const result = value === null ? null : engine.estimate(t, value);
  const change = async (until) => {
    await engine.setLevels(t.id, { [type.key]: value }, until);
    log(chat, `changed the ${type.name} of trade ${t.id} (${name(t)})`);
    return { show: `trade:${t.id}`, note: value === null ? `✅ The ${type.name} is removed.` : html`✅ The ${type.name} is ${price(db.trades.byId(t.id)[type.column] ?? value)} now.` };
  };
  return {
    text: value === null
      ? lines(html`<b>Remove the ${type.name} of ${name(t)}?</b>`, type.below && 'Without it nothing limits the loss.')
      : lines(
        html`<b>Set the ${type.name} of ${name(t)} to ${price(value)}?</b>`,
        '',
        html`Price now: ${price(t.current_price)}, that is ${distance.toFixed(1)}% away.`,
        distance > 20 && '⚠️ That is far away. Is the number right?',
        result !== null && html`If it is reached: about <b>${signed(result)} ${o.currency}</b>`,
      ),
    buttons: [
      [act(value === null ? 'Yes, remove it' : '✅ Yes, set it', 'ok', 'Changing it…', change, value === null && type.below ? 'danger' : 'success')],
      [go('‹ Back', `level:${t.id}:${kind}`), MENU],
    ],
  };
}

/* ---------- A new trade ---------- */

const NONE = /^(no|none)$/i;
const percent = (value) => (value ? `${price(value)}%` : 'none');
const readPercent = (text) => (NONE.test(text) ? 0 : readNumber(text.replace(/\s*(%|percent)$/i, '')) ?? NaN);

// What can be chosen, for a new trade and in the settings. read() gives NaN for what is not a number.
const FIELDS = {
  symbol: {
    name: 'Symbol',
    ask: () => 'Tap one, or type its name.',
    choices: (o) => (isDemo(o) ? ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'BTCUSD', 'ETHUSD']
      : ['BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'DOGE'].map((coin) => readSymbol(`${coin}/${o.settings.currency}`, o.settings.mode))),
    read: (text, o) => readSymbol(text, o.settings.mode),
    show: (value) => value,
  },
  size: {
    name: 'Order size',
    ask: (o) => (isDemo(o) ? 'How many lots? Tap a number, or type one such as 0.05.' : `How much ${o.settings.currency}? Tap an amount, or type one such as 300.`),
    choices: (o) => (isDemo(o) ? [0.01, 0.02, 0.05, 0.1, 0.5, 1] : [50, 100, 250, 500, 1000, 2500]),
    read: (text, o) => readNumber(text.replace(new RegExp(`\\s*(${isDemo(o) ? 'lots?' : `${o.settings.currency}|usdt?|dollars?`})$`, 'i'), '')) ?? NaN,
    show: (value, o) => (isDemo(o) ? `${price(value)} lots` : `${money(value)} ${o.settings.currency}`),
  },
  stopLoss: {
    name: 'Stop loss',
    ask: () => 'A trade closes when it loses this much. How far from the price? Tap one, or type a number such as 2.5.',
    choices: () => [0, 1, 2, 3, 5, 10],
    read: readPercent,
    show: percent,
  },
  takeProfit: {
    name: 'Take profit',
    ask: () => 'A trade closes when it wins this much. How far from the price? Tap one, or type a number such as 2.5.',
    choices: () => [0, 2, 4, 6, 10, 20],
    read: readPercent,
    show: percent,
  },
  timeframe: {
    name: 'Candles',
    ask: () => 'How long is one candle for the robot? With short ones it trades more often.',
    choices: () => TIMEFRAMES,
    read: (text) => text.toLowerCase(),
    show: (value) => value,
  },
  maxOpenTrades: {
    name: 'Max open trades',
    ask: () => 'How many trades may be open at the same time, yours included?',
    choices: () => [1, 2, 3, 5, 10, 20],
    read: (text) => readNumber(text) ?? NaN,
    show: (value) => String(value),
  },
};

// The order size has its own place in the settings for each type of account.
const inSettings = (field, o) => (field !== 'size' ? field : isDemo(o) ? 'lots' : 'orderSize');
const check = (field, value, o) => (Number.isNaN(value) ? 'Please type a number.' : checkSettings({ ...o.settings, [inSettings(field, o)]: value }));

// The trade that is being prepared in this chat. It begins with the values of the settings, also when the trading type
// has changed: 250 USDT must not become 250 lots.
const prepared = (chat, o) => chat.order?.mode === o.settings.mode;
function draft(chat, o) {
  if (prepared(chat, o)) return chat.order;
  const { mode, symbol, stopLoss, takeProfit } = o.settings;
  return { mode, symbol, size: o.settings[inSettings('size', o)], stopLoss, takeProfit };
}

function fresh(chat) {
  chat.order = null;
  return { show: 'order' };
}

function opening(chat, side, wanted, o) {
  return async (until) => {
    sameType(o);
    const t = await chat.quietly([`opened:${wanted.symbol}`], () => engine.open({ ...wanted, side }, until));
    if (chat.order === wanted) chat.order = null; // otherwise the next one is being prepared already
    log(chat, `opened a trade (${wanted.symbol} ${side}, ${FIELDS.size.show(wanted.size, o)})`);
    if (t) return { show: `trade:${t.id}`, note: html`✅ ${name(t)} is open.` };
    chat.expect();
    return { show: 'trades', note: `⏳ ${UNSURE}` };
  };
}

async function order(chat) {
  const o = overview();
  const wanted = draft(chat, o);
  chat.order = wanted;
  const change = (field, from = wanted) => go(`${FIELDS[field].name}: ${FIELDS[field].show(from[field], o)}`, `pick:order:${field}`);
  const typed = (text) => `use:symbol:${text}`;

  if (!isOn(o)) {
    return {
      text: lines(html`<b>New trade</b>`, '', status(o), 'It has to be on before you can open a trade.'),
      buttons: [...(engine.isActive() ? [] : startButtons(chat, 'order')), [MENU]],
    };
  }
  let quote;
  try {
    quote = await engine.quote(wanted);
  } catch (err) {
    return { text: lines(html`<b>New trade</b>`, '', html`❌ ${err.message}`), buttons: [[change('symbol')], [go('🔄 Try again', 'order'), MENU]], typed };
  }

  const { symbol, buy, sell, free } = quote;
  const exact = { ...wanted, symbol };
  const full = o.open.length >= o.settings.maxOpenTrades;
  const button = (side, text, style) => (o.open.some((t) => t.symbol === symbol && t.side !== side)
    ? go(text, `against:${side}`, style)
    : act(text, side, 'Opening…', opening(chat, side, exact, o), style));
  if (chat.order === wanted) chat.order = exact;
  return {
    text: lines(
      html`<b>New trade: ${symbol}</b>`,
      '',
      buy === sell ? html`Price now: <b>${price(buy)}</b>` : html`Price now: buy at <b>${price(buy)}</b>, sell at <b>${price(sell)}</b>`,
      html`Order size: ${FIELDS.size.show(wanted.size, o)}`,
      free !== undefined && html`${free < wanted.size && '⚠️ '}Free money: ${money(free)} ${o.currency}`,
      html`Stop loss: ${percent(wanted.stopLoss)}${quote.lose !== null && html`, you lose about ${money(quote.lose)} ${o.currency}`}`,
      html`Take profit: ${percent(wanted.takeProfit)}${quote.earn !== null && html`, you win about ${money(quote.earn)} ${o.currency}`}`,
      quote.lots && html`Possible sizes: ${price(quote.lots.least)} to ${price(quote.lots.most)} lots, in steps of ${price(quote.lots.step)}`,
      '',
      full
        ? html`⚠️ ${o.open.length} trades are open, and the settings allow ${o.settings.maxOpenTrades}. Close one first, or change “Max open trades”.`
        : 'Buy if you think the price goes up, sell if you think it goes down. The trade opens at once.',
    ),
    buttons: full ? [[TRADES, go('⚙️ Settings', 'settings')], [MENU]] : [
      [button('long', '🟢 Buy', 'success'), button('short', '🔴 Sell', 'danger')],
      [change('symbol', exact)],
      [change('size')],
      [change('stopLoss'), change('takeProfit')],
      [go('🔄 New price', 'order'), MENU],
    ],
    typed,
  };
}

// Buying does not close a trade that was sold. People who are new to this expect that, so they are asked.
function against(chat, side) {
  const o = overview();
  const wanted = draft(chat, o);
  const other = o.open.find((t) => t.symbol === wanted.symbol && t.side !== side);
  if (!other || !['long', 'short'].includes(side)) return { show: 'order' };
  return {
    text: lines(
      html`<b>You already have ${name(other)}</b>`,
      '',
      html`A new ${side} trade does not close it. Both would be open, and what one wins the other loses.`,
    ),
    buttons: [
      [go(`❌ Close ${name(other)}`, `close:${other.id}`)],
      [act(`Open the ${side} trade as well`, 'ok', 'Opening…', opening(chat, side, wanted, o))],
      [go('‹ Back', 'order')],
    ],
  };
}

// Choosing one value: "target" is order or settings.
function pick(chat, target, field) {
  const o = overview();
  if (!Object.hasOwn(FIELDS, field)) return { show: 'menu' };
  const { name: title, ask, choices, show } = FIELDS[field];
  const next = target === 'order' ? 'use' : 'save';
  const buttons = choices(o).map((value) => go(show(value, o), `${next}:${field}:${value}`));
  const rows = [];
  while (buttons.length > 0) rows.push(buttons.splice(0, 2));
  return {
    text: lines(
      html`<b>${title}</b>${target === 'order' && ', only for this trade'}`,
      html`Now: ${show(target === 'order' ? draft(chat, o)[field] : o.settings[inSettings(field, o)], o)}`,
      '',
      ask(o),
    ),
    buttons: [...rows, [go('‹ Back', target === 'order' ? 'order' : 'settings')]],
    typed: (text) => `${next}:${field}:${text}`,
  };
}

function use(chat, field, ...text) {
  const o = overview();
  if (!Object.hasOwn(FIELDS, field) || !prepared(chat, o)) return { show: 'new', note: 'This page was old. Please begin again:' };
  const value = FIELDS[field].read(text.join(':'), o);
  const error = check(field, value, o);
  if (error) return { show: `pick:order:${field}`, note: html`❌ ${error}` };
  chat.order = { ...chat.order, [field]: value };
  return { show: 'order' };
}

/* ---------- Closed trades ---------- */

function closed() {
  const o = overview();
  const { closed: count, wins, total, today } = o.stats;
  return {
    text: lines(
      html`<b>Closed trades: ${count}</b>`,
      html`Today: <b>${signed(today)} ${o.currency}</b>`,
      count > 0 && html`Altogether: <b>${signed(total)} ${o.currency}</b>, ${Math.round((wins / count) * 100)}% of them won`,
      count > 0 && '',
      ...db.trades.recentClosed(o.book, 10).map((t) => (
        html`${time(t.closed_at, 'dt')}: ${name(t)} <b>${signed(t.pnl)}</b>${t.closed_by && html` (${t.closed_by})`}`)),
      count > 10 && 'These are the last 10. All of them are on the website.',
    ),
    buttons: [[TRADES, MENU]],
  };
}

/* ---------- Settings ---------- */

function settings(chat) {
  const o = overview();
  const line = (field) => [go(`${FIELDS[field].name}: ${FIELDS[field].show(o.settings[inSettings(field, o)], o)}`, `pick:settings:${field}`)];
  const alerts = Boolean(chat.link.alerts);
  return {
    text: lines(
      html`<b>Settings</b>`,
      html`Trading type: ${isDemo(o) ? 'MetaTrader 5 demo' : o.modeName}. This one can only be changed on the website.`,
      '',
      'The robot trades with these. A new trade by hand starts with them too.',
    ),
    buttons: [
      ...Object.keys(FIELDS).map(line),
      [act(alerts ? '🔔 Messages about trades: on' : '🔕 Messages about trades: off', 'al', 'Saving…', async () => {
        db.telegram.setAlerts(chat.id, !alerts);
        chat.link = { ...chat.link, alerts: !alerts };
        return { show: 'settings', note: alerts ? '🔕 You get no more messages when trades open or close.' : '🔔 You get a message when a trade opens or closes.' };
      })],
      [go('Disconnect this Telegram account', 'leave')],
      [MENU],
    ],
  };
}

function save(chat, field, ...text) {
  const o = overview();
  if (!Object.hasOwn(FIELDS, field)) return { show: 'settings' };
  const value = FIELDS[field].read(text.join(':'), o);
  const key = inSettings(field, o);
  const error = check(field, value, o);
  if (error) return { show: `pick:settings:${field}`, note: html`❌ ${error}` };
  const { name: title, show } = FIELDS[field];

  const now = () => chat.quietly(['state'], async () => {
    sameType(o);
    const wasOn = engine.isActive();
    const changed = { ...db.settings.get(), [key]: value };
    if (wasOn) {
      // A symbol or size that is not possible has to fail now, while trading still goes on.
      const { symbol } = await engine.quote({ symbol: changed.symbol, size: changed[inSettings('size', o)], stopLoss: 0, takeProfit: 0, strict: true });
      if (field === 'symbol') changed.symbol = symbol;
      await engine.stop();
      if (engine.isActive()) throw new Error('Trading is still finishing its last step, so nothing was saved. Try again in a moment.');
    }
    db.settings.save(changed);
    log(chat, `changed the bot settings (${title}: ${show(changed[key], o)})`);
    if (!wasOn) return { show: 'settings', note: '✅ Saved.' };
    engine.start();
    try {
      await engine.connected();
    } catch {
      return { show: 'menu', note: '⚠️ Saved, but trading could not start again.' };
    }
    return { show: 'settings', note: '✅ Saved. Trading is on again.' };
  });
  return {
    text: lines(
      html`<b>${title}: ${show(value, o)}</b>`,
      html`It was ${show(o.settings[key], o)}.`,
      engine.isActive() && '',
      engine.isActive() && 'Trading restarts with this, which takes a few seconds. Open trades stay open.',
    ),
    buttons: [[act(engine.isActive() ? '✅ Save and restart' : '✅ Save', 'ok', 'Saving…', now, 'success')], [go('‹ Back', `pick:settings:${field}`)]],
  };
}

function leave(chat) {
  return {
    text: lines(html`<b>Disconnect this Telegram account from TITAN?</b>`, 'Trading goes on as it is. You can connect again on the Bot page of the website.'),
    buttons: [
      [act('Yes, disconnect', 'ok', 'Disconnecting…', async () => {
        log(chat, `disconnected the Telegram account ${chat.link.name}`);
        db.telegram.unlink(chat.id);
        return { show: null, note: 'Disconnected. To connect again, open the Bot page of TITAN on your computer.' };
      }, 'danger')],
      [go('‹ No', 'settings')],
    ],
  };
}

module.exports = {
  menu, auto, stop, trades, trade, close, closeall, level, set, new: fresh, order, against, pick, use, closed, settings, save, leave,
};
