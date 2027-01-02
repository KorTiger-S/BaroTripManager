// 데이터베이스 규칙 확인. Firebase 에뮬레이터를 켠 뒤 실행한다.
//   npx firebase-tools emulators:start --only database --project demo-baro
//   node tools/check-rules.mjs
// 에뮬레이터는 서명을 검사하지 않으므로 아무 uid로 로그인한 것처럼 할 수 있다.
import { readFileSync } from 'node:fs';

const ns = 'demo-baro-default-rtdb';
const base = 'http://127.0.0.1:9000';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
const jwt = (uid) => `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, iat: now(), exp: now() + 3600, auth_time: now(), aud: 'demo-baro', iss: 'https://securetoken.google.com/demo-baro' })}.c2ln`;
async function req(method, path, body, uid) {
  const url = `${base}${path}.json?ns=${ns}${uid ? `&auth=${jwt(uid)}` : ''}`;
  const res = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return res.status;
}
const rules = readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8');
const loaded = await fetch(`${base}/.settings/rules.json?ns=${ns}`, { method: 'PUT', body: rules, headers: { Authorization: 'Bearer owner' } });
if (!loaded.ok) throw new Error(`규칙을 올리지 못했습니다: ${await loaded.text()}`);
await fetch(`${base}/.json?ns=${ns}`, { method: 'PUT', body: 'null', headers: { Authorization: 'Bearer owner' } });

