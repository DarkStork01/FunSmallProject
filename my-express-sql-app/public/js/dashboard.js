// Fills the dashboard from /api/overview and refreshes it every 5 seconds.
(() => {
  const REFRESH_MS = 5000;
  const STATES = { stopped: 'Stopped', stopping: 'Stopping', error: 'Stopped by an error' };
  const $ = (id) => document.getElementById(id);

  const money = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const price = (n) => n.toLocaleString('en-US', { maximumSignificantDigits: 8 });
  const isZero = (n) => money(Math.abs(n)) === '0.00';
  const signed = (n) => (isZero(n) ? '' : n > 0 ? '+' : '\u2212') + money(Math.abs(n));
  const tone = (n) => (isZero(n) ? '' : n > 0 ? 'up' : 'down');
  const when = (iso) => timeFormat.format(new Date(iso));

  function make(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function profitInto(el, value) {
    el.textContent = signed(value);
    el.className = tone(value);
  }

  // columns: [heading, value(trade), isNumber, className(trade)]
  function table(target, rows, columns, emptyText) {
    if (rows.length === 0) return target.replaceChildren(make('p', say(emptyText), 'empty'));
    const head = make('tr');
    for (const [heading, , isNumber] of columns) head.append(make('th', say(heading), isNumber ? 'num' : ''));
    const body = make('tbody');
    for (const row of rows) {
      const tr = make('tr');
      for (const [, value, isNumber, className] of columns) {
        tr.append(make('td', value(row), `${isNumber ? 'num' : ''} ${className ? className(row) : ''}`.trim()));
      }
      body.append(tr);
    }
    const thead = make('thead');
    thead.append(head);
    const el = make('table');
    el.append(thead, body);
    target.replaceChildren(el);
  }

  const symbol = ['Symbol', (t) => t.symbol];
  const side = ['Side', (t) => (t.side === 'long' ? say('Long') : say('Short'))];
  const profit = ['Profit', (t) => signed(t.pnl), true, (t) => tone(t.pnl)];

  function render(data) {
    const { settings, currency, bot, balance, stats, open } = data;

    $('context').textContent = `${say('{mode} trading', { mode: data.modeName })} · ${settings.symbol} · ${settings.timeframe}`;
    $('bot-status').textContent = bot.state === 'running' ? say('Running since {time}', { time: when(bot.startedAt) }) : say(STATES[bot.state]);
    $('bot-status').className = `status ${bot.state}`;
    $('bot-note').textContent = bot.note || '';
    $('problem').hidden = !bot.error;
    $('problem').textContent = bot.error || '';

    $('balance').textContent = balance === null ? '–' : money(balance);
    $('balance-note').textContent = balance === null ? say('Not reported yet') : currency;
    profitInto($('total'), stats.total);
    $('total-note').textContent = `${currency}, ${say('{n} {n|closed trade|closed trades}', { n: stats.closed })}`;
    profitInto($('today'), stats.today);
    $('win-rate').textContent = stats.closed ? `${Math.round((stats.wins / stats.closed) * 100)}%` : '–';
    $('win-note').textContent = stats.closed ? say('{wins} of {closed} won', stats) : say('No closed trades yet');
    profitInto($('open-profit'), open.reduce((sum, t) => sum + t.pnl, 0));
    $('open-note').textContent = say('{n} {n|open trade|open trades}', { n: open.length });

    table($('open-trades'), open, [
      symbol, side,
      ['Quantity', (t) => price(t.quantity), true],
      ['Entry', (t) => price(t.entry_price), true],
      ['Current', (t) => price(t.current_price), true],
      ['Stop loss', (t) => (t.stop_loss ? price(t.stop_loss) : '–'), true],
      ['Take profit', (t) => (t.take_profit ? price(t.take_profit) : '–'), true],
      profit,
      ['Opened', (t) => when(t.opened_at)],
    ], 'No open trades.');

    table($('recent-trades'), data.recent, [
      symbol, side, profit, ['Closed', (t) => when(t.closed_at)],
    ], 'No closed trades yet.');

    $('bot-log').replaceChildren(
      ...(data.logs.length
        ? data.logs.map((l) => {
            const li = make('li', undefined, l.level);
            li.append(make('time', when(l.time)), ' ', make('span', l.message));
            return li;
          })
        : [make('li', say('Nothing logged yet.'), 'empty')])
    );

    $('overview').hidden = false;
    chart.update(data.curve, currency);
    priceCharts.update(data);
  }

  /* ---------- Profit chart ---------- */

  const chart = (() => {
    const box = $('chart');
    const HEIGHT = 260;
    const PAD = { top: 12, right: 12, bottom: 26, left: 64 };
    let points = [];
    let currency = '';
    let drawn = '';

    const svgEl = (tag, attrs) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
      return el;
    };

    // Round gridline values such as 0, 50, 100.
    function ticks(min, max) {
      const rough = (max - min) / 4;
      const power = 10 ** Math.floor(Math.log10(rough));
      const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough);
      const list = [];
      for (let i = Math.floor(min / step); i <= Math.ceil(max / step); i++) list.push(i * step);
      return list;
    }

    function draw() {
      const width = box.clientWidth;
      if (!width) return;
      if (points.length < 2) {
        box.replaceChildren(make('p', say('The chart appears after two closed trades.'), 'empty'));
        return;
      }

      const times = points.map((p) => Date.parse(p.time));
      const totals = points.map((p) => p.total);
      let low = Math.min(0, ...totals);
      let high = Math.max(0, ...totals);
      if (low === high) high = 1;
      const grid = ticks(low, high);
      low = grid[0];
      high = grid[grid.length - 1];

      const first = times[0];
      const span = times[times.length - 1] - first || 1;
      const right = width - PAD.right;
      const bottom = HEIGHT - PAD.bottom;
      const x = (t) => PAD.left + ((t - first) / span) * (right - PAD.left);
      const y = (v) => bottom - ((v - low) / (high - low)) * (bottom - PAD.top);

      const svg = svgEl('svg', {
        width, height: HEIGHT, role: 'img', tabindex: 0,
        'aria-label': say('Total profit over time, now {total}. Use the arrow keys to read values.', { total: `${signed(totals[totals.length - 1])} ${currency}` }),
      });

      const digits = Math.max(0, -Math.floor(Math.log10(grid[1] - grid[0])));
      for (const value of grid) {
        svg.append(svgEl('line', { x1: PAD.left, x2: right, y1: y(value), y2: y(value), class: 'grid-line' }));
        const label = svgEl('text', { x: PAD.left - 8, y: y(value) + 4, 'text-anchor': 'end' });
        label.textContent = value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
        svg.append(label);
      }

      const sameDay = new Date(first).toDateString() === new Date(times[times.length - 1]).toDateString();
      const axisFormat = new Intl.DateTimeFormat(dateLocale, sameDay ? { timeStyle: 'short' } : { month: 'short', day: 'numeric' });
      for (const [t, anchor] of [[first, 'start'], [first + span, 'end']]) {
        const label = svgEl('text', { x: x(t), y: HEIGHT - 6, 'text-anchor': anchor });
        label.textContent = axisFormat.format(t);
        svg.append(label);
      }

      const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(times[i]).toFixed(1)},${y(p.total).toFixed(1)}`).join('');
      svg.append(svgEl('path', { d: `${path}L${right},${y(0)}L${PAD.left},${y(0)}Z`, class: 'area' }));
      svg.append(svgEl('path', { d: path, class: 'line' }));

      const guide = svgEl('line', { y1: PAD.top, y2: bottom, class: 'guide' });
      const dot = svgEl('circle', { r: 4.5, class: 'dot' });
      const tip = make('div', undefined, 'tip');
      const tipValue = make('strong');
      const tipTime = make('span');
      tip.append(tipValue, tipTime);
      svg.append(guide, dot);

      let selected = points.length - 1;
      function show(i) {
        selected = i;
        const px = x(times[i]);
        const py = y(totals[i]);
        guide.setAttribute('x1', px);
        guide.setAttribute('x2', px);
        dot.setAttribute('cx', px);
        dot.setAttribute('cy', py);
        tipValue.textContent = `${signed(totals[i])} ${currency}`;
        tipTime.textContent = when(points[i].time);
        box.classList.add('reading');
        const left = px + 12 + tip.offsetWidth > width ? px - 12 - tip.offsetWidth : px + 12;
        tip.style.left = `${Math.max(0, left)}px`;
        tip.style.top = `${Math.min(Math.max(py - 24, 0), HEIGHT - tip.offsetHeight)}px`;
      }
      const hide = () => box.classList.remove('reading');

      svg.addEventListener('pointermove', (event) => {
        const px = event.clientX - svg.getBoundingClientRect().left;
        let nearest = 0;
        times.forEach((t, i) => {
          if (Math.abs(x(t) - px) < Math.abs(x(times[nearest]) - px)) nearest = i;
        });
        show(nearest);
      });
      svg.addEventListener('pointerleave', hide);
      svg.addEventListener('focus', () => show(selected));
      svg.addEventListener('blur', hide);
      svg.addEventListener('keydown', (event) => {
        const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!move) return;
        event.preventDefault();
        show(Math.min(Math.max(selected + move, 0), points.length - 1));
      });

      hide();
      box.replaceChildren(svg, tip);
    }

    let lastWidth = 0;
    new ResizeObserver(() => {
      if (box.clientWidth !== lastWidth) {
        lastWidth = box.clientWidth;
        draw();
      }
    }).observe(box);

    return {
      update(newPoints, newCurrency) {
        const key = JSON.stringify([newPoints, newCurrency]);
        if (key === drawn) return; // unchanged: keep the tooltip the reader is looking at
        drawn = key;
        points = newPoints;
        currency = newCurrency;
        draw();
      },
    };
  })();

  /* ---------- Refresh ---------- */

  async function refresh() {
    try {
      const response = await fetch('/api/overview');
      if (response.status === 401) {
        location.href = '/login';
        return;
      }
      if (!response.ok) throw new Error(`Server answered ${response.status}`);
      render(await response.json());
    } catch (err) {
      console.error(err);
      $('problem').hidden = false;
      $('problem').textContent = say('Cannot reach the server, so these numbers may be out of date. Trying again.');
    }
    setTimeout(refresh, REFRESH_MS);
  }
  refresh();
})();
