// Checks the boxes of one trade before it is saved. Gives back a clean trade, or a sentence saying what to fix
const number = x => x === null || x === undefined ? null : typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e10 ? x : NaN;
const words = (x, most) => typeof x === 'string' ? [...x.replace(/\s+/g, ' ').trim()].slice(0, most).join('') : '';

// Only links to TradingView are kept, so a journal can't be used to send anyone somewhere else. '' for none, null for a bad one
function chart(x){
  let s = typeof x === 'string' ? x.trim() : ''; if(!s) return ''; if(!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try{ const u = new URL(s); if(s.length > 300 || u.username || u.password || u.port || !/^([a-z0-9-]+\.)*tradingview\.com$/.test(u.hostname)) return null; u.protocol = 'https:'; return u.href; } catch { return null; }
}

function trade(t){
  if(!t || typeof t !== 'object') return 'Fill in the trade first.';
  const open = t.status === 'open', out = {name: words(t.name, 80), date: words(t.date, 10), symbol: words(t.symbol, 20).toUpperCase(), type: t.type, status: open ? 'open' : 'closed',
    entry: number(t.entry), exit: open ? null : number(t.exit), size: number(t.size), pnl: open ? null : number(t.pnl)};
  const day = /^20\d\d-\d\d-\d\d$/.test(out.date) ? new Date(out.date + 'T12:00:00Z') : NaN;
  if(isNaN(day) || day.toISOString().slice(0, 10) !== out.date) return 'Pick the date of the trade.';
  if(+day > Date.now() + 36*36e5) return 'That date is in the future. Check the year.';     // a day of room for other time zones
  if(!out.symbol) return 'Add the symbol you traded.';
  if(!['long', 'short'].includes(out.type)) return 'Pick long or short.';
  if([out.entry, out.exit, out.size, out.pnl].some(Number.isNaN)) return 'Use numbers for prices, size and profit or loss.';
  if(!open && out.pnl === null) return 'Add how much you made or lost.';
  const link = chart(t.link); if(link === null) return 'Use a link from tradingview.com, or leave that box empty.';
  return {...out, ...(link && {link})};
}
module.exports = trade;
