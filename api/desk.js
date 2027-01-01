// Everything the student page reads and saves. Who you are comes only from the signed cookie, never from the request.
const s = require('./_lib/session');
const store = require('./_lib/store');
const H = require('./_lib/hours');
const tell = require('./_lib/tell');
const pictures = require('./_lib/pictures');
const checkTrade = require('./_lib/trade');

const reply = (res, status, data) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'private, no-store'); res.end(JSON.stringify(data)); };
const LONGEST = 5000, MOST = 2000;

async function read(){
  const [h, calls, people] = await store.redis(['GET', 'hours'], ['HGETALL', 'calls'], ['HGETALL', 'students']);
  return {hours: {...H.fresh, ...JSON.parse(h || '{}')}, calls: store.pairs(calls), people: store.pairs(people)};
}
function state(me, coach, {hours, calls, people}){
  const now = Date.now(), name = id => people[id] || 'Student';
  const slots = H.times(hours, calls, now).filter(t => coach || t.open).map(t => ({at: t.at, week: t.week, state: t.open ? 'open' : 'closed'}));
  for(const [at, id] of Object.entries(calls)) if(+at > now) slots.push({at: +at, week: H.local(+at, hours.tz).week, state: coach ? 'booked' : id === me.id ? 'mine' : 'taken', ...(coach && {who: name(id)})});
  slots.sort((a, b) => a.at - b.at);
  return {coach, me: {id: me.id, name: me.name}, length: hours.length, slots,
    students: coach ? Object.entries(people).filter(([id]) => id !== me.id).map(([id, n]) => ({id, name: n})).sort((a, b) => a.name.localeCompare(b.name)) : []};
}
// Everything in one journal. A damaged line is skipped instead of taking the whole journal down
async function lines(id){
  const [flat] = await store.redis(['HGETALL', 'journal:' + id]);
  return Object.entries(store.pairs(flat)).flatMap(([k, v]) => { try{ const x = JSON.parse(v); return x && typeof x === 'object' ? [[k, x]] : []; } catch { console.error('journal line skipped', k); return []; } });
}
async function journal(id){
  const all = await lines(id);
  const notes = all.filter(([k]) => k[0] === 'n').sort(([a], [b]) => a < b ? -1 : 1);
  return all.filter(([k]) => k[0] === 'e').sort(([a], [b]) => a < b ? 1 : -1).map(([k, e]) => ({id: k, when: e.when, text: e.text || '', pics: e.pics || [], coach: !!e.coach, trade: e.trade || null, notes: notes.filter(([, n]) => n.entry === k).map(([, n]) => ({text: n.text, pics: n.pics || []}))}));
}
const stamp = once => String(Date.now()).padStart(15, '0') + '-' + (once || Math.random().toString(36).slice(2, 8));

// Takes out one entry with everything attached to it. A student can remove what they wrote, Diego can remove anything
async function removeEntry(whose, coach, id){
  const box = 'journal:' + whose, all = await lines(whose);
  const entry = id.startsWith('e:') && all.find(([k]) => k === id); if(!entry) return {entries: await journal(whose)};                // already gone
  if(entry[1].coach && !coach) return {error: 'Only Diego can delete that one.'};
  const gone = all.filter(([k, x]) => k === id || (k[0] === 'n' && x.entry === id)), kept = new Set(all.filter(x => !gone.includes(x)).flatMap(([, x]) => x.pics || []));
  const pics = [...new Set(gone.flatMap(([, x]) => x.pics || []))].filter(x => !kept.has(x));
  await store.redis(['HDEL', box, ...gone.map(([k]) => k)], ...pics.map(x => ['DEL', pictures.key(whose, x)]));
  return {entries: await journal(whose)};
}

