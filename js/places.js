// 지도 검색어를 좌표로 바꾼다. 기본 일정의 장소는 seed.js에 있고, 나머지는 Photon에서 한 번만 찾는다.
import { PLACES } from './seed.js';
import { parseCoords } from './geo.js';

const KEY = 'baro-trip:places';
const pending = new Set();
const failed = new Set();
let found = {};
try { found = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* 없으면 새로 찾는다 */ }

// 좌표, undefined(아직 모름), null(못 찾음)
export function locate(place) {
  const known = parseCoords(place)
    ?? (Object.hasOwn(PLACES, place) ? PLACES[place] : null)
    ?? (Object.hasOwn(found, place) ? parseCoords(String(found[place])) : null);
  return known ?? (failed.has(place) ? null : undefined);
}

// 새로 찾았거나 못 찾은 것이 확정되면 true
export async function lookUp(place, near) {
  if (pending.has(place) || !navigator.onLine) return false;
  pending.add(place);
  const query = new URLSearchParams({ q: place, limit: 1, ...(near && { lat: near.lat, lon: near.lon }) });
  try {
    const res = await fetch(`https://photon.komoot.io/api/?${query}`);
    const [lon, lat] = (await res.json()).features[0].geometry.coordinates;
    found[place] = `${lat}, ${lon}`;
    try { localStorage.setItem(KEY, JSON.stringify(found)); } catch { /* 저장 못 해도 이번에는 쓸 수 있다 */ }
  } catch {
    failed.add(place);
  }
  pending.delete(place);
  return true;
}

export const retryFailed = () => failed.clear();
