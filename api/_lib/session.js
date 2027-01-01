// Shared helpers for the student sign in. Files in a folder that starts with "_" are not web addresses.
const crypto = require('crypto');

const SITE = (process.env.SITE_URL || 'https://1-1-arete17.vercel.app').replace(/\/+$/, '');
const HOME = 'https://areteproject.xyz/';
const SIGNED_IN_FOR = 24 * 60 * 60;          // seconds; after a day Discord is asked again, so a removed student loses access

// These three are public numbers, not passwords. The one secret, DISCORD_CLIENT_SECRET, lives only in Vercel's settings.
const APP = process.env.DISCORD_CLIENT_ID || '1588428580122009663';
const SERVER = process.env.DISCORD_SERVER_ID || '1533138785846562826';
const STUDENT_ROLE = process.env.DISCORD_STUDENT_ROLE_ID || '1539095014590783568';
// Diego's own Discord user number. Whoever signs in with it sees every journal and sets the hours
const COACH = () => process.env.DISCORD_COACH_ID || '1248776953884835891';
const secret = () => (process.env.DISCORD_CLIENT_SECRET || '').trim();
const ready = () => secret().length >= 24;

// Cookies are signed with a key made from that secret, so a new secret signs everyone out
const key = () => crypto.createHmac('sha256', secret()).update('arete student cookies').digest();
const sign = text => crypto.createHmac('sha256', key()).update(text).digest('base64url');

// "purpose" keeps a token made for one cookie from being accepted as another
function seal(purpose, data, seconds){
  const body = Buffer.from(JSON.stringify({...data, exp: Date.now() + seconds*1000})).toString('base64url');
  return body + '.' + sign(purpose + '.' + body);
}
function open(purpose, token){
  const [body, mac, extra] = String(token || '').split('.');
  if(!body || !mac || extra !== undefined) return null;
  const want = Buffer.from(sign(purpose + '.' + body)), got = Buffer.from(mac);
  if(want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try{ const data = JSON.parse(Buffer.from(body, 'base64url')); return data.exp > Date.now() ? data : null; } catch { return null; }
}

function cookie(req, name){
  for(const part of (req.headers.cookie || '').split(';')){
    const i = part.indexOf('='); if(i > 0 && part.slice(0, i).trim() === name) return part.slice(i+1).trim();
  }
  return '';
}
const setCookie = (name, value, seconds) => `__Host-${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
const readCookie = (req, name) => cookie(req, '__Host-' + name);

function go(res, to, cookies = []){
  res.statusCode = 302; res.setHeader('Location', to); res.setHeader('Cache-Control', 'no-store');
  if(cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end();
}
function html(res, status, page, cookies = []){
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Robots-Tag', 'noindex');
  if(cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end(page);
}
module.exports = {COACH, APP, SERVER, STUDENT_ROLE, secret, SITE, HOME, SIGNED_IN_FOR, ready, seal, open, setCookie, readCookie, go, html};
