// 공개 일정 주고받기: 목록, 상세, 공개·내리기, 좋아요·저장, 신고, 여행자 프로필과 팔로우. Firebase REST를 SDK 없이 쓴다.
// 서버 규칙(database.rules.json)이 작성자 확인과 좋아요·저장 수(한 사람이 1씩만)를 지킨다.
import { account, idToken } from './account.js';
import { DATABASE_URL } from './config.js';
import { normalizeBoard, normalizePlan } from './publish.js';
import { nickKey, normalizeCreators } from './creators.js';

const TIMEOUT = 15000;
const BOARD = 'baro-trip:board';
const CREATORS = 'baro-trip:creators';

function url(path, params = {}) {
  const u = new URL(DATABASE_URL);
  u.pathname = `${path}.json`;
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.href;
}

async function getJson(path, token = null) {
  const res = await fetch(url(path, token ? { auth: token } : {}), { signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`불러오지 못했습니다 (${res.status})`);
  return res.json();
}

async function signed() {
  const me = account();
  const token = me ? await idToken() : null;
  if (!me || !token) throw new Error('로그인해 주세요');
  return { me, token };
}

// 여러 곳을 한 번에(모두 되거나 모두 안 되거나) 고친다. 규칙에 막히면 false
async function patch(changes, token) {
  const res = await fetch(url('/', { auth: token, print: 'silent' }), {
    method: 'PATCH', body: JSON.stringify(changes), signal: AbortSignal.timeout(30000),
  });
  if (res.status === 401 || res.status === 403) return false;
  if (!res.ok) throw new Error(`저장하지 못했습니다 (${res.status})`);
  return true;
}

// 공개 일정 목록. 인터넷이 안 되면 마지막으로 받은 목록을 쓴다.
export async function loadBoard() {
  try {
    const raw = await getJson('/publicMeta');
    try { localStorage.setItem(BOARD, JSON.stringify(raw ?? {})); } catch { /* 다음에 다시 받는다 */ }
    return { list: normalizeBoard(raw), offline: false };
  } catch (error) {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(BOARD)); } catch { /* 없음 */ }
    if (!cached) throw error;
    return { list: normalizeBoard(cached), offline: true };
  }
}

// 바로트립 추천 일정(pick-…)의 좋아요·저장 수: { pid: { likes, saves } }. 안 되면 마지막으로 받은 것
const PICK_COUNTS = 'baro-trip:pick-counts';
export async function loadPickCounts() {
  let raw;
  try {
    raw = await getJson('/pickMeta');
    try { localStorage.setItem(PICK_COUNTS, JSON.stringify(raw ?? {})); } catch { /* 다음에 다시 받는다 */ }
  } catch {
    try { raw = JSON.parse(localStorage.getItem(PICK_COUNTS)); } catch { raw = null; }
  }
  const num = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);
  return Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {})
    .map(([pid, v]) => [pid, { likes: num(v?.likes), saves: num(v?.saves) }]));
}
// 좋아요·저장 수가 있는 곳: 공개 일정은 publicMeta, 바로트립 추천은 pickMeta
const countsOf = (pid) => (pid.startsWith('pick-') ? 'pickMeta' : 'publicMeta');

export async function loadEntry(pid) {
  const [meta, plan] = await Promise.all([getJson(`/publicMeta/${pid}`), getJson(`/publicPlan/${pid}`)]);
  const [entry] = normalizeBoard(meta ? { [pid]: meta } : {});
  return entry ? { entry, plan: normalizePlan(plan) } : null;
}

export async function loadCover(pid) {
  const data = await getJson(`/publicCover/${pid}`);
  return typeof data === 'string' && data.startsWith('data:image/') ? data : null;
}

// 공개하기(처음이든 다시 올리기든). cover: data URL이면 올리고, null이면 지운다.
export async function publish(pid, { info, plan }, cover) {
  const { token } = await signed();
  const ok = await patch({
    [`publicMeta/${pid}/info`]: cover ? { ...info, cover: true } : info,
    [`publicPlan/${pid}`]: plan,
    [`publicCover/${pid}`]: cover ?? null,
  }, token);
  if (!ok) throw new Error('공개하지 못했습니다. 다시 로그인한 뒤 해 주세요.');
}

export async function unpublish(pid) {
  const { token } = await signed();
  const ok = await patch({ [`publicMeta/${pid}`]: null, [`publicPlan/${pid}`]: null, [`publicCover/${pid}`]: null }, token);
  if (!ok) throw new Error('공개를 내리지 못했습니다.');
}

// 내가 좋아요·저장한 일정: { liked: Set, saved: Set }
export async function loadMarks() {
  const { me, token } = await signed();
  const [liked, saved] = await Promise.all([getJson(`/liked/${me.uid}`, token), getJson(`/saved/${me.uid}`, token)]);
  return { liked: new Set(Object.keys(liked ?? {})), saved: new Set(Object.keys(saved ?? {})) };
}

// 좋아요(kind: liked) 또는 저장(saved)을 켜고 끈다. 수는 표시와 함께 1씩만 바꿀 수 있어서,
// 그사이 다른 사람이 바꿨으면 지금 수를 다시 받아 한 번 더 해 본다. 바뀐 뒤의 수를 돌려준다.
export async function setMark(kind, pid, on) {
  const { me, token } = await signed();
  const field = kind === 'liked' ? 'likes' : 'saves';
  for (let tries = 0; tries < 3; tries += 1) {
    const now = Math.max(0, Number(await getJson(`/${countsOf(pid)}/${pid}/${field}`)) || 0);
    const next = on ? now + 1 : now - 1;
    if (next < 0) return 0;
    if (await patch({ [`${kind}/${me.uid}/${pid}`]: on ? Date.now() : null, [`${countsOf(pid)}/${pid}/${field}`]: next }, token)) return next;
  }
  throw new Error('잠시 뒤 다시 눌러 주세요.');
}

