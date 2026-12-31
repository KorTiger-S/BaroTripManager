// 여행 카드의 표지 사진. 공유 일정은 서버(images/cover)에도 두고, 이 기기에는 받아 둔 사본을 둔다.
// 사진은 줄여서 JPEG data URL로 둔다. CSP가 data: 그림만 허용한다.
const KEY = 'baro-trip:cover:';
const SYNCED = 'baro-trip:cover-synced:';
const MAX_W = 960;
const MAX_H = 640;

export function coverPhoto(id) {
  try { return localStorage.getItem(KEY + id); } catch { return null; }
}

// 저장하지 못하면(용량 부족 등) false
export function setCoverPhoto(id, url) {
  try {
    if (url) localStorage.setItem(KEY + id, url);
    else localStorage.removeItem(KEY + id);
    return true;
  } catch {
    return false;
  }
}

// 고른 사진 파일을 표지 크기로 줄인다. 그림이 아니거나 읽지 못하면 null.
export async function shrinkPhoto(file) {
  if (!file?.type?.startsWith('image/')) return null;
  const src = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
  if (!src) return null;
  const img = new Image();
  const ok = await new Promise((resolve) => { img.onload = () => resolve(true); img.onerror = () => resolve(false); img.src = src; });
  if (!ok || !img.naturalWidth) return null;
  const scale = Math.min(1, MAX_W / img.naturalWidth, MAX_H / img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  // 300KB 아래가 되도록 화질을 낮춘다.
  for (const q of [0.82, 0.7, 0.55]) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (url.length < 400000 || q === 0.55) return url;
  }
  return null;
}

// 이 기기의 사본이 서버와 맞춰진 적이 있는지. 서버에 없는데 맞춰진 적이 있으면 일행이 지운 것이다.
export function coverSynced(id) {
  try { return localStorage.getItem(SYNCED + id) === '1'; } catch { return false; }
}
export function markCoverSynced(id, on = true) {
  try {
    if (on) localStorage.setItem(SYNCED + id, '1');
    else localStorage.removeItem(SYNCED + id);
  } catch { /* 다음에 다시 맞춘다 */ }
}

// 여행 카드에 보일 멤버 얼굴. 이 기기에 두고, 목록을 볼 때 가끔 서버에서 새로 받는다.
const FACES = 'baro-trip:faces:';
export function cardFaces(id) {
  try {
    const v = JSON.parse(localStorage.getItem(FACES + id));
    return v && Array.isArray(v.list) ? v : null;
  } catch { return null; }
}
// members: 서버의 access/members 그대로({ uid: { role, name, photo, at } }) 또는 null
export function setCardFaces(id, members) {
  const all = Object.values(members ?? {})
    .filter((m) => m && typeof m.name === 'string')
    .sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : (a.at ?? 0) - (b.at ?? 0)));
  const v = { list: all.slice(0, 4).map((m) => ({ n: m.name.slice(0, 40), p: /^https:\/\//.test(m.photo ?? '') ? m.photo : '' })), total: all.length };
  try {
    if (all.length) localStorage.setItem(FACES + id, JSON.stringify(v));
    else localStorage.removeItem(FACES + id);
  } catch { /* 얼굴은 다음에 */ }
}

// 프로필 사진: 가운데를 정사각형으로 잘라 240×240으로 줄인다(서버 한도 100KB). 읽지 못하면 null.
export async function shrinkAvatar(file, size = 240) {
  if (!file?.type?.startsWith('image/')) return null;
  const src = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
  if (!src) return null;
  const img = new Image();
  const ok = await new Promise((resolve) => { img.onload = () => resolve(true); img.onerror = () => resolve(false); img.src = src; });
  if (!ok || !img.naturalWidth) return null;
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
  for (const q of [0.82, 0.7, 0.55]) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (url.length < 90000) return url;
  }
  return null;
}
