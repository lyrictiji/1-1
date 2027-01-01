// Journal pictures. New ones are turned off; ones saved earlier are kept as base64 JPEGs beside the journals
const ID = /^[0-9a-f]{24}$/;
const key = (student, id) => `picture:${student}:${id}`;
module.exports = {ID, key};
