// The two price charts on the dashboard.
//   TradingView: their full chart, in a frame of its own. None of their code runs on this page.
//   Bot trades:  the candles and averages the bot works with, and its trades, drawn with
//                TradingView's open-source Lightweight Charts.
// dashboard.js calls priceCharts.update(overview) after every refresh.
const priceCharts = (() => {
  const $ = (id) => document.getElementById(id);
  const buttons = document.querySelectorAll('[data-chart]');
  const isDark = () => currentTheme() === 'dark';
  let view = 'market';
  let overview = null;

  try {
    if (localStorage.getItem('chart') === 'bot') view = 'bot';
  } catch {} // storage is blocked: start with TradingView

  /* ---------- TradingView ---------- */

  const market = (() => {
    const INTERVALS = { '1m': '1', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '4h': '240', '1d': 'D' };
    // TradingView shows UTC for time zones it does not know. These have the same time as one it does know.
    const ZONES = { 'Asia/Tashkent': 'Asia/Ashkhabad', 'Asia/Samarkand': 'Asia/Ashkhabad', 'Asia/Calcutta': 'Asia/Kolkata', UTC: 'Etc/UTC' };
    const narrow = matchMedia('(max-width: 760px)').matches; // as it was at first: a change would reload the chart
    let shown = '';

    function symbolFor({ mode, symbol }) {
      if (mode === 'paper') return `BINANCE:${symbol.replace(/[^A-Z0-9]/g, '')}`;
      // Brokers add endings, such as EURUSDm, EURUSD.a or US30Cash, that TradingView does not know.
      const base = symbol.replace('/', '').match(/[A-Za-z0-9]+/)?.[0] || symbol;
      const name = base.replace(/(?<=[A-Z0-9]{3})(Cash|Micro|Mini|Spot|Pro|[a-z]+)$/, '').toUpperCase();
      return name.match(/^[A-Z]{3}(USD(?!T)|EUR|GBP|JPY|CHF|CAD|AUD|NZD)/)?.[0] || name;
    }

    return {
      update({ settings }) {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const options = {
          symbol: symbolFor(settings),
          interval: INTERVALS[settings.timeframe],
          timezone: ZONES[zone] || zone,
          theme: isDark() ? 'dark' : 'light',
          style: '1', // candles
          allow_symbol_change: true,
          hide_side_toolbar: narrow, // drawing tools need a wide screen
          autosize: true,
        };
        const hash = encodeURIComponent(JSON.stringify(options));
        if (hash === shown) return; // keep what the reader has drawn or zoomed
        shown = hash;
        const frame = document.createElement('iframe'); // a new one each time: it ignores changes to its address
        frame.title = say('TradingView chart of {symbol}', { symbol: options.symbol });
        frame.referrerPolicy = 'no-referrer';
        frame.allowFullscreen = true;
        frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms');
        frame.src = `https://www.tradingview-widget.com/embed-widget/advanced-chart/?locale=${document.documentElement.lang}#${hash}`;
        $('market-chart').replaceChildren(frame);
      },
    };
  })();

  /* ---------- Bot trades ---------- */

  const bot = (() => {
    const box = $('bot-chart');
    const legend = $('bot-legend');
    const CANDLE_UP = '#089981'; // TradingView's own candle colors, which color-blind readers can tell apart
    const CANDLE_DOWN = '#f23645';
    const LINES = ['--average-1', '--average-2'];

    let parts = null; // { chart, candles, lines, markers, levels } once drawn
    let data = null; // the newest answer of /api/chart
    let shown = {}; // what is drawn: { market, newest, count }
    let decimals = 2;

    const number = (n) => n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

    // The library works in UTC. The labels show the visitor's own time. Only daily candles stand for a date, which is the
    // same everywhere: they begin around midnight UTC, so the UTC date half a day later is the right one.
    const label = (options) => {
      const local = new Intl.DateTimeFormat(dateLocale, options);
      const utc = new Intl.DateTimeFormat(dateLocale, { ...options, timeZone: 'UTC' });
      return (time) => (data?.timeframe === '1d' ? utc.format((time + 43_200) * 1000) : local.format(time * 1000));
    };
    const date = label({ dateStyle: 'medium' });
    const moment = label({ dateStyle: 'medium', timeStyle: 'short' });
    const full = (time) => (data?.timeframe === '1d' ? date(time) : moment(time));
    const labels = [ // in the order of LightweightCharts.TickMarkType
      label({ year: 'numeric' }), label({ month: 'short' }), label({ day: 'numeric', month: 'short' }), label({ timeStyle: 'short' }),
    ];

    // The library needs plain colors, so let the browser work out what a CSS variable means in this theme.
    function color(variable) {
      box.style.color = `var(${variable})`;
      const plain = getComputedStyle(box).color;
      box.style.color = '';
      return plain;
    }

    function build() {
      const chart = LightweightCharts.createChart(box, {
        autoSize: true,
        handleScroll: { vertTouchDrag: false }, // a finger moving up or down scrolls the page
        localization: { timeFormatter: full, priceFormatter: number },
        timeScale: { timeVisible: true, tickMarkFormatter: (time, type) => (labels[type] || labels[3])(time) },
      });
      const candles = chart.addSeries(LightweightCharts.CandlestickSeries, {
        upColor: CANDLE_UP, wickUpColor: CANDLE_UP, downColor: CANDLE_DOWN, wickDownColor: CANDLE_DOWN, borderVisible: false,
      });
      const lines = LINES.map(() => chart.addSeries(LightweightCharts.LineSeries, {
        lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
      }));
      parts = { chart, candles, lines, markers: LightweightCharts.createSeriesMarkers(candles), levels: [] };
      chart.subscribeCrosshairMove(({ time }) => readOut(time));
      paint();
    }

    function paint() {
      const text = color('--muted');
      const line = color('--line');
      parts.chart.applyOptions({
        layout: { background: { type: 'solid', color: color('--surface') }, textColor: text },
        grid: { vertLines: { color: line }, horzLines: { color: line } },
        rightPriceScale: { borderColor: line },
        timeScale: { borderColor: line },
      });
      parts.lines.forEach((series, i) => series.applyOptions({ color: color(LINES[i]) }));
    }

    // The line above the chart: the values under the pointer, or the newest ones.
    function readOut(time) {
      if (!data) return;
      const found = data.candles.findIndex((c) => c.time === time);
      const i = found === -1 ? data.candles.length - 1 : found;
      const candle = data.candles[i];
      const average = ({ values }) => (values.length ? number(values[Math.min(i, values.length - 1)]) : '–');
      const item = (name, value, key) => {
        const el = document.createElement('span');
        if (key) {
          const mark = document.createElement('i');
          mark.style.background = `var(${key})`;
          el.append(mark);
        }
        const strong = document.createElement('b');
        strong.textContent = value;
        el.append(`${name} `, strong);
        return el;
      };
      legend.replaceChildren(
        item(data.symbol, full(candle.time)),
        item(say('Open'), number(candle.open)), item(say('High'), number(candle.high)),
        item(say('Low'), number(candle.low)), item(say('Close'), number(candle.close)),
        ...data.lines.map((line, n) => item(line.name, average(line), LINES[n]))
      );
    }

    // An arrow where each trade began and a dot with its profit where it ended.
    function markers() {
      const { candles, trades } = data;
      const up = color('--up');
      const down = color('--down');
      const candleAt = (iso) => candles.findLast((c) => c.time * 1000 <= Date.parse(iso))?.time;
      const list = [];
      for (const trade of trades) {
        const long = trade.side === 'long';
        const begin = candleAt(trade.opened_at);
        const end = trade.closed_at && candleAt(trade.closed_at);
        if (begin) {
          list.push({
            time: begin, position: long ? 'belowBar' : 'aboveBar', shape: long ? 'arrowUp' : 'arrowDown',
            color: long ? up : down, text: long ? say('Long') : say('Short'),
          });
        }
        if (end) {
          const profit = `${trade.pnl < 0 ? '\u2212' : '+'}${Math.abs(trade.pnl).toFixed(2)}`;
          list.push({ time: end, position: long ? 'aboveBar' : 'belowBar', shape: 'circle', color: trade.pnl < 0 ? down : up, text: profit });
        }
      }
      return list.sort((a, b) => a.time - b.time);
    }

    function levels() {
      for (const level of parts.levels) parts.candles.removePriceLine(level);
      parts.levels = data.trades.filter((t) => t.status === 'open').flatMap((t) => [
        [t.entry_price, say('Entry'), '--muted'], [t.stop_loss, say('Stop loss'), '--down'], [t.take_profit, say('Take profit'), '--up'],
      ]).filter(([price]) => price).map(([price, title, name]) =>
        parts.candles.createPriceLine({
          price, title, color: color(name), lineStyle: LightweightCharts.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true,
        }));
    }

    function draw() {
      const { candles, lines } = data;
      const scale = parts.chart.timeScale();
      const market = `${data.mode} ${data.symbol} ${data.timeframe}`;
      const place = candles.findIndex((c) => c.time === shown.newest); // of the candle that was the newest one before
      const same = shown.market === market && place !== -1;
      const range = same && scale.scrollPosition() < -1 ? scale.getVisibleLogicalRange() : null; // the reader has scrolled back

      // As many decimals as the prices themselves have: 2 for BTC/USDT, 5 for EURUSD.
      decimals = Math.max(2, ...candles.map((c) => c.close.toFixed(8).replace(/0+$/, '').split('.')[1].length));
      parts.candles.applyOptions({ priceFormat: { type: 'price', precision: decimals, minMove: 10 ** -decimals } });
      parts.candles.setData(candles);
      parts.lines.forEach((series, n) => {
        const values = lines[n]?.values || [];
        series.setData(values.map((value, i) => ({ time: candles[i].time, value })));
      });
      parts.markers.setMarkers(markers());
      levels();
      if (!same) {
        scale.setVisibleLogicalRange({ from: candles.length - Math.round(box.clientWidth / 8), to: candles.length + 5 });
      } else if (range) {
        const moved = place - (shown.count - 1); // new candles push old ones out, so all others move to the left
        scale.setVisibleLogicalRange({ from: range.from + moved, to: range.to + moved });
      }
      shown = { market, newest: candles.at(-1).time, count: candles.length };
      readOut();
    }

    async function update() {
      const response = await fetch('/api/chart');
      if (!response.ok) throw new Error(`Server answered ${response.status}`);
      const answer = await response.json();
      if (view !== 'bot') return; // the reader has gone back to the other chart: a hidden one has no size to draw in
      data = answer;
      $('bot-empty').hidden = data !== null;
      box.hidden = legend.hidden = data === null;
      if (data === null) return;
      if (!parts) build();
      draw();
    }

    return {
      update,
      repaint() {
        if (!parts || !data) return;
        paint();
        draw();
      },
    };
  })();

  /* ---------- Choosing a chart ---------- */

  function refresh() {
    if (!overview) return;
    if (view === 'market') market.update(overview);
    else bot.update().catch((err) => console.error(err)); // dashboard.js already reports a lost connection
  }

  function choose(name) {
    view = name;
    for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.chart === view);
    $('market-view').hidden = view !== 'market';
    $('bot-view').hidden = view !== 'bot';
    refresh();
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      choose(button.dataset.chart);
      try { localStorage.setItem('chart', view); } catch {}
    });
  }
  document.addEventListener('themechange', () => {
    refresh();
    bot.repaint();
  });
  choose(view);

  return {
    update(data) {
      overview = data;
      refresh();
    },
  };
})();
