// Posts to Diego's private Discord channel. Discord shows <t:...> in the reader's own time zone.
const {COACH} = require('./session');
const plain = t => String(t).replace(/[\\*_~`|>#@<:\[\]()]/g, '').slice(0, 40) || 'A student';
const time = ms => `<t:${Math.floor(ms/1000)}:F>`;

const link = () => { const to = (process.env.DISCORD_WEBHOOK_URL || '').trim(); return /^https:\/\/(\w+\.)?discord(app)?\.com\/api\/webhooks\//.test(to) ? to : ''; };
// Asks Discord whether the saved link is good, without posting anything
const check = async () => !process.env.DISCORD_WEBHOOK_URL ? 'missing' : !link() ? 'not a webhook link' : fetch(link(), {signal: AbortSignal.timeout(5000)}).then(r => r.ok ? 'works' : 'refused ' + r.status, () => 'not answering');

module.exports = async (what, name, at, old) => {
  const to = link(); if(!to) return false;
  const line = {booked: `**New call booked:** ${plain(name)}, ${time(at)}`, moved: `**Call moved:** ${plain(name)}, now ${time(at)} (was ${old ? time(old) : 'earlier'})`, cancelled: `**Call cancelled:** ${plain(name)}, ${time(at)}`}[what];
  try{
    const r = await fetch(to, {method: 'POST', headers: {'Content-Type': 'application/json'}, signal: AbortSignal.timeout(5000), body: JSON.stringify({content: `<@${COACH()}> ${line}`, allowed_mentions: {users: [COACH()]}})});
    if(!r.ok) console.error('Discord message', r.status); return r.ok;
  } catch(e){ console.error('Discord message failed', e.name); return false; }
};
module.exports.check = check;
