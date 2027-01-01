// The private pages. They are only ever sent to someone with a valid sign in.
const s = require('./_lib/session');
const pages = require('./_lib/pages');

module.exports = (req, res) => {
  const student = s.ready() && s.open('student', s.readCookie(req, 'student'));
  if(!student) return s.go(res, '/api/login');
  const u = new URL(req.url, s.SITE), page = (req.query && req.query.page) || u.searchParams.get('page') || u.pathname.split('/')[2];
  s.html(res, 200, pages.student(student, ['journal', 'calls'].includes(page) ? page : 'home', student.id === s.COACH() && !!s.COACH()));
};
