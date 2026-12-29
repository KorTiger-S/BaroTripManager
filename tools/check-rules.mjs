// 데이터베이스 규칙 확인(계정 목록 users/). Firebase 에뮬레이터를 켠 뒤 실행한다.
//   npx firebase-tools emulators:start --only database --project demo-baro
//   node tools/check-rules.mjs
// 에뮬레이터는 서명 없는 JWT를 받는다.
const ns = 'demo-baro-default-rtdb';
const base = 'http://127.0.0.1:9000';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (uid) => `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, aud: 'demo-baro', iss: 'https://securetoken.google.com/demo-baro', auth_time: Math.floor(Date.now() / 1000) })}.c2ln`;
const req = async (method, path, body, uid) => {
  const url = `${base}${path}.json?ns=${ns}${uid ? `&auth=${jwt(uid)}` : ''}`;
  const res = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return res.status;
};
const rules = (await import('node:fs')).readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8');
console.log('load rules', (await fetch(`${base}/.settings/rules.json?ns=${ns}`, { method: 'PUT', body: rules, headers: { Authorization: 'Bearer owner' } })).status);
const room = 'r'.repeat(24);
const trip = { title: '도쿄', start: '2027-02-26', days: 4, at: 5, country: 'JP', place: '도쿄', done: 1, total: 3 };
const cases = [
  ['A writes own trip', 'PUT', `/users/alice/trips/${room}`, trip, 'alice', 200],
  ['A reads own list', 'GET', '/users/alice/trips', undefined, 'alice', 200],
  ['A writes profile', 'PUT', '/users/alice/profile', { name: 'Alice', photo: 'https://lh3.googleusercontent.com/a' }, 'alice', 200],
  ['B reads A', 'GET', '/users/alice', undefined, 'bob', 401],
  ['B writes A', 'PUT', `/users/alice/trips/${room}`, trip, 'bob', 401],
  ['no login reads A', 'GET', '/users/alice', undefined, null, 401],
  ['extra field rejected', 'PUT', `/users/alice/trips/${room}`, { ...trip, secret: 1 }, 'alice', 401],
  ['short id rejected', 'PUT', '/users/alice/trips/short', trip, 'alice', 401],
  ['missing title rejected', 'PUT', `/users/alice/trips/${room}`, { start: '2027-01-01', days: 2, at: 1 }, 'alice', 401],
  ['bad date rejected', 'PUT', `/users/alice/trips/${room}`, { ...trip, start: '2027/01/01' }, 'alice', 401],
  ['other node rejected', 'PUT', '/users/alice/notes', { a: 1 }, 'alice', 401],
  ['A deletes trip', 'DELETE', `/users/alice/trips/${room}`, undefined, 'alice', 200],
  ['A deletes self', 'DELETE', '/users/alice', undefined, 'alice', 200],
  ['root read denied', 'GET', '/users', undefined, 'alice', 401],
  ['trips still link-readable', 'GET', `/trips/${room}`, undefined, null, 200],
];
let bad = 0;
for (const [name, m, path, body, uid, want] of cases) {
  const got = await req(m, path, body, uid);
  if (got !== want) bad++;
  console.log(got === want ? 'ok  ' : 'FAIL', name, got);
}
console.log(bad ? `${bad} failed` : 'all passed');