/* ---------- 여행자 프로필과 팔로우 ---------- */

// 모든 여행자 프로필: Map(uid → 프로필). 인터넷이 안 되면 마지막으로 받은 것
export async function loadCreators() {
  try {
    const raw = await getJson('/creators');
    try { localStorage.setItem(CREATORS, JSON.stringify(raw ?? {})); } catch { /* 다음에 다시 받는다 */ }
    return normalizeCreators(raw);
  } catch (error) {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(CREATORS)); } catch { /* 없음 */ }
    if (!cached) throw error;
    return normalizeCreators(cached);
  }
}

// 이 닉네임을 쓰는 사람의 uid(없으면 null)
export async function nickOwner(nick) {
  const uid = await getJson(`/nicks/${encodeURIComponent(nickKey(nick))}`);
  return typeof uid === 'string' ? uid : null;
}

export async function loadCreatorPhoto(uid) {
  const data = await getJson(`/creatorPhoto/${uid}`);
  return typeof data === 'string' && data.startsWith('data:image/') ? data : null;
}

// 프로필 저장(처음 만들기와 고치기). before: 지금 프로필(없으면 null), photo: data URL이면 바꾸고, null이면 지우고, undefined면 그대로
export async function saveProfile({ nick, bio, bear, links }, before, photo) {
  const { me, token } = await signed();
  const key = nickKey(nick);
  const oldKey = before ? nickKey(before.nick) : null;
  const hasPhoto = photo === undefined ? Boolean(before?.photo) : Boolean(photo);
  const changes = {
    [`creators/${me.uid}/profile`]: { nick: nick.trim(), bio, bear, links, photo: hasPhoto, at: before?.at || Date.now() },
  };
  if (key !== oldKey) {
    changes[`nicks/${key}`] = me.uid;
    if (oldKey) changes[`nicks/${oldKey}`] = null;
  }
  if (photo !== undefined) changes[`creatorPhoto/${me.uid}`] = photo;
  if (await patch(changes, token)) return;
  throw new Error(key !== oldKey && await nickOwner(nick).catch(() => null)
    ? '그사이 다른 사람이 이 닉네임을 가져갔습니다. 다른 닉네임을 적어 주세요.'
    : '저장하지 못했습니다. 다시 로그인한 뒤 해 주세요.');
}

// 내가 팔로우한 여행자의 uid
export async function loadFollows() {
  const { me, token } = await signed();
  return new Set(Object.keys((await getJson(`/follows/${me.uid}`, token)) ?? {}));
}

// 팔로우를 켜고 끈다. 팔로워 수는 기록과 함께 1씩만 바뀐다(좋아요와 같은 방식). 바뀐 뒤의 수를 돌려준다.
export async function setFollow(uid, on) {
  const { me, token } = await signed();
  for (let tries = 0; tries < 3; tries += 1) {
    const now = Math.max(0, Number(await getJson(`/creators/${uid}/followers`)) || 0);
    const next = on ? now + 1 : now - 1;
    if (next < 0) {
      // 상대가 프로필을 지웠으면 내 기록만 지운다.
      await patch({ [`follows/${me.uid}/${uid}`]: null }, token);
      return 0;
    }
    if (await patch({ [`follows/${me.uid}/${uid}`]: on ? Date.now() : null, [`creators/${uid}/followers`]: next }, token)) return next;
    if (!on && await patch({ [`follows/${me.uid}/${uid}`]: null }, token)) return now;
  }
  throw new Error('잠시 뒤 다시 눌러 주세요.');
}

// 계정을 지우기 전에: 내가 공개한 일정을 내리고, 좋아요·저장 기록을 지운다(숫자도 하나씩 줄인다).
// 팔로우를 모두 풀고, 내 여행자 프로필(닉네임, 사진)도 지운다.
export async function forgetMe() {
  const { me, token } = await signed();
  const meta = (await getJson('/publicMeta', token)) ?? {};
  for (const [pid, entry] of Object.entries(meta)) if (entry?.info?.uid === me.uid) await unpublish(pid);
  const marks = await loadMarks();
  for (const kind of ['liked', 'saved']) {
    for (const pid of marks[kind]) {
      const live = pid.startsWith('pick-') || (meta[pid]?.info && meta[pid].info.uid !== me.uid);
      if (live) await setMark(kind, pid, false).catch(() => {});
      else await patch({ [`${kind}/${me.uid}/${pid}`]: null }, token);
    }
  }
  for (const uid of await loadFollows()) await setFollow(uid, false).catch(() => {});
  const mine = (await getJson(`/creators/${me.uid}/profile`))?.nick;
  await patch({
    [`creators/${me.uid}`]: null,
    [`creatorPhoto/${me.uid}`]: null,
    ...(typeof mine === 'string' ? { [`nicks/${nickKey(mine)}`]: null } : {}),
  }, token);
}

export async function report(pid, reason) {
  const { me, token } = await signed();
  const res = await fetch(url(`/reports/${pid}/${me.uid}`, { auth: token, print: 'silent' }), {
    method: 'PUT', body: JSON.stringify({ at: Date.now(), reason: reason.slice(0, 300) }), signal: AbortSignal.timeout(TIMEOUT),
  });
  // 이미 신고했으면 규칙이 막는다(한 번만 받는다).
  return res.ok || res.status === 401;
}
