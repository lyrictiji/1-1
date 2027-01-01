// Posts to Diego's private Discord channel. Discord shows <t:...> in the reader's own time zone.
const {COACH} = require('./session');
const plain = t => String(t).replace(/[\\*_~`|>#@<:\[\]()]/g, '').slice(0, 40) || 'A student';
const time = ms => `<t:${Math.floor(ms/1000)}:F>`;

module.exports = async (what, name, at, old) => {
  const to = process.env.DISCORD_WEBHOOK_URL || ''; if(!/^https:\/\/(\w+\.)?discord(app)?\.com\/api\/webhooks\//.test(to)) return false;
  const line = {booked: `**New call booked:** ${plain(name)}, ${time(at)}`, moved: `**Call moved:** ${plain(name)}, now ${time(at)} (was ${old ? time(old) : 'earlier'})`, cancelled: `**Call cancelled:** ${plain(name)}, ${time(at)}`}[what];
  try{
    const r = await fetch(to, {method: 'POST', headers: {'Content-Type': 'application/json'}, signal: AbortSignal.timeout(5000), body: JSON.stringify({content: `<@${COACH()}> ${line}`, allowed_mentions: {users: [COACH()]}})});
    if(!r.ok) console.error('Discord message', r.status); return r.ok;
  } catch(e){ console.error('Discord message failed', e.name); return false; }
};
