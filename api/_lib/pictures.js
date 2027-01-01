// Journal pictures: small JPEGs, kept as base64 text beside the journals
const ID = /^[0-9a-f]{24}$/;
const key = (student, id) => `picture:${student}:${id}`;
const ok = data => typeof data === 'string' && data.length < 700000 && data.startsWith('/9j/') && /^[A-Za-z0-9+/]+={0,2}$/.test(data);
module.exports = {ID, key, ok};
