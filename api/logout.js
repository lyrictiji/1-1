const s = require('./_lib/session');
module.exports = (req, res) => s.go(res, s.HOME, [s.setCookie('student', '', 0)]);
