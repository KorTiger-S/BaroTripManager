// 장소 이름을 좌표로 바꾼다. 자주 쓰는 장소는 seed.js에 있고, 나머지는 OpenStreetMap 자료에서 찾는다.
// Photon은 일본어와 영어 이름을, Nominatim은 한국어 이름까지 찾는다.
import { PLACES } from './seed.js';
import { distanceKm, parseCoords } from './geo.js';

const KEY = 'baro-trip:places';
const TIMEOUT_MS = 10000;
const NEAR_KM = 300;
const NOMINATIM_GAP_MS = 1100; // 이용 규칙: 1초에 한 번까지
const pending = new Set();
const failed = new Set();
let found = {};
try { found = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* 없으면 새로 찾는다 */ }

// 좌표, undefined(아직 모름), null(못 찾음)
export function locate({ place, coords }) {
  const known = parseCoords(coords)
    ?? parseCoords(place)
    ?? (Object.hasOwn(PLACES, place) ? PLACES[place] : null)
    ?? (Object.hasOwn(found, place) ? parseCoords(String(found[place])) : null);
  return known ?? (failed.has(place) ? null : undefined);
}

async function getJson(url, options) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`장소 검색 실패 (${res.status})`);
  return res.json();
}

async function photon(q, near) {
  const query = new URLSearchParams({ q, limit: 6, ...(near && { lat: near.lat, lon: near.lon }) });
  const { features } = await getJson(`https://photon.komoot.io/api/?${query}`);
  return features.map(({ properties: p, geometry: { coordinates: [lon, lat] } }) => ({
    name: p.name ?? q,
    detail: [p.state, p.city, p.district, p.street].filter(Boolean).join(' '),
    at: [lat, lon],
  }));
}

let turn = Promise.resolve();
async function nominatim(q, near) {
  const before = turn;
  let done;
  turn = new Promise((resolve) => { done = resolve; });
  await before;
  setTimeout(done, NOMINATIM_GAP_MS);
  const query = new URLSearchParams({ q, format: 'jsonv2', limit: 10, 'accept-language': 'ko,ja,en' });
  // 여행지 근처를 먼저 보여 준다.
  if (near) query.set('viewbox', [near.lon - 1.5, near.lat + 1.5, near.lon + 1.5, near.lat - 1.5].join());
  // 이용 규칙에 따라 어느 사이트에서 찾는지 알린다. 초대 링크의 열쇠는 들어가지 않는다.
  const rows = await getJson(`https://nominatim.openstreetmap.org/search?${query}`, { referrerPolicy: 'strict-origin' });
  return rows.map((row) => {
    const [first, ...rest] = row.display_name.split(', ');
    return {
      name: row.name || first,
      detail: rest.filter((part) => !/^[\d-]+$/.test(part)).slice(0, -1).reverse().join(' '),
      at: [Number(row.lat), Number(row.lon)],
    };
  });
}

// 일정 창에서 직접 찾을 때. 여행지 근처에 있으면 먼 곳은 빼고, 같은 이름이 가까이 여럿이면 하나만 남긴다.
export async function searchPlaces(query, near) {
  let results = await nominatim(query, near).catch(() => null);
  if (!results?.length) results = await photon(query, near).catch((error) => { if (!results) throw error; return []; });
  const close = near ? results.filter((r) => distanceKm(r.at, [near.lat, near.lon]) < NEAR_KM) : [];
  return (close.length ? close : results)
    .filter((r, i, all) => !all.slice(0, i).some((o) => o.name === r.name && distanceKm(o.at, r.at) < 2))
    .slice(0, close.length ? 6 : 3);
}

// 위치를 고르지 않은 일정은 첫 결과를 쓴다. 새로 찾았거나 못 찾은 것이 확정되면 true
export async function lookUp(place, near) {
  if (pending.has(place) || !navigator.onLine) return false;
  pending.add(place);
  let best;
  for (const search of [photon, nominatim]) {
    best ??= (await search(place, near).catch(() => []))[0];
  }
  if (best) {
    found[place] = best.at.join();
    try { localStorage.setItem(KEY, JSON.stringify(found)); } catch { /* 저장 못 해도 이번에는 쓸 수 있다 */ }
  } else {
    failed.add(place);
  }
  pending.delete(place);
  return true;
}

export const retryFailed = () => failed.clear();
