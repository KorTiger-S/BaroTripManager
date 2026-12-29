// 구글 로그인과 계정에 둔 여행 목록. SDK 없이 Firebase Auth REST를 쓴다.
// 구글 로그인 단추(Google Identity Services)가 준 ID 토큰을 Firebase 로그인 토큰으로 바꾸고,
// 그 토큰으로 데이터베이스의 users/{uid}만 읽고 쓴다. 공유 일정(trips)은 지금처럼 링크로 연다.
import { DATABASE_URL, FIREBASE_API_KEY, GOOGLE_CLIENT_ID } from './config.js';
import { cleanList } from './library.js';

const KEY = 'baro-trip:account';
const SYNCED = 'baro-trip:account-synced';
export const canLogin = Boolean(FIREBASE_API_KEY && GOOGLE_CLIENT_ID && DATABASE_URL);
const AUTH = 'https://identitytoolkit.googleapis.com/v1';
const TOKEN = 'https://securetoken.googleapis.com/v1/token';

export class AuthError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function read() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s && typeof s.uid === 'string' && typeof s.refreshToken === 'string' ? s : null;
  } catch { return null; }
}
function write(session) {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch { /* 이 기기에 남지 않을 뿐 */ }
}

// 로그인한 사람: { uid, name, email, photo } 또는 null
export function account() {
  const s = read();
  return s ? { uid: s.uid, name: s.name ?? '', email: s.email ?? '', photo: s.photo ?? '' } : null;
}

async function post(url, body, form = false) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
    body: form ? new URLSearchParams(body) : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(data?.error?.message ?? `HTTP ${res.status}`);
  return data;
}

// 구글 단추가 준 ID 토큰(credential)으로 로그인한다.
export async function signIn(credential) {
  const data = await post(`${AUTH}/accounts:signInWithIdp?key=${FIREBASE_API_KEY}`, {
    postBody: `id_token=${encodeURIComponent(credential)}&providerId=google.com`,
    requestUri: location.origin,
    returnSecureToken: true,
  });
  write({
    uid: data.localId,
    name: data.displayName ?? data.fullName ?? '',
    email: data.email ?? '',
    photo: data.photoUrl ?? '',
    idToken: data.idToken,
    refreshToken: data.refreshToken,
    expires: Date.now() + Number(data.expiresIn ?? 3600) * 1000,
    signedAt: Date.now(),
  });
  return account();
}

export function signOut() {
  write(null);
  try { localStorage.removeItem(SYNCED); } catch { /* 없음 */ }
}

// 쓸 수 있는 로그인 토큰. 5분 안에 끝나면 새로 받는다. 로그인이 풀렸으면 null
let refreshing = null;
export async function idToken() {
  const s = read();
  if (!s) return null;
  if (s.idToken && s.expires - Date.now() > 300000) return s.idToken;
  refreshing ??= post(`${TOKEN}?key=${FIREBASE_API_KEY}`, { grant_type: 'refresh_token', refresh_token: s.refreshToken }, true)
    .then((data) => {
      write({ ...read(), idToken: data.id_token, refreshToken: data.refresh_token, expires: Date.now() + Number(data.expires_in) * 1000 });
      return data.id_token;
    })
    .catch((error) => {
      // 계정이 지워졌거나 막혔으면 로그아웃한다. 인터넷 문제면 그대로 둔다.
      if (error instanceof AuthError && /TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN/.test(error.code)) signOut();
      throw error;
    })
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function db(path, { method = 'GET', body } = {}) {
  const token = await idToken();
  const s = read();
  if (!token || !s) throw new AuthError('SIGNED_OUT');
  const url = new URL(DATABASE_URL);
  url.pathname = `/users/${s.uid}${path}.json`;
  url.searchParams.set('auth', token);
  if (method !== 'GET') url.searchParams.set('print', 'silent');
  const res = await fetch(url, {
    method, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new AuthError(`DB ${res.status}`);
  return method === 'GET' ? res.json() : null;
}

// 계정에 둔 목록 요약은 데이터베이스 규칙에 맞게 고친다(할 일은 숫자 둘로).
const toCloud = (t) => {
  const c = { title: t.title, start: t.start, days: t.days, at: Math.round(t.at) || 0 };
  if (t.country) c.country = t.country;
  if (t.place) c.place = t.place.slice(0, 40);
  if (t.todo) [c.done, c.total] = t.todo;
  return c;
};
const fromCloud = (id, c) => ({ id, ...c, todo: Number.isInteger(c?.total) ? [c.done ?? 0, c.total] : null });

export async function cloudList() {
  const data = await db('/trips');
  return cleanList(Object.entries(data ?? {}).map(([id, c]) => fromCloud(id, c)));
}
export const putCloud = (t) => db(`/trips/${t.id}`, { method: 'PUT', body: toCloud(t) });
export const dropCloud = (id) => db(`/trips/${id}`, { method: 'DELETE' });
export const saveProfile = (p) => db('/profile', { method: 'PUT', body: { name: p.name.slice(0, 100), photo: p.photo.slice(0, 500) } });

export function syncedIds() {
  try { return JSON.parse(localStorage.getItem(SYNCED)) ?? []; } catch { return []; }
}
export function setSyncedIds(ids) {
  try { localStorage.setItem(SYNCED, JSON.stringify(ids)); } catch { /* 다음에 다시 맞춘다 */ }
}

// 계정 지우기: 계정의 목록을 지우고 로그인 계정도 지운다.
// 로그인한 지 오래되면 구글이 다시 로그인하라고 한다(CREDENTIAL_TOO_OLD_LOGIN_AGAIN).
export async function deleteAccount() {
  const token = await idToken();
  await db('', { method: 'DELETE' });
  await post(`${AUTH}/accounts:delete?key=${FIREBASE_API_KEY}`, { idToken: token });
  signOut();
}

// 카카오톡 같은 앱 안 브라우저에서는 구글이 로그인을 막는다.
export function inAppBrowser(ua = navigator.userAgent) {
  if (/KAKAOTALK/i.test(ua)) return 'kakao';
  if (/NAVER\(inapp|Line\/|Instagram|FBAN|FBAV|everytimeApp|DaumApps|SamsungBrowser\/[\d.]+ .*wv|; wv\)/i.test(ua)) return 'other';
  return null;
}
export const clientId = GOOGLE_CLIENT_ID;
