// Checks the boxes of one trade before it is saved. Gives back a clean trade, or a sentence saying what to fix
const number = x => x === null || x === undefined ? null : typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e10 ? x : NaN;
const words = (x, most) => typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, most) : '';

function trade(t){
  if(!t || typeof t !== 'object') return 'Fill in the trade first.';
  const open = t.status === 'open', out = {name: words(t.name, 80), date: words(t.date, 10), symbol: words(t.symbol, 20).toUpperCase(), type: t.type, status: open ? 'open' : 'closed',
    entry: number(t.entry), exit: open ? null : number(t.exit), size: number(t.size), pnl: open ? null : number(t.pnl)};
  const day = /^20\d\d-\d\d-\d\d$/.test(out.date) ? new Date(out.date + 'T12:00:00Z') : NaN;
  if(isNaN(day) || day.toISOString().slice(0, 10) !== out.date) return 'Pick the date of the trade.';
  if(!out.symbol) return 'Add the symbol you traded.';
  if(!['long', 'short'].includes(out.type)) return 'Pick long or short.';
  if([out.entry, out.exit, out.size, out.pnl].some(Number.isNaN)) return 'Use numbers for prices, size and profit or loss.';
  if(!open && out.pnl === null) return 'Add how much you made or lost.';
  return out;
}
module.exports = trade;