async function act(me, coach, b){
  const at = Number.isSafeInteger(b.at) ? b.at : 0;
  const whose = coach ? String(b.student || '') : me.id;                                     // a student can only ever reach their own journal
  if(['read', 'write', 'edit', 'remove', 'note', 'picture'].includes(b.do)){
    if(coach && !(await store.redis(['HEXISTS', 'students', whose]))[0]) return {error: 'That student isn’t here.'};
    if(b.do === 'picture') return {error: 'Pictures are turned off. Save your trade without them.'};    // for pages opened before this change
    if(b.do === 'remove') return removeEntry(whose, coach, String(b.entry || ''));
    if(b.do !== 'read'){
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      let trade = null; if(b.trade && b.do !== 'note'){ trade = checkTrade(b.trade); if(typeof trade === 'string') return {error: trade}; }
      if((!text && !trade && b.do !== 'edit') || text.length > LONGEST) return {error: 'Write something first, up to 5,000 characters.'};
      let entry = '';
      if(b.do === 'note'){ entry = String(b.entry || ''); if(!coach || !/^e:[\w-]+$/.test(entry) || !(await store.redis(['HEXISTS', 'journal:' + whose, entry]))[0]) return {error: 'That entry isn’t here.'}; }
      if(b.do === 'edit'){ // only whoever wrote it can change it
        const id = String(b.entry || ''), [raw] = /^e:[\w-]+$/.test(id) ? await store.redis(['HGET', 'journal:' + whose, id]) : [null], old = raw && JSON.parse(raw);
        if(!old || !!old.coach !== coach) return {error: 'That entry can’t be changed.'};
        if(!!old.trade !== !!trade) return {error: 'Fill in the trade first.'};
        // no new pictures, but ones saved earlier stay until their owner takes them off
        const pics = (old.pics || []).filter(x => !Array.isArray(b.pics) || b.pics.includes(x)); if(!text && !trade && !pics.length) return {error: 'Write something first, up to 5,000 characters.'};
        const next = {when: old.when, text, ...(pics.length && {pics}), ...(old.coach && {coach: true}), ...(trade && {trade})}, gone = (old.pics || []).filter(x => !pics.includes(x));
        await store.redis(['HSET', 'journal:' + whose, id, JSON.stringify(next)], ...gone.map(x => ['DEL', pictures.key(whose, x)]));
        return {entries: await journal(whose)};
      }
      // Each form sends its own code, so trying again after a lost connection can't save the same thing twice
      const once = /^[a-z0-9]{12}$/.test(b.once) ? b.once : '', box = 'journal:' + whose, [keys] = await store.redis(['HKEYS', box]), count = keys.length, letter = b.do === 'write' ? 'e:' : 'n:';
      if(once && keys.some(k => k.startsWith(letter) && k.endsWith('-' + once))) return {entries: await journal(whose)};
      if(count >= MOST) return {error: 'This journal is full.'};
      await store.redis(b.do === 'write' ? ['HSET', box, 'e:' + stamp(once), JSON.stringify({when: Date.now(), text, ...(coach && {coach: true}), ...(trade && {trade})})] : ['HSET', box, 'n:' + stamp(once), JSON.stringify({entry, text})]);
    }
    return {entries: await journal(whose)};
  }

  let data = await read(); const {hours, calls, people} = data, fail = error => ({error, state: state(me, coach, data)});
  if(b.do === 'book'){
    const t = !coach && H.times(hours, calls).find(x => x.at === at && x.open); if(!t) return fail('That time was just taken. Pick another one.');
    const mine = Object.entries(calls).find(([x, id]) => id === me.id && H.local(+x, hours.tz).week === t.week); if(mine && +mine[0] <= Date.now()) return fail('You already had your call this week.');
    const done = await store.book(at, t.week, me.id); data = await read(); if(!done.ok) return fail('That time was just taken. Pick another one.');
    await tell(done.old ? 'moved' : 'booked', people[me.id] || me.name, at, done.old);
  } else if(b.do === 'cancel'){
    if(at <= Date.now() || !calls[at]) return fail('That call isn’t there anymore.');
    const who = await store.cancel(at, H.local(at, hours.tz).week, coach ? '' : me.id); data = await read(); if(!who) return fail('That call isn’t there anymore.');
    if(!coach) await tell('cancelled', people[me.id] || me.name, at);
  } else if(coach && ['open', 'close', 'length'].includes(b.do)){
    const next = structuredClone(hours);
    if(b.do === 'length'){ if(![30, 60].includes(b.length)) return fail('Calls are 30 minutes or 1 hour.'); next.length = b.length; }
    else {
      if(!H.times(next, calls).some(x => x.at === at)) return fail('That time can’t be changed.');
      const on = b.do === 'open', l = H.local(at, next.tz);
      if(b.every === true){ // an hour-long time covers both of its half hours
        const ks = [l.minute, ...(next.length === 60 ? [l.minute+30] : [])].map(m => H.spot(l.wd, m)); ks.forEach(k => { if(on) next.weekly[k] = true; else delete next.weekly[k]; });
        for(const x in next.once){ const o = H.local(+x, next.tz); if(ks.includes(H.spot(o.wd, o.minute))) delete next.once[x]; } }
      else next.once[at] = on;
    }
    for(const x in next.once) if(+x < Date.now()) delete next.once[x];
    await store.redis(['SET', 'hours', JSON.stringify(next)]); data = {...data, hours: next};
  } else return fail('That isn’t possible.');
  return {state: state(me, coach, data)};
}

module.exports = async (req, res) => {
  const me = s.ready() && s.open('student', s.readCookie(req, 'student'));
  if(!me) return reply(res, 401, {error: 'signin'});
  if(!store.ready()) return reply(res, 503, {error: 'Not set up yet.'});
  const coach = me.id === s.COACH() && !!s.COACH();
  try{
    if(req.method === 'GET') return reply(res, 200, state(me, coach, await read()));
    // Only this site's own page may save things
    if(req.method !== 'POST' || req.headers['x-arete'] !== '1' || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return reply(res, 403, {error: 'Not allowed.'});
    const body = req.body; if(!body || typeof body !== 'object') return reply(res, 400, {error: 'Nothing sent.'});
    reply(res, 200, await act(me, coach, body));
  } catch(e){ console.error('desk', e.message); reply(res, 500, {error: 'Something went wrong. Try again in a minute.'}); }
};