const room = 'r'.repeat(24);
const old = 'o'.repeat(24);
const T = `/trips/${room}`;
const O = `/trips/${old}`;
const trip = { start: '2027-02-26', title: '도쿄', days: { 0: { pos: 0 } } };
const me = (role, name = '사람') => ({ role, name, at: 1 });
const summary = { title: '도쿄', start: '2027-02-26', days: 4, at: 5, country: 'JP', place: '도쿄', done: 1, total: 3 };
const ok = 200;
const no = 401;
const fb = { kind: 'idea', text: '좋아요', at: Date.now(), device: 'phone' };
const F = '/feedback/' + 'f'.repeat(24);
const P = 'p'.repeat(24);
const info = (uid) => ({ uid, nick: '곰', title: '도쿄', country: 'JP', city: '도쿄', days: 2, month: '2027-02', summary: ['도착', '귀국'], at: Date.now(), stops: 2, themes: { food: true }, cost: { currency: 'JPY', total: 1000, heads: 2, byCat: { food: 1000 } } });
const plan = [{ title: '도착', items: [{ time: '10:00', title: '공항', kind: 'move', place: '하네다' }] }, { items: [{ title: '귀국', kind: 'move' }] }];
const prof = (nick) => ({ nick, bear: 1, at: Date.now() });
const cases = [
  // 의견 보내기: 누구나 새로 쓸 수만 있고, 읽기·고치기·지우기는 안 된다.
  ['feedback without login', 'PUT', F, fb, null, ok],
  ['feedback cannot be read', 'GET', F, undefined, null, no],
  ['feedback list cannot be read', 'GET', '/feedback', undefined, 'alice', no],
  ['feedback cannot be overwritten', 'PUT', F, { ...fb, text: '바꿈' }, null, no],
  ['feedback cannot be deleted', 'DELETE', F, undefined, 'alice', no],
  ['feedback too long', 'PUT', '/feedback/' + 'g'.repeat(24), { ...fb, text: 'x'.repeat(1001) }, null, no],
  ['feedback empty', 'PUT', '/feedback/' + 'h'.repeat(24), { ...fb, text: '' }, null, no],
  ['feedback extra field', 'PUT', '/feedback/' + 'i'.repeat(24), { ...fb, email: 'a@b.c' }, null, no],
  ['feedback old time', 'PUT', '/feedback/' + 'j'.repeat(24), { ...fb, at: 1 }, null, no],
  ['feedback short id', 'PUT', '/feedback/abc', fb, null, no],
  ['feedback logged in', 'PUT', '/feedback/' + 'k'.repeat(24), { ...fb, kind: 'bug', device: 'pc' }, 'alice', ok],
  // 계정 목록
  ['A writes own list', 'PUT', `/users/alice/trips/${room}`, summary, 'alice', ok],
  ['A writes profile', 'PUT', '/users/alice/profile', { name: 'Alice', photo: 'https://lh3.googleusercontent.com/a' }, 'alice', ok],
  ['B reads A list', 'GET', '/users/alice', undefined, 'bob', no],
  ['B writes A list', 'PUT', `/users/alice/trips/${room}`, summary, 'bob', no],
  ['no login reads A list', 'GET', '/users/alice', undefined, null, no],
  ['extra field rejected', 'PUT', `/users/alice/trips/${room}`, { ...summary, secret: 1 }, 'alice', no],
  ['short id rejected', 'PUT', '/users/alice/trips/short', summary, 'alice', no],
  ['bad date rejected', 'PUT', `/users/alice/trips/${room}`, { ...summary, start: '2027/01/01' }, 'alice', no],
  ['other node rejected', 'PUT', '/users/alice/notes', { a: 1 }, 'alice', no],
  ['nobody lists users', 'GET', '/users', undefined, 'alice', no],
  // 예전 방식: 로그인 없이 만든 여행은 링크로 열고 고친다
  ['old trip made without login', 'PUT', O, { trip }, null, ok],
  ['old trip readable by link', 'GET', O, undefined, null, ok],
  ['old trip editable by link', 'PATCH', O, { 'trip/title': '오사카', [`log/k1`]: { at: 1, text: '이름' } }, null, ok],
  ['log id without login rejected', 'PATCH', O, { 'log/k9': { at: 1, text: '이름', by: 'alice' } }, null, no],
  ['rev raised', 'PATCH', O, { 'trip/rev': 3 }, null, ok],
  ['old app (lower rev) cannot save', 'PATCH', O, { 'trip/rev': 2, 'trip/title': 'x' }, null, no],
  ['trip without members: no expenses', 'PUT', `${O}/trip/expenses/e1`, { pos: 1, title: '라멘', amount: 3200, payer: 'a', split: { a: true } }, null, no],
  ['same rev saves', 'PATCH', O, { 'trip/rev': 3, 'trip/title': '오사카 2' }, null, ok],
  ['cover by link', 'PUT', `${O}/images/cover`, 'data:image/jpeg;base64,AAAA', null, ok],
  ['cannot delete trip', 'DELETE', `${O}/trip`, undefined, null, no],
  ['cannot overwrite room', 'PUT', O, { trip }, null, no],
  ['stranger cannot fake owner at create', 'PUT', `/trips/${'x'.repeat(24)}`, { trip, access: { owner: 'alice', members: { alice: me('owner') } } }, 'bob', no],
  ['cannot create locked', 'PUT', `/trips/${'y'.repeat(24)}`, { trip, access: { owner: 'alice', locked: true, members: { alice: me('owner') } } }, 'alice', no],
  // 로그인한 사람이 만든 여행: 만든 사람이 주인
  ['A creates trip as owner', 'PUT', T, { trip, access: { owner: 'alice', members: { alice: me('owner', 'Alice') } } }, 'alice', ok],
  ['B joins as editor', 'PUT', `${T}/access/members/bob`, me('editor', 'Bob'), 'bob', ok],
  ['member records expense', 'PATCH', T, { 'trip/people/bob': { name: 'Bob', pos: 1 }, 'trip/expenses/e1': { pos: 1, date: '2027-02-26', title: '라멘', amount: 3200.5, payer: 'bob', split: { bob: true, alice: true }, cat: 'food' } }, 'bob', ok],
  ['no login cannot record expense', 'PUT', `${T}/trip/expenses/e2`, { pos: 1, date: '2027-02-26', title: '라멘', amount: 3200.5, payer: 'bob', split: { bob: true, alice: true }, cat: 'food' }, null, no],
  ['non-member cannot record expense', 'PUT', `${T}/trip/expenses/e2`, { pos: 1, date: '2027-02-26', title: '라멘', amount: 3200.5, payer: 'bob', split: { bob: true, alice: true }, cat: 'food' }, 'zed', no],
  ['non-member cannot change people', 'PUT', `${T}/trip/people/zed`, { name: 'Z', pos: 2 }, 'zed', no],
  ['non-member still edits schedule', 'PATCH', T, { 'trip/title': '도쿄' }, null, ok],
  ['schedule edit cannot drop expenses', 'PATCH', T, { 'trip/title': 'x', 'trip/expenses': null }, null, no],
  ['expense bad amount', 'PUT', `${T}/trip/expenses/e2`, { pos: 2, title: 'x', amount: -1, payer: 'bob' }, 'bob', no],
  ['expense old rate field', 'PUT', `${T}/trip/expenses/e2`, { pos: 2, title: 'x', amount: 1, payer: 'bob', rate: 1 }, 'bob', no],
  ['expense bad split', 'PUT', `${T}/trip/expenses/e1/split/bob`, 'yes', 'bob', no],
  ['member deletes expense', 'DELETE', `${T}/trip/expenses/e1`, undefined, 'alice', ok],
  ['C cannot join as owner', 'PUT', `${T}/access/members/carol`, me('owner'), 'carol', no],
  ['C cannot join as viewer-bypass other uid', 'PUT', `${T}/access/members/dave`, me('editor'), 'carol', no],
  ['B cannot claim owner', 'PUT', `${T}/access/owner`, 'bob', 'bob', no],
  ['B cannot lock', 'PUT', `${T}/access/locked`, true, 'bob', no],
  ['B cannot promote self', 'PUT', `${T}/access/members/bob/role`, 'owner', 'bob', no],
  ['B updates own name', 'PATCH', `${T}/access/members/bob`, { name: 'Bobby' }, 'bob', ok],
  ['A locks', 'PUT', `${T}/access/locked`, true, 'alice', ok],
  // 잠긴 여행
  ['locked: no login cannot read', 'GET', T, undefined, null, no],
  ['locked: stranger cannot read', 'GET', `${T}/trip`, undefined, 'eve', no],
  ['locked: member reads', 'GET', `${T}/trip`, undefined, 'bob', ok],
  ['locked: no login cannot edit', 'PATCH', T, { 'trip/title': 'x' }, null, no],
  ['locked: stranger cannot edit', 'PATCH', T, { 'trip/title': 'x' }, 'eve', no],
  ['locked: no login cannot change cover', 'PUT', `${T}/images/cover`, 'data:image/jpeg;base64,AAAA', null, no],
  ['locked: editor edits', 'PATCH', T, { 'trip/title': '도쿄 2', 'log/k2': { at: 2, text: '이름', who: 'Bob' } }, 'bob', ok],
  ['log with own id', 'PUT', `${T}/log/k4`, { at: 4, text: '이름', who: 'Bob', by: 'bob' }, 'bob', ok],
  ['log with other id rejected', 'PUT', `${T}/log/k5`, { at: 5, text: '이름', who: 'Alice', by: 'alice' }, 'bob', no],
  ['locked: stranger with link joins as editor', 'PUT', `${T}/access/members/eve`, me('editor', 'Eve'), 'eve', ok],
  ['locked: new member reads', 'GET', `${T}/trip`, undefined, 'eve', ok],
  ['owner makes B viewer', 'PUT', `${T}/access/members/bob/role`, 'viewer', 'alice', ok],
  ['viewer reads', 'GET', `${T}/trip`, undefined, 'bob', ok],
  ['viewer cannot edit', 'PATCH', T, { 'trip/title': 'x' }, 'bob', no],
  ['viewer member records expense', 'PUT', `${T}/trip/expenses/e3`, { pos: 1, date: '2027-02-26', title: '라멘', amount: 3200.5, payer: 'bob', split: { bob: true, alice: true }, cat: 'food' }, 'bob', ok],
  ['viewer cannot write log', 'PUT', `${T}/log/k3`, { at: 3, text: 'x' }, 'bob', no],
  ['viewer cannot change cover', 'PUT', `${T}/images/cover`, 'data:image/jpeg;base64,AAAA', 'bob', no],
  ['viewer cannot make self editor', 'PUT', `${T}/access/members/bob/role`, 'editor', 'bob', no],
  ['viewer cannot rejoin as editor', 'PUT', `${T}/access/members/bob`, me('editor'), 'bob', no],
  ['editor cannot change others', 'PUT', `${T}/access/members/bob/role`, 'editor', 'eve', no],
  ['editor cannot remove others', 'DELETE', `${T}/access/members/bob`, undefined, 'eve', no],
  ['owner cannot make others owner', 'PUT', `${T}/access/members/bob/role`, 'owner', 'alice', no],
  ['owner removes and blocks E', 'PATCH', `${T}/access`, { 'members/eve': null, 'blocked/eve': true }, 'alice', ok],
  ['removed cannot read', 'GET', `${T}/trip`, undefined, 'eve', no],
  ['removed cannot rejoin', 'PUT', `${T}/access/members/eve`, me('editor'), 'eve', no],
  ['removed cannot unblock self', 'DELETE', `${T}/access/blocked/eve`, undefined, 'eve', no],
  ['member leaves', 'DELETE', `${T}/access/members/bob`, undefined, 'bob', ok],
  ['owner cannot leave', 'DELETE', `${T}/access/members/alice`, undefined, 'alice', no],
  ['bad member field', 'PUT', `${T}/access/members/zed`, { ...me('editor'), x: 1 }, 'zed', no],
  ['bad photo url', 'PUT', `${T}/access/members/zed`, { ...me('editor'), photo: 'javascript:x' }, 'zed', no],
  ['owner unlocks', 'DELETE', `${T}/access/locked`, undefined, 'alice', ok],
  ['unlocked again: link reads', 'GET', `${T}/trip`, undefined, null, ok],
  // 예전 여행을 로그인한 사람이 맡아서 잠그기
  ['A joins old trip', 'PUT', `${O}/access/members/alice`, me('editor'), 'alice', ok],
  ['B claims old trip and locks', 'PATCH', `${O}/access`, { owner: 'bob', locked: true, 'members/bob': me('owner', 'Bob') }, 'bob', ok],
  ['A cannot claim after B', 'PATCH', `${O}/access`, { owner: 'alice', 'members/alice/role': 'owner' }, 'alice', no],
  ['A (member) still reads', 'GET', `${O}/trip`, undefined, 'alice', ok],
  ['claimed: no login cannot read', 'GET', O, undefined, null, no],
  // 공개 일정: 로그인한 사람이 공개하고, 누구나 읽고, 좋아요·저장 수는 표시와 함께 1씩만 바뀐다
  ['publish needs login', 'PATCH', '/', { [`publicMeta/${P}/info`]: info('alice'), [`publicPlan/${P}`]: plan }, null, no],
  ['publish as someone else', 'PATCH', '/', { [`publicMeta/${P}/info`]: info('bob') }, 'alice', no],
  ['publish', 'PATCH', '/', { [`publicMeta/${P}/info`]: info('alice'), [`publicPlan/${P}`]: plan, [`publicCover/${P}`]: null }, 'alice', ok],
  ['anyone reads board', 'GET', '/publicMeta', undefined, null, ok],
  ['anyone reads plan', 'GET', `/publicPlan/${P}`, undefined, null, ok],
  ['publish with memo field rejected', 'PATCH', '/', { [`publicPlan/${P}/0/items/0/note`]: '예약번호' }, 'alice', no],
  ['publish with extra info rejected', 'PATCH', '/', { [`publicMeta/${P}/info`]: { ...info('alice'), room: 'r'.repeat(24) } }, 'alice', no],
  ['other user cannot overwrite', 'PATCH', '/', { [`publicMeta/${P}/info`]: info('bob') }, 'bob', no],
  ['other user cannot change plan', 'PUT', `/publicPlan/${P}`, plan, 'bob', no],
  ['other user cannot unpublish', 'DELETE', `/publicMeta/${P}`, undefined, 'bob', no],
  ['author adds cover', 'PUT', `/publicCover/${P}`, 'data:image/jpeg;base64,AAAA', 'alice', ok],
  ['cover must be image', 'PUT', `/publicCover/${P}`, 'javascript:x', 'alice', no],
  ['bob likes', 'PATCH', '/', { [`liked/bob/${P}`]: 1, [`publicMeta/${P}/likes`]: 1 }, 'bob', ok],
  ['bob likes twice', 'PATCH', '/', { [`liked/bob/${P}`]: 2, [`publicMeta/${P}/likes`]: 2 }, 'bob', no],
  ['count +2 rejected', 'PATCH', '/', { [`liked/eve/${P}`]: 1, [`publicMeta/${P}/likes`]: 3 }, 'eve', no],
  ['count without mark rejected', 'PUT', `/publicMeta/${P}/likes`, 2, 'eve', no],
  ['mark without count rejected', 'PUT', `/liked/eve/${P}`, 1, 'eve', no],
  ['like for someone else rejected', 'PATCH', '/', { [`liked/bob/${P}`]: null, [`publicMeta/${P}/likes`]: 0 }, 'eve', no],
  ['bob reads own likes', 'GET', '/liked/bob', undefined, 'bob', ok],
  ['eve cannot read bob likes', 'GET', '/liked/bob', undefined, 'eve', no],
  ['eve saves', 'PATCH', '/', { [`saved/eve/${P}`]: 1, [`publicMeta/${P}/saves`]: 1 }, 'eve', ok],
  ['bob unlikes', 'PATCH', '/', { [`liked/bob/${P}`]: null, [`publicMeta/${P}/likes`]: 0 }, 'bob', ok],
  ['unlike without count rejected', 'PATCH', '/', { [`saved/eve/${P}`]: null }, 'eve', no],
  // 바로트립 추천 일정(pick-…)도 좋아요·저장: 수는 pickMeta에 두고 같은 방식으로 1씩만
  ['pick like needs login', 'PATCH', '/', { 'liked/x/pick-osaka-food': 1, 'pickMeta/pick-osaka-food/likes': 1 }, null, no],
  ['bob likes a pick', 'PATCH', '/', { 'liked/bob/pick-osaka-food': 1, 'pickMeta/pick-osaka-food/likes': 1 }, 'bob', ok],
  ['bob likes the pick twice', 'PATCH', '/', { 'liked/bob/pick-osaka-food': 2, 'pickMeta/pick-osaka-food/likes': 2 }, 'bob', no],
  ['pick count +2 rejected', 'PATCH', '/', { 'liked/eve/pick-osaka-food': 1, 'pickMeta/pick-osaka-food/likes': 3 }, 'eve', no],
  ['pick mark without count rejected', 'PUT', '/liked/eve/pick-osaka-food', 1, 'eve', no],
  ['pick count without mark rejected', 'PUT', '/pickMeta/pick-osaka-food/likes', 2, 'eve', no],
  ['pick count cannot be deleted', 'PUT', '/pickMeta/pick-osaka-food/likes', null, 'bob', no],
  ['eve saves a pick', 'PATCH', '/', { 'saved/eve/pick-jeju-parents': 1, 'pickMeta/pick-jeju-parents/saves': 1 }, 'eve', ok],
  ['bad pick name rejected', 'PATCH', '/', { 'liked/eve/pick-A!': 1, 'pickMeta/pick-A!/likes': 1 }, 'eve', no],
  ['other pick field rejected', 'PUT', '/pickMeta/pick-osaka-food/title', 'x', 'eve', no],
  ['anyone reads pick counts', 'GET', '/pickMeta', undefined, null, ok],
  ['bob unlikes the pick', 'PATCH', '/', { 'liked/bob/pick-osaka-food': null, 'pickMeta/pick-osaka-food/likes': 0 }, 'bob', ok],
  ['pick unlike without mark rejected', 'PATCH', '/', { 'liked/bob/pick-osaka-food': null, 'pickMeta/pick-osaka-food/likes': 0 }, 'eve', no],
  // 공개 일정 번호를 pick-으로 흉내 내 publicMeta 수를 바꿀 수 없다
  ['pick- mark cannot move publicMeta', 'PATCH', '/', { [`liked/eve/${P}`]: 1, 'pickMeta/pick-x/likes': 1 }, 'eve', no],
  ['republish keeps counts', 'PUT', `/publicMeta/${P}/info`, { ...info('alice'), title: '도쿄 2' }, 'alice', ok],
  ['report needs login', 'PUT', `/reports/${P}/x`, { at: Date.now(), reason: '광고' }, null, no],
  ['eve reports', 'PUT', `/reports/${P}/eve`, { at: Date.now(), reason: '광고' }, 'eve', ok],
  ['report cannot be read', 'GET', `/reports/${P}`, undefined, 'alice', no],
  ['report cannot be changed', 'PUT', `/reports/${P}/eve`, { at: Date.now(), reason: '다른 이유' }, 'eve', no],
  ['author unpublishes', 'PATCH', '/', { [`publicMeta/${P}`]: null, [`publicPlan/${P}`]: null, [`publicCover/${P}`]: null }, 'alice', ok],
  ['eve drops save after unpublish', 'DELETE', `/saved/eve/${P}`, undefined, 'eve', ok],
  // 여행자 프로필: 닉네임은 겹칠 수 없고(nicks 색인), 본인만 고친다. 팔로워 수는 팔로우 기록과 함께 1씩만.
  ['profile needs nick index', 'PUT', '/creators/alice/profile', prof('여행곰'), 'alice', no],
  ['nick index needs profile', 'PUT', '/nicks/여행곰', 'alice', 'alice', no],
  ['create profile with nick', 'PATCH', '/', { 'nicks/여행곰': 'alice', 'creators/alice/profile': prof('여행곰') }, 'alice', ok],
  ['anyone reads creators', 'GET', '/creators', undefined, null, ok],
  ['anyone checks nick', 'GET', '/nicks/여행곰', undefined, null, ok],
  ['bob cannot take same nick', 'PATCH', '/', { 'nicks/여행곰': 'bob', 'creators/bob/profile': prof('여행곰') }, 'bob', no],
  ['bob cannot take nick in other case', 'PATCH', '/', { 'nicks/abc_trip': 'bob', 'creators/bob/profile': prof('ABC_trip') }, 'bob', ok],
  ['eve cannot take ABC_trip lowercase', 'PATCH', '/', { 'nicks/abc_trip': 'eve', 'creators/eve/profile': prof('abc_trip') }, 'eve', no],
  ['reserved nick rejected', 'PATCH', '/', { 'nicks/바로트립': 'eve', 'creators/eve/profile': prof('바로트립') }, 'eve', no],
  ['nick with space rejected', 'PATCH', '/', { 'nicks/a b': 'eve', 'creators/eve/profile': prof('a b') }, 'eve', no],
  ['one letter nick rejected', 'PATCH', '/', { 'nicks/곰': 'eve', 'creators/eve/profile': prof('곰') }, 'eve', no],
  ['bob cannot edit alice profile', 'PUT', '/creators/alice/profile/bio', '해킹', 'bob', no],
  ['alice edits bio', 'PUT', '/creators/alice/profile/bio', '먹으러 다니는 곰', 'alice', ok],
  ['bio too long', 'PUT', '/creators/alice/profile/bio', 'x'.repeat(151), 'alice', no],
  ['link must be https', 'PUT', '/creators/alice/profile/links/insta', 'javascript:alert(1)', 'alice', no],
  ['unknown link kind', 'PUT', '/creators/alice/profile/links/tiktok', 'https://tiktok.com/@a', 'alice', no],
  ['alice adds insta', 'PUT', '/creators/alice/profile/links/insta', 'https://instagram.com/bear', 'alice', ok],
  ['bear character 6', 'PUT', '/creators/alice/profile/bear', 6, 'alice', ok],
  ['bear up to 15', 'PUT', '/creators/alice/profile/bear', 15, 'alice', ok],
  ['bear 16 rejected', 'PUT', '/creators/alice/profile/bear', 16, 'alice', no],
  ['bear fraction rejected', 'PUT', '/creators/alice/profile/bear', 1.5, 'alice', no],
  ['bear negative rejected', 'PUT', '/creators/alice/profile/bear', -1, 'alice', no],
  ['extra profile field', 'PUT', '/creators/alice/profile/email', 'a@b.c', 'alice', no],
  ['alice cannot set followers', 'PUT', '/creators/alice/followers', 100, 'alice', no],
  ['alice cannot steal bob nick index', 'DELETE', '/nicks/abc_trip', undefined, 'alice', no],
  ['bob cannot drop current nick index', 'DELETE', '/nicks/abc_trip', undefined, 'bob', no],
  ['bob renames', 'PATCH', '/', { 'nicks/abc_trip': null, 'nicks/새이름': 'bob', 'creators/bob/profile/nick': '새이름' }, 'bob', ok],
  ['old nick is free again', 'PATCH', '/', { 'nicks/abc_trip': 'eve', 'creators/eve/profile': prof('abc_trip') }, 'eve', ok],
  ['alice adds photo', 'PUT', '/creatorPhoto/alice', 'data:image/jpeg;base64,AAAA', 'alice', ok],
  ['bob cannot change alice photo', 'PUT', '/creatorPhoto/alice', 'data:image/jpeg;base64,BBBB', 'bob', no],
  ['photo must be image', 'PUT', '/creatorPhoto/alice', 'https://x.com/a.png', 'alice', no],
  ['bob follows alice', 'PATCH', '/', { 'follows/bob/alice': 1, 'creators/alice/followers': 1 }, 'bob', ok],
  ['bob follows twice', 'PATCH', '/', { 'follows/bob/alice': 2, 'creators/alice/followers': 2 }, 'bob', no],
  ['follow without count', 'PUT', '/follows/eve/alice', 1, 'eve', no],
  ['count +2 rejected', 'PATCH', '/', { 'follows/eve/alice': 1, 'creators/alice/followers': 3 }, 'eve', no],
  ['self follow rejected', 'PATCH', '/', { 'follows/alice/alice': 1, 'creators/alice/followers': 2 }, 'alice', no],
  ['follow for someone else', 'PATCH', '/', { 'follows/eve/alice': 1, 'creators/alice/followers': 2 }, 'bob', no],
  ['follow without profile', 'PATCH', '/', { 'follows/bob/nobody': 1, 'creators/nobody/followers': 1 }, 'bob', no],
  ['bob reads own follows', 'GET', '/follows/bob', undefined, 'bob', ok],
  ['eve cannot read bob follows', 'GET', '/follows/bob', undefined, 'eve', no],
  ['eve follows alice', 'PATCH', '/', { 'follows/eve/alice': 1, 'creators/alice/followers': 2 }, 'eve', ok],
  ['bob unfollows', 'PATCH', '/', { 'follows/bob/alice': null, 'creators/alice/followers': 1 }, 'bob', ok],
  ['bob cannot delete alice', 'DELETE', '/creators/alice', undefined, 'bob', no],
  ['alice deletes profile', 'PATCH', '/', { 'creators/alice': null, 'nicks/여행곰': null, 'creatorPhoto/alice': null }, 'alice', ok],
  ['eve drops follow of deleted', 'DELETE', '/follows/eve/alice', undefined, 'eve', ok],
];
let bad = 0;
for (const [name, method, path, body, uid, want] of cases) {
  const got = await req(method, path, body, uid);
  if (got !== want) bad += 1;
  console.log(got === want ? 'ok  ' : 'FAIL', name, got);
}
console.log(bad ? `${bad}개 실패` : `${cases.length}개 모두 통과`);
process.exitCode = bad ? 1 : 0;
