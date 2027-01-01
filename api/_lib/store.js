// Saved data: a Redis database, reached over HTTPS. Vercel fills in these settings when the database is connected.
// Vercel can put a prefix in front of these names, so match on how they end
const setting = (...ends) => { for(const end of ends) for(const k in process.env) if(k.endsWith(end) && process.env[k]) return process.env[k]; return ''; };
const URL_ = () => setting('KV_REST_API_URL', 'REDIS_REST_URL');
const TOKEN = () => setting('KV_REST_API_TOKEN', 'REDIS_REST_TOKEN');
const ready = () => !!(URL_() && TOKEN());

async function redis(...commands){
  const r = await fetch(URL_() + '/pipeline', {method: 'POST', headers: {Authorization: 'Bearer ' + TOKEN()}, body: JSON.stringify(commands), signal: AbortSignal.timeout(8000)});
  if(!r.ok) throw new Error('store ' + r.status);
  return (await r.json()).map(x => { if(x.error) throw new Error('store: ' + x.error); return x.result; });
}
const pairs = flat => { const o = {}; for(let i = 0; i < (flat || []).length; i += 2) o[flat[i]] = flat[i+1]; return o; };

// Each of these runs as one step in the database, so two people pressing at the same moment can't both get a time
const BOOK = `if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 1 then return {0, ''} end
local old = redis.call('HGET', KEYS[2], ARGV[2]) or ''
if old ~= '' then redis.call('HDEL', KEYS[1], old) end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[3])
redis.call('HSET', KEYS[2], ARGV[2], ARGV[1])
return {1, old}`;
const CANCEL = `local who = redis.call('HGET', KEYS[1], ARGV[1])
if not who or (ARGV[3] ~= '' and who ~= ARGV[3]) then return '' end
redis.call('HDEL', KEYS[1], ARGV[1])
redis.call('HDEL', KEYS[2], who .. '|' .. ARGV[2])
return who`;
const book = async (at, week, id) => { const [[ok, old]] = await redis(['EVAL', BOOK, 2, 'calls', 'weeks', String(at), id + '|' + week, id]); return {ok: ok === 1, old: old ? +old : 0}; };
const cancel = async (at, week, onlyId = '') => (await redis(['EVAL', CANCEL, 2, 'calls', 'weeks', String(at), String(week), onlyId]))[0];

module.exports = {ready, redis, pairs, book, cancel};
