// Small helpers for showing and exporting values.
const money = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Text for a spreadsheet cell. The leading ' stops Excel running text that starts like a formula.
function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

module.exports = {
  modes: { paper: 'Paper', demo: 'MT5 demo', live: 'Live' },
  money,

  // +12.50 / −3.00 / 0.00
  signed(n) {
    const text = money(Math.abs(n));
    if (text === '0.00') return text;
    return (n > 0 ? '+' : '\u2212') + text;
  },
  tone: (n) => (money(Math.abs(n)) === '0.00' ? '' : n > 0 ? 'up' : 'down'),
  price: (n) => Number(n).toLocaleString('en-US', { maximumSignificantDigits: 8 }),

  // Gives a calculated price as many digits as the current one, and at least five.
  roundLike(value, price) {
    const digits = String(price).replace(/e.*$/, '').replace('.', '').replace(/^0+/, '').length;
    return Number(value.toPrecision(Math.max(5, digits)));
  },

  sendCsv(res, filename, columns, rows) {
    const lines = [columns, ...rows.map((row) => columns.map((c) => row[c]))];
    res.attachment(filename).type('text/csv');
    res.send('\uFEFF' + lines.map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n');
  },
};
