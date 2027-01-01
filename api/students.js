// The private page. It is only ever sent to someone with a valid sign in.
const s = require('./_lib/session');
const pages = require('./_lib/pages');

// JOURNAL_LINKS in Vercel's settings: {"<Discord user ID>": "https://..."} so each student only ever receives their own link
function journalFor(id){
  try{ const all = JSON.parse(process.env.JOURNAL_LINKS || '{}'); return Object.hasOwn(all, id) ? all[id] : ''; }
  catch { console.error('JOURNAL_LINKS is not valid JSON'); return ''; }
}
module.exports = (req, res) => {
  const student = s.ready() && s.open('student', s.readCookie(req, 'student'));
  if(!student) return s.go(res, '/api/login');
  s.html(res, 200, pages.student(student, {journal: journalFor(student.id), call: process.env.CALL_LINK || ''}));
};
