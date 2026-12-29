// 여행 카드의 표지 사진. 이 기기에만 저장한다(일행에게는 보이지 않는다).
// 사진은 줄여서 JPEG data URL로 둔다. CSP가 data: 그림만 허용한다.
const KEY = 'baro-trip:cover:';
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
