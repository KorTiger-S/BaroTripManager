// 전용 링크로 함께 보는 일정. Firebase Realtime Database를 SDK 없이 REST와 EventSource로 쓴다.
import { account, idToken } from './account.js';
import { DATABASE_URL } from './config.js';
import { applyPatch, diffTree, fromTree, invertPatch, toTree } from './tree.js';

const CACHE = 'baro-trip:room';
const IMAGE = 'baro-trip:image:';
const ECHO_MS = 1500; // 저장한 값이 실시간 연결로 되돌아올 때까지 기다리는 시간
const SILENT_MS = 75000; // 이 시간 동안 아무 신호가 없으면 연결이 끊긴 것으로 본다

export const ROOM_ID = /^[\w-]{22,64}$/;
export const canSync = Boolean(DATABASE_URL);

function endpoint(id, path = '', params = {}) {
  const url = new URL(DATABASE_URL);
  url.pathname = `/trips/${id}${path}.json`;
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.href;
}

// 로그인했으면 로그인 토큰을 붙인다. 멤버 전용 여행은 토큰이 있어야 열린다.
async function authed(id, path = '', params = {}) {
  let token = null;
  try { token = await idToken(); } catch { /* 토큰을 새로 받지 못하면 로그인 없이 */ }
  return endpoint(id, path, token ? { ...params, auth: token } : params);
}

async function send(id, path, method, body, timeout = 15000) {
  const res = await fetch(await authed(id, path, { print: 'silent' }), {
    method, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  });
  return res.ok;
}

