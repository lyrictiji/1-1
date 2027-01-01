// Step 2: Discord sends the student back. Check they are in the server and hold the student role.
const s = require('./_lib/session');
const pages = require('./_lib/pages');
const store = require('./_lib/store');
const API = 'https://discord.com/api/v10';
const quick = () => AbortSignal.timeout(8000);

module.exports = async (req, res) => {
  const done = s.setCookie('state', '', 0);
  const tryAgain = why => s.html(res, 400, pages.message('That didn’t go through.', why, {label: 'Try again', href: '/api/login'}), [done]);
  if(!s.ready()) return s.go(res, '/api/login');

  const q = new URL(req.url, s.SITE).searchParams;
  const saved = s.open('state', s.readCookie(req, 'state'));
  if(!saved || saved.state !== q.get('state')) return tryAgain('The sign in took too long or was opened twice.');
  if(!q.get('code')) return tryAgain('Discord didn’t get your approval.');

  try{
    const token = await fetch(API + '/oauth2/token', {method: 'POST', signal: quick(), body: new URLSearchParams({
      grant_type: 'authorization_code', code: q.get('code'), redirect_uri: s.SITE + '/api/callback',
      client_id: s.APP, client_secret: s.secret(),
    })});
    if(!token.ok){ console.error('Discord token', token.status); return tryAgain('Discord couldn’t finish the sign in.'); }
    const {access_token} = await token.json();

    const answer = await fetch(`${API}/users/@me/guilds/${s.SERVER}/member`, {signal: quick(), headers: {Authorization: 'Bearer ' + access_token}});
    if(answer.status !== 404 && !answer.ok){ console.error('Discord member', answer.status); return tryAgain('Discord couldn’t be reached. Give it a minute.'); }
    const member = answer.ok ? await answer.json() : null;

    if(!member || !member.user || !((member.roles || []).includes(s.STUDENT_ROLE) || (s.COACH() && member.user.id === s.COACH()))){
      return s.html(res, 403, pages.message('This part is for students.', 'That Discord account doesn’t have the student role. If you’re a student, make sure you signed in with the right account, or message Diego.', {label: 'Use another account', href: '/api/login?switch'}), [done, s.setCookie('student', '', 0)]);
    }
    const u = member.user, name = member.nick || u.global_name || u.username;
    if(store.ready()) await store.redis(['HSET', 'students', u.id, String(name).slice(0, 40)]).catch(e => console.error('Could not save the name', e.message));
    const session = s.seal('student', {id: u.id, name: String(name).slice(0, 40), avatar: u.avatar || ''}, s.SIGNED_IN_FOR);
    s.go(res, '/students', [done, s.setCookie('student', session, s.SIGNED_IN_FOR)]);
  } catch(e){
    console.error('Sign in failed', e.name);
    tryAgain('Discord couldn’t be reached. Give it a minute.');
  }
};
