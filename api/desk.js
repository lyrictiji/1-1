// Everything the student page reads and saves. Who you are comes only from the signed cookie, never from the request.
const crypto = require('crypto');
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
async function journal(id){
  const [flat] = await store.redis(['HGETALL', 'journal:' + id]), all = Object.entries(store.pairs(flat)).map(([k, v]) => [k, JSON.parse(v)]);
  const notes = all.filter(([k]) => k[0] === 'n').sort(([a], [b]) => a < b ? -1 : 1);
  return all.filter(([k]) => k[0] === 'e').sort(([a], [b]) => a < b ? 1 : -1).map(([k, e]) => ({id: k, when: e.when, text: e.text, pics: e.pics || [], coach: !!e.coach, trade: e.trade || null, notes: notes.filter(([, n]) => n.entry === k).map(([, n]) => ({text: n.text, pics: n.pics || []}))}));
}
const stamp = () => String(Date.now()).padStart(15, '0') + '-' + Math.random().toString(36).slice(2, 8);

// The page shrinks pictures before sending. Each is kept for an hour, then for good once it is part of a saved entry
async function savePicture(whose, data){
  if(!pictures.ok(data)) return {error: 'That picture couldn’t be used. Try a screenshot or a JPG or PNG.'};
  const id = crypto.randomBytes(12).toString('hex'), [count] = await store.redis(['INCR', 'pictures:' + whose + ':' + new Date().toISOString().slice(0, 10)]);
  if(count > 60) return {error: 'That’s a lot of pictures for one day. Try again tomorrow.'};
  await store.redis(['SET', pictures.key(whose, id), data, 'EX', 3600], ['EXPIRE', 'pictures:' + whose + ':' + new Date().toISOString().slice(0, 10), 172800]);
  return {picture: id};
}

async function act(me, coach, b){
  const at = Number.isSafeInteger(b.at) ? b.at : 0;
  const whose = coach ? String(b.student || '') : me.id;                                     // a student can only ever reach their own journal
  if(['read', 'write', 'edit', 'note', 'picture'].includes(b.do)){
    if(coach && !(await store.redis(['HEXISTS', 'students', whose]))[0]) return {error: 'That student isn’t here.'};
    if(b.do === 'picture') return savePicture(whose, b.data);
    if(b.do !== 'read'){
      const pics = Array.isArray(b.pics) ? [...new Set(b.pics)] : [];
      if(pics.length > 6 || pics.some(x => !pictures.ID.test(x))) return {error: 'Up to 6 pictures at a time.'};
      if(pics.length && (await store.redis(...pics.map(x => ['EXISTS', pictures.key(whose, x)]))).some(x => !x)) return {error: 'A picture didn’t finish uploading. Add it again.'};
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      let trade = null; if(b.trade && b.do !== 'note'){ trade = checkTrade(b.trade); if(typeof trade === 'string') return {error: trade}; }
      if((!text && !pics.length && !trade) || text.length > LONGEST) return {error: 'Write something or add a picture first, up to 5,000 characters.'};
      let entry = '';
      if(b.do === 'note'){ entry = String(b.entry || ''); if(!coach || !/^e:[\w-]+$/.test(entry) || !(await store.redis(['HEXISTS', 'journal:' + whose, entry]))[0]) return {error: 'That entry isn’t here.'}; }
      if(b.do === 'edit'){ // only whoever wrote it can change it
        const id = String(b.entry || ''), [raw] = /^e:[\w-]+$/.test(id) ? await store.redis(['HGET', 'journal:' + whose, id]) : [null], old = raw && JSON.parse(raw);
        if(!old || !!old.coach !== coach) return {error: 'That entry can’t be changed.'};
        if(!!old.trade !== !!trade) return {error: 'Fill in the trade first.'};
        const next = {when: old.when, text, ...(pics.length && {pics}), ...(old.coach && {coach: true}), ...(trade && {trade})}, gone = (old.pics || []).filter(x => !pics.includes(x));
        await store.redis(...pics.map(x => ['PERSIST', pictures.key(whose, x)]), ['HSET', 'journal:' + whose, id, JSON.stringify(next)], ...gone.map(x => ['DEL', pictures.key(whose, x)]));
        return {entries: await journal(whose)};
      }
      const box = 'journal:' + whose, [count] = await store.redis(['HLEN', box]); if(count >= MOST) return {error: 'This journal is full.'};
      const saved = {text, ...(pics.length && {pics})};
      await store.redis(...pics.map(x => ['PERSIST', pictures.key(whose, x)]),
        b.do === 'write' ? ['HSET', box, 'e:' + stamp(), JSON.stringify({when: Date.now(), ...saved, ...(coach && {coach: true}), ...(trade && {trade})})] : ['HSET', box, 'n:' + stamp(), JSON.stringify({entry, ...saved})]);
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
