// The trading rule: a moving average crossover, a well-known way to follow a trend.
// While EMA 9 is above EMA 21 the price tends to rise (hold a long trade), below it to fall (a short trade).
// It is an example to practise with, not one that earns: on the prices of 2026 it lost money after fees.
// To try your own idea, change read().

const FAST = 9;
const SLOW = 21;

const CANDLES = 300; // how many candles read() should get
const WARM_UP = 100; // the first averages are still settling, so crossovers there are not trusted

function ema(values, length) {
  const weight = 2 / (length + 1);
  let average = values[0];
  return values.map((value) => (average += (value - average) * weight));
}

// candles: finished candles only, oldest first. One that is still moving would give false signals.
// Returns trend: 'long', 'short', or null when there are too few candles to tell
//         since: time of the candle where the trend began, or null when that is too long ago to see
//         lines: the averages, one value per candle, for the chart
function read(candles) {
  if (candles.length <= WARM_UP) return { trend: null, since: null, lines: [] };

  const closes = candles.map((candle) => candle.close);
  const fast = ema(closes, FAST);
  const slow = ema(closes, SLOW);
  const isUp = (i) => fast[i] > slow[i];

  const last = candles.length - 1;
  let first = last;
  while (first > WARM_UP && isUp(first - 1) === isUp(last)) first--;

  return {
    trend: isUp(last) ? 'long' : 'short',
    since: first > WARM_UP ? candles[first].time : null,
    lines: [{ name: `EMA ${FAST}`, values: fast }, { name: `EMA ${SLOW}`, values: slow }],
  };
}

module.exports = { read, CANDLES };
