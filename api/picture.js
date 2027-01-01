// One journal picture. A student can only open their own; Diego can open any.
const s = require('./_lib/session');
const store = require('./_lib/store');
const pictures = require('./_lib/pictures');

module.exports = async (req, res) => {
  const none = status => { res.statusCode = status; res.setHeader('Cache-Control', 'no-store'); res.end(); };
  const me = s.ready() && s.open('student', s.readCookie(req, 'student')); if(!me || !store.ready()) return none(401);
  const q = new URL(req.url, s.SITE).searchParams, id = q.get('id') || '', coach = me.id === s.COACH() && !!s.COACH();
  const whose = coach ? q.get('student') || '' : me.id; if(!pictures.ID.test(id) || !/^\d+$/.test(whose)) return none(404);
  try{
    const [data] = await store.redis(['GET', pictures.key(whose, id)]); if(!data) return none(404);
    res.statusCode = 200; res.setHeader('Content-Type', 'image/jpeg'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', 'private, max-age=86400'); res.setHeader('Vary', 'Cookie');
    res.end(Buffer.from(data, 'base64'));
  } catch(e){ console.error('picture', e.message); none(500); }
};
