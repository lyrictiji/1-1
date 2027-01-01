// Posts to Diego's private Discord channel. Discord shows <t:...> in the reader's own time zone.
const {COACH} = require('./session');
const plain = t => String(t).replace(/[\\*_~`|>#@<:\[\]()]/g, '').slice(0, 40) || 'A student';
const time = ms => `<t:${Math.floor(ms/1000)}:F>`;

// Forgiving about quotes, spaces or a missing https:// around the pasted link
const link = () => { const m = (process.env.DISCORD_WEBHOOK_URL || '').replace(/\s+/g, '').match(/(?:\w+\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+/i); return m ? 'https://' + m[0] : ''; };
// Names the kind of value that was saved instead, never the value
const kind = v => /discord(app)?\.com\/channels/i.test(v) ? 'a channel link' : /discord\.gg|\/invite\//i.test(v) ? 'an invite link' : /webhooks/i.test(v) ? 'part of a webhook link' : /discord\.com\/developers/i.test(v) ? 'a developer page link' : /vercel/i.test(v) ? 'a vercel link' : /^https?:/i.test(v) ? 'some other link' : /^\d+$/.test(v) ? 'only a number' : /^[\w-]{60,}$/.test(v) ? 'a long code with no link' : /^[\w-]+$/.test(v) ? 'a short code or word' : 'something else';
// Asks Discord whether the saved link is good, without posting anything
const check = async () => !process.env.DISCORD_WEBHOOK_URL ? 'missing' : !link() ? 'not a webhook link: ' + kind(process.env.DISCORD_WEBHOOK_URL.trim()) : fetch(link(), {signal: AbortSignal.timeout(5000)}).then(r => r.ok ? 'works' : 'refused ' + r.status, () => 'not answering');

module.exports = async (what, name, at, old) => {
  const to = link(); if(!to) return false;
  const line = {booked: `**New call booked:** ${plain(name)}, ${time(at)}`, moved: `**Call moved:** ${plain(name)}, now ${time(at)} (was ${old ? time(old) : 'earlier'})`, cancelled: `**Call cancelled:** ${plain(name)}, ${time(at)}`}[what];
  try{
    const r = await fetch(to, {method: 'POST', headers: {'Content-Type': 'application/json'}, signal: AbortSignal.timeout(5000), body: JSON.stringify({content: `<@${COACH()}> ${line}`, allowed_mentions: {users: [COACH()]}})});
    if(!r.ok) console.error('Discord message', r.status); return r.ok;
  } catch(e){ console.error('Discord message failed', e.name); return false; }
};
module.exports.check = check;