// 멤버 목록에 넣을 내 정보
export function memberOf(me, role) {
  const card = { role, name: (me.name || me.email.split('@')[0] || '이름 없음').slice(0, 40), at: { '.sv': 'timestamp' } };
  if (/^https:\/\//.test(me.photo) && me.photo.length <= 500) card.photo = me.photo;
  return card;
}

export function cachedRoom() {
  try {
    const cache = JSON.parse(localStorage.getItem(CACHE));
    return cache && ROOM_ID.test(cache.id) ? cache : null;
  } catch {
    return null;
  }
}

function forget() {
  Object.keys(localStorage).filter((k) => k === CACHE || k.startsWith(IMAGE)).forEach((k) => localStorage.removeItem(k));
}

// 새 공유 일정을 서버에 만든다. 실패하면 오류를 던진다.
// 로그인했으면 만든 사람이 주인이 된다.
export async function createRoom(id, trip) {
  if (!canSync || !ROOM_ID.test(id)) throw new Error('공유 일정을 만들 수 없습니다');
  const me = account();
  const room = { trip: toTree(trip) };
  if (me) room.access = { owner: me.uid, members: { [me.uid]: memberOf(me, 'owner') } };
  // 올리는 것과 같은 일정을 먼저 기기에 둬서, 서버를 기다리지 않고 바로 열 수 있다(openRoom의 ready).
  try { localStorage.setItem(CACHE, JSON.stringify({ id, server: room.trip, queue: [] })); } catch { /* 연결되면 받는다 */ }
  if (!await send(id, '', 'PUT', room)) throw new Error('공유 일정을 만들지 못했습니다');
}

// 새 여행을 만들기 전에 로그인 토큰을 미리 새로 받아 둔다(끝나 가면).
export function warmUp() { idToken().catch(() => {}); }

// 시간순으로 정렬되는 기록 번호
const logKey = () => Date.now().toString(36).padStart(9, '0') + crypto.randomUUID().slice(0, 8);

// onTrip(trip): 일정이 바뀔 때마다. onStatus(상태, 보내지 못한 수): loading, live, offline, gone,
// locked(멤버 전용인데 로그인하지 않음), denied(로그인했지만 들어갈 수 없음: 주인이 내보냄)
// onAccess({ owner, locked, members, blocked }): 멤버 목록이 바뀔 때마다
// ready: 방금 만든 여행이면 서버에 다 올라갈 때까지 기다릴 약속. 실패하면 onStatus('failed')
// 의견 보내기: 이름이나 연락처 없이 내용만 보낸다. 서버에서는 아무도 읽을 수 없고 Firebase 콘솔에서만 본다.
export async function sendFeedback({ kind, text }) {
  const url = new URL(DATABASE_URL);
  url.pathname = `/feedback/${logKey()}${crypto.randomUUID().slice(0, 12)}.json`;
  url.searchParams.set('print', 'silent');
  const device = matchMedia('(min-width: 1100px)').matches ? 'pc' : 'phone';
  const res = await fetch(url, { method: 'PUT', body: JSON.stringify({ kind, text, at: Date.now(), device }), signal: AbortSignal.timeout(15000) });
  return res.ok;
}

// 여행 표지 사진: 일정 옆 images/cover에 둔다(일정 기록에는 남기지 않는다).
// 받기: 사진 data URL, 없으면 null. 인터넷이 안 되면 예외.
export async function getCover(id) {
  const res = await fetch(await authed(id, '/images/cover'), { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('표지 사진을 받지 못했습니다');
  const data = await res.json();
  return typeof data === 'string' && data.startsWith('data:image/') ? data : null;
}

// 멤버 목록(카드 얼굴용). 읽을 수 없으면(멤버 전용이고 내가 멤버가 아님) null
export async function getMembers(id) {
  const res = await fetch(await authed(id, '/access/members'), { signal: AbortSignal.timeout(15000) });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error('멤버 목록을 받지 못했습니다');
  return res.json();
}

// 올리기(url이 null이면 지우기). 성공하면 true
export async function putCover(id, url) {
  try {
    return await send(id, '/images/cover', url ? 'PUT' : 'DELETE', url || undefined, 30000);
  } catch {
    return false;
  }
}

export function openRoom(id, { onTrip, onStatus, onReject, onAccess = () => {}, ready = null }) {
  const cache = cachedRoom();
  const mine = cache?.id === id ? cache : null;
  let server = mine?.server ?? null; // 서버에서 마지막으로 받은 트리
  let queue = mine?.queue ?? []; // 아직 확인되지 않은 내 수정. sent면 서버가 받은 것
  // 기기에 둔 일정이 있으면 바로 보이고, 연결되는 동안은 'connecting'
  let status = server ? 'connecting' : 'loading';
  let source = null;
  let accessSource = null;
  let access = null; // 멤버 목록. 받기 전에는 null
  let joining = false;
  let sending = false;
  let closed = false;
  let retryTimer;
  let lastSeen = Date.now();

  const overlay = (entries) => entries.reduce((tree, e) => applyPatch(tree, e.patch), server);
  const view = () => overlay(queue);
  const unsent = () => queue.filter((e) => !e.sent);

  function persist() {
    try {
      localStorage.setItem(CACHE, JSON.stringify({ id, server: overlay(queue.filter((e) => e.sent)), queue: unsent() }));
    } catch { /* 저장 공간이 없으면 연결된 동안에만 쓸 수 있다 */ }
  }

  function emit() {
    if (closed || !server) return;
    persist();
    let trip;
    try { trip = fromTree(view()); } catch { return; }
    onTrip(trip);
  }

  function setStatus(next = status) {
    status = next;
    if (!closed) onStatus(status, unsent().length);
  }

  function receive(tree) {
    lastSeen = Date.now();
    if (tree === null || !tree.start) {
      close();
      forget();
      onStatus('gone', 0);
      return;
    }
    server = tree;
    setStatus('live');
    emit();
    flush();
  }

  let generation = 0;
  async function connect() {
    if (closed) return;
    if (ready) {
      try { await ready; } catch {
        close();
        forget();
        onStatus('failed', 0);
        return;
      }
      ready = null;
      if (closed) return;
      flush();
    }
    const mine = ++generation;
    const url = await authed(id, '/trip');
    if (closed || mine !== generation) return;
    source?.close();
    lastSeen = Date.now();
    source = new EventSource(url);
    // 토큰이 끝나면(한 시간) 새 토큰으로, 권한이 없어지면 왜 그런지 알아본다.
    source.addEventListener('auth_revoked', () => connect());
    source.addEventListener('cancel', () => { source.close(); denied(); });
    source.addEventListener('put', (event) => {
      const { path, data } = JSON.parse(event.data);
      receive(path === '/' ? data : applyPatch(server, { [path]: data }));
    });
    source.addEventListener('patch', (event) => {
      const { path, data } = JSON.parse(event.data);
      receive(applyPatch(server, Object.fromEntries(Object.entries(data).map(([k, v]) => [`${path}/${k}`, v]))));
    });
    source.addEventListener('keep-alive', () => { lastSeen = Date.now(); });
    source.addEventListener('error', () => {
      setStatus(server ? 'offline' : 'loading');
      if (source.readyState === EventSource.CLOSED) denied().then((no) => { if (!no) retryLater(); });
    });
    watchAccess();
  }

  // 멤버 목록은 따로 듣는다(작다). 로그인했으면 아직 멤버가 아닐 때 스스로 들어간다.
  async function watchAccess() {
    const url = await authed(id, '/access');
    if (closed) return;
    accessSource?.close();
    accessSource = new EventSource(url);
    const take = (next) => {
      access = { owner: next?.owner ?? null, locked: Boolean(next?.locked), members: next?.members ?? {}, blocked: next?.blocked ?? {} };
      onAccess(access);
      autoJoin();
    };
    accessSource.addEventListener('put', (event) => {
      const { path, data } = JSON.parse(event.data);
      take(path === '/' ? data : applyPatch(access ?? {}, { [path]: data }));
    });
    accessSource.addEventListener('patch', (event) => {
      const { path, data } = JSON.parse(event.data);
      take(applyPatch(access ?? {}, Object.fromEntries(Object.entries(data).map(([k, v]) => [`${path}/${k}`, v]))));
    });
    accessSource.addEventListener('auth_revoked', () => watchAccess());
    accessSource.addEventListener('cancel', () => accessSource.close());
  }

  function autoJoin() {
    const me = account();
    if (!me || !access || joining || access.members[me.uid] || access.blocked[me.uid]) return;
    joining = true;
    send(id, `/access/members/${me.uid}`, 'PUT', memberOf(me, 'editor')).catch(() => false).finally(() => { joining = false; });
  }

  // 일정을 읽을 수 없으면 멤버 전용인지 알아본다. 로그인했으면 들어가 보고 다시 잇는다.
  // 멤버 전용이라 열 수 없으면 true
  async function denied() {
    let res;
    try {
      res = await fetch(await authed(id, '/trip/start'), { signal: AbortSignal.timeout(15000) });
    } catch {
      return false;
    }
    if (res.status !== 401 && res.status !== 403) return false;
    const me = account();
    if (me && !joining) {
      joining = true;
      const ok = await send(id, `/access/members/${me.uid}`, 'PUT', memberOf(me, 'editor')).catch(() => false);
      joining = false;
      if (ok && !closed) {
        connect();
        return true;
      }
    }
    if (!closed) setStatus(me ? 'denied' : 'locked');
    return true;
  }

  function retryLater() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      if (source?.readyState === EventSource.CLOSED) connect();
      flush();
    }, 5000);
  }

  async function flush() {
    if (sending || closed || ready) return;
    sending = true;
    for (let entry = unsent()[0]; entry && !closed; [entry] = unsent()) {
      const body = Object.fromEntries(Object.entries(entry.patch).map(([path, v]) => [`trip/${path}`, v]));
      body[`log/${entry.key}`] = { at: { '.sv': 'timestamp' }, text: entry.text, undo: JSON.stringify(entry.undo) };
      const me = account();
      if (me) Object.assign(body[`log/${entry.key}`], { who: (me.name || me.email.split('@')[0]).slice(0, 40), by: me.uid });
      let res;
      try {
        res = await fetch(await authed(id, '', { print: 'silent' }), {
          method: 'PATCH', body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
        });
      } catch {
        retryLater();
        break;
      }
      if (res.ok) {
        entry.sent = true;
        settle(entry);
      } else if (res.status >= 500 || res.status === 429) {
        retryLater();
        break;
      } else {
        queue = queue.filter((e) => e !== entry);
        emit();
        onReject();
      }
      persist();
    }
    sending = false;
    setStatus();
  }

  // 서버가 받은 수정은 실시간 연결로 되돌아온다. 그때까지만 화면에 겹쳐 둔다.
  function settle(entry) {
    setTimeout(() => {
      if (source?.readyState !== EventSource.OPEN) server = applyPatch(server, entry.patch);
      queue = queue.filter((e) => e !== entry);
      emit();
    }, ECHO_MS);
  }

  function push(patch, text) {
    if (!server || !Object.keys(patch).length) return null;
    const undo = invertPatch(view(), patch);
    queue.push({ key: logKey(), patch, undo, text });
    emit();
    setStatus();
    flush();
    return undo;
  }

  // 같은 번호의 그림은 바뀌지 않는다. 한 번 받으면 기기에 두고 인터넷이 없을 때도 쓴다.
  const images = new Map();
  async function loadImage(key) {
    const kept = localStorage.getItem(IMAGE + key);
    if (kept) return kept;
    const res = await fetch(await authed(id, `/images/${key}`), { signal: AbortSignal.timeout(20000) });
    const data = res.ok ? await res.json() : null;
    if (typeof data !== 'string' || !data.startsWith('data:image/')) throw new Error('그림을 받지 못했습니다');
    try { if (!closed) localStorage.setItem(IMAGE + key, data); } catch { /* 저장 공간이 없으면 열 때마다 받는다 */ }
    return data;
  }

  function close() {
    closed = true;
    source?.close();
    accessSource?.close();
    clearTimeout(retryTimer);
    clearInterval(watch);
    removeEventListener('online', wake);
    removeEventListener('offline', sleep);
    document.removeEventListener('visibilitychange', check);
  }

  const wake = () => { connect(); flush(); };
  const sleep = () => setStatus(server ? 'offline' : 'loading');
  // 휴대폰이 잠들었다 깨면 연결이 죽은 채로 남아 있을 수 있다.
  const check = () => {
    if (!document.hidden && Date.now() - lastSeen > SILENT_MS) wake();
  };
  const watch = setInterval(check, 15000);
  addEventListener('online', wake);
  addEventListener('offline', sleep);
  document.addEventListener('visibilitychange', check);

  setStatus();
  emit();
  connect();

  return {
    id,
    save: (trip, text) => push(diffTree(view(), toTree(trip, view())), text),
    push,
    unsent: () => unsent().length,
    async history() {
      const res = await fetch(await authed(id, '/log', { orderBy: '"$key"', limitToLast: 50 }));
      if (!res.ok) throw new Error(`기록을 읽지 못했습니다 (${res.status})`);
      return Object.entries(await res.json() ?? {})
        .sort(([a], [b]) => (a < b ? 1 : -1))
        .map(([key, { at, text, undo, who, by }]) => ({ key, at, text, who: who ?? '', by: by ?? '', undo: JSON.parse(undo ?? '{}') }));
    },
    // 로그인하거나 로그아웃하면 토큰을 바꿔 다시 잇는다.
    reconnect() {
      if (closed) return;
      setStatus(server ? 'offline' : 'loading');
      connect();
      flush();
    },
    access: () => access,
    // 주인: 멤버 전용으로 잠그기. 주인이 없으면 잠그는 사람이 주인이 된다.
    async lock() {
      const me = account();
      if (!me || !access) return false;
      if (access.owner && access.owner !== me.uid) return false;
      const body = { locked: true };
      if (!access.owner) Object.assign(body, { owner: me.uid, [`members/${me.uid}`]: memberOf(me, 'owner') });
      return send(id, '/access', 'PATCH', body).catch(() => false);
    },
    unlock: () => send(id, '/access/locked', 'DELETE').catch(() => false),
    setRole: (uid, role) => send(id, `/access/members/${uid}/role`, 'PUT', role).catch(() => false),
    removeMember: (uid) => send(id, '/access', 'PATCH', { [`members/${uid}`]: null, [`blocked/${uid}`]: true }).catch(() => false),
    unblock: (uid) => send(id, `/access/blocked/${uid}`, 'DELETE').catch(() => false),
    // 공유에서 나갈 때 멤버 목록에서도 빠진다(주인은 남는다).
    async quit() {
      const me = account();
      if (me && access?.members[me.uid] && access.owner !== me.uid) await send(id, `/access/members/${me.uid}`, 'DELETE').catch(() => false);
    },
    image(key) {
      if (!images.has(key)) {
        images.set(key, loadImage(key).catch((error) => { images.delete(key); throw error; }));
      }
      return images.get(key);
    },
    leave() {
      close();
      forget();
    },
  };
}
