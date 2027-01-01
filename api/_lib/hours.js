// Turns Diego's weekly hours into real times. Everything is Mountain Time (he is in Colorado), so it holds through clock changes.
const MIN = 6e4, DAY = 864e5;
const clocks = {};
const clock = tz => clocks[tz] ??= new Intl.DateTimeFormat('en-US', {timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'});

function local(ms, tz){
  const p = Object.fromEntries(clock(tz).formatToParts(ms).map(x => [x.type, +x.value]));
  const noon = Date.UTC(p.year, p.month-1, p.day), wd = new Date(noon).getUTCDay();
  return {day: noon, minute: p.hour*60 + p.minute, wd, week: noon - ((wd+6)%7)*DAY};      // a week starts on Monday
}
function instant(day, minute, tz){                                                          // null for a time the clocks skip
  const want = day + minute*MIN; let ms = want;
  for(let i = 0; i < 3; i++){ const l = local(ms, tz); ms += want - (l.day + l.minute*MIN); }
  const l = local(ms, tz); return l.day === day && l.minute === minute ? ms : null;
}

const NOTICE = 2*60*MIN, AHEAD = 28, FIRST = 6*60, LAST = 23*60;
const spot = (wd, minute) => wd + '@' + minute;
// Starting hours until he changes them: 9 AM to 9 PM every day, except the times he said he is unavailable (0 is Sunday)
const AWAY = {0: [12*60, 15*60], 2: [16*60, 21*60], 6: [10*60, 12*60]};
const usual = {};
for(let wd = 0; wd < 7; wd++) for(let m = 9*60; m < 21*60; m += 30) if(!(AWAY[wd] && m >= AWAY[wd][0] && m < AWAY[wd][1])) usual[spot(wd, m)] = true;
const fresh = {tz: 'America/Denver', length: 60, weekly: usual, once: {}};

// Every time in the next four weeks, with whether it is open. "calls" are the booked times
function times(h, calls, now = Date.now()){
  const today = local(now, h.tz).day, out = [], booked = Object.keys(calls).map(Number);
  for(let n = 0; n < AHEAD; n++){
    const day = today + n*DAY, wd = new Date(day).getUTCDay();
    for(let m = FIRST; m < LAST; m += h.length){
      const at = instant(day, m, h.tz);
      if(at === null || at < now + NOTICE || calls[at]) continue;
      if(booked.some(b => Math.abs(b - at) < h.length*MIN)) continue;                         // would run into a booked call
      out.push({at, week: day - ((wd+6)%7)*DAY, open: h.once[at] ?? !!h.weekly[spot(wd, m)]});
    }
  }
  return out;
}
module.exports = {MIN, local, instant, times, fresh, spot};
