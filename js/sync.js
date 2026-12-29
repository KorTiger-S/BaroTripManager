// 전용 링크로 함께 보는 일정. Firebase Realtime Database를 SDK 없이 REST와 EventSource로 쓴다.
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
export async function createRoom(id, trip) {
  if (!canSync || !ROOM_ID.test(id)) throw new Error('공유 일정을 만들 수 없습니다');
  const res = await fetch(endpoint(id, '', { print: 'silent' }), {
    method: 'PUT', body: JSON.stringify({ trip: toTree(trip) }), signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`공유 일정을 만들지 못했습니다 (${res.status})`);
}

// 시간순으로 정렬되는 기록 번호
const logKey = () => Date.now().toString(36).padStart(9, '0') + crypto.randomUUID().slice(0, 8);

// onTrip(trip): 일정이 바뀔 때마다. onStatus(상태, 보내지 못한 수): loading, live, offline, gone
// 여행 표지 사진: 일정 옆 images/cover에 둔다(일정 기록에는 남기지 않는다).
// 받기: 사진 data URL, 없으면 null. 인터넷이 안 되면 예외.
export async function getCover(id) {
  const res = await fetch(endpoint(id, '/images/cover'), { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('표지 사진을 받지 못했습니다');
  const data = await res.json();
  return typeof data === 'string' && data.startsWith('data:image/') ? data : null;
}

// 올리기(url이 null이면 지우기). 성공하면 true
export async function putCover(id, url) {
  try {
    const res = await fetch(endpoint(id, '/images/cover', { print: 'silent' }), {
      method: url ? 'PUT' : 'DELETE',
      body: url ? JSON.stringify(url) : undefined,
      signal: AbortSignal.timeout(30000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function openRoom(id, { onTrip, onStatus, onReject }) {
  const cache = cachedRoom();
  const mine = cache?.id === id ? cache : null;
  let server = mine?.server ?? null; // 서버에서 마지막으로 받은 트리
  let queue = mine?.queue ?? []; // 아직 확인되지 않은 내 수정. sent면 서버가 받은 것
  let status = server ? 'offline' : 'loading';
  let source = null;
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

  function connect() {
    if (closed) return;
    source?.close();
    lastSeen = Date.now();
    source = new EventSource(endpoint(id, '/trip'));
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
      if (source.readyState === EventSource.CLOSED) retryLater();
    });
  }

  function retryLater() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      if (source?.readyState === EventSource.CLOSED) connect();
      flush();
    }, 5000);
  }

  async function flush() {
    if (sending || closed) return;
    sending = true;
    for (let entry = unsent()[0]; entry && !closed; [entry] = unsent()) {
      const body = Object.fromEntries(Object.entries(entry.patch).map(([path, v]) => [`trip/${path}`, v]));
      body[`log/${entry.key}`] = { at: { '.sv': 'timestamp' }, text: entry.text, undo: JSON.stringify(entry.undo) };
      let res;
      try {
        res = await fetch(endpoint(id, '', { print: 'silent' }), {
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
    const res = await fetch(endpoint(id, `/images/${key}`), { signal: AbortSignal.timeout(20000) });
    const data = res.ok ? await res.json() : null;
    if (typeof data !== 'string' || !data.startsWith('data:image/')) throw new Error('그림을 받지 못했습니다');
    try { if (!closed) localStorage.setItem(IMAGE + key, data); } catch { /* 저장 공간이 없으면 열 때마다 받는다 */ }
    return data;
  }

  function close() {
    closed = true;
    source?.close();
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
      const res = await fetch(endpoint(id, '/log', { orderBy: '"$key"', limitToLast: 50 }));
      if (!res.ok) throw new Error(`기록을 읽지 못했습니다 (${res.status})`);
      return Object.entries(await res.json() ?? {})
        .sort(([a], [b]) => (a < b ? 1 : -1))
        .map(([key, { at, text, undo }]) => ({ key, at, text, undo: JSON.parse(undo ?? '{}') }));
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
