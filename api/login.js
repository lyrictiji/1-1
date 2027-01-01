// Step 1: send the student to Discord to approve the sign in.
const crypto = require('crypto');
const s = require('./_lib/session');
const pages = require('./_lib/pages');

module.exports = (req, res) => {
  if(!s.ready()) res.setHeader('X-Setup', s.secret() ? 'secret too short' : 'secret missing');   // says what to fix, never the value
  if(!s.ready()) return s.html(res, 503, pages.message('Almost ready.', 'Student sign in isn’t switched on yet. Check back soon.'));
  const state = crypto.randomBytes(24).toString('base64url');
  const to = new URL('https://discord.com/oauth2/authorize');
  to.search = new URLSearchParams({
    client_id: s.APP, response_type: 'code', redirect_uri: s.SITE + '/api/callback',
    scope: 'identify guilds.members.read', state,
    // Returning students go straight through; ?switch shows Discord's screen again so they can change account
    prompt: new URL(req.url, s.SITE).searchParams.has('switch') ? 'consent' : 'none',
  });
  s.go(res, to.href, [s.setCookie('state', s.seal('state', {state}, 600), 600)]);
};
