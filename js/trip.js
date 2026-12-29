// 화면과 무관한 일정 데이터 로직. 브라우저와 node 테스트에서 함께 쓴다.
import { isCountry } from './country.js';
import { coordsText, parseCoords } from './geo.js';

import { normalizeExpenses, normalizePeople } from './expenses.js';

export const KINDS = { move: '이동', stay: '숙소', food: '식사', see: '관광', free: '자유', idea: '일정 보관소' };
export const ZOOMS = { 0: '자동', 9: '섬 전체', 10: '여러 도시', 12: '한 도시', 14: '동네' };
// 일정 형식 버전. 3: 여행 경비. 서버는 낮은 버전의 저장을 받지 않아, 예전 앱이 모르는 내용을 지우지 못한다.
export const REVISION = 3;
export const MAX_DAYS = 60;
export const MAX_STOPS = 10;
const MAX_LIST = 200;
const DAY_MS = 86400000;

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v, max = MAX_LIST) => (Array.isArray(v) ? v.slice(0, max) : []);
const keepId = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : crypto.randomUUID());

export function safeUrl(v) {
  try {
    const url = new URL(v);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

export function isDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v);
}

export const addDays = (date, n) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export const diffDays = (from, to) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

export const weekday = (date) => '일월화수목금토'[new Date(`${date}T00:00:00Z`).getUTCDay()];

export const newDay = () => ({ id: crypto.randomUUID(), title: '', note: '', zoom: 0, items: [] });

// 직접 적은 시간을 읽는다. '930', '9:30', '1430', '14시 30분', '오후 2시', '2pm' 모두 된다.
// pm은 오전/오후 단추의 지금 값이다. 글자에 오전/오후가 있거나 13시 이상이면 그것을 따른다.
// 12시만 적으면 낮 12시로 본다. 비었으면 { time: '' }, 읽을 수 없으면 null.
export function parseClock(input, pm = false) {
  let s = String(input ?? '').toLowerCase()
    .replace(/[０-９：]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\s/g, '');
  if (!s) return { time: '', pm };
  let marked = null;
  if (/^(오전|am|a\.m\.)|(오전|am|a\.m\.)$/.test(s)) marked = false;
  if (/^(오후|pm|p\.m\.)|(오후|pm|p\.m\.)$/.test(s)) marked = true;
  s = s.replace(/오전|오후|a\.m\.|p\.m\.|am|pm/g, '').replace(/반$/, '30').replace(/분$/, '');
  const m = /^(\d{1,2})(?:[:.시h](\d{1,2})?)?$/.exec(s) ?? /^(\d{1,2})(\d{2})$/.exec(s);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  if (hour > 23 || minute > 59) return null;
  if (hour === 0 || hour >= 13) {
    if (marked === false && hour >= 13) return null;
    pm = hour >= 12;
  } else {
    pm = marked ?? (hour === 12 ? true : pm);
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  }
  return { time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, pm };
}

// 'HH:MM'을 오전/오후와 12시간 글자로. 예: '14:05' → { pm: true, text: '2:05' }
export function clockText(time) {
  const [h, m] = time.split(':').map(Number);
  return { pm: h >= 12, text: `${h % 12 || 12}:${String(m).padStart(2, '0')}` };
}

export function normalizeItem(raw = {}) {
  const at = parseCoords(text(raw.coords, 40));
  const coords = at ? coordsText(at) : ''; // 지도에서 고른 위치. 없으면 place로 찾는다.
  return {
    id: keepId(raw.id),
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time) ? raw.time : '',
    title: text(raw.title, 120) || '제목 없음',
    note: text(raw.note, 2000),
    kind: Object.hasOwn(KINDS, raw.kind) ? raw.kind : 'free',
    place: text(raw.place, 200) || coords,
    coords,
    url: safeUrl(text(raw.url, 1000)),
    image: /^[\w-]{1,40}$/.test(raw.image) ? raw.image : '', // 공유 일정에 올려 둔 참고 그림의 번호
    done: Boolean(raw.done),
    route: raw.route === undefined || Boolean(raw.route),
  };
}

// 일정 보관소 항목(kind: idea)은 아직 날짜를 정하지 않은 후보라서 하루 일정, 번호, 지도에서 뺀다.
export const isIdea = (item) => item.kind === 'idea';
export const planned = (items) => items.filter((i) => !isIdea(i));

// 시간순으로 정렬한다. 시간이 없는 항목은 바로 앞 항목에 붙어 다닌다.
export function sortItems(items) {
  let last = '';
  return items
    .map((item) => ({ item, key: (last = item.time || last) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ item }) => item);
}

// 저장소, 파일, 공유 링크에서 온 값은 모두 여기를 거친다.
export function normalizeTrip(raw) {
  if (!raw || typeof raw !== 'object' || !isDate(raw.start) || !list(raw.days).length) {
    throw new Error('일정 형식이 아닙니다');
  }
  const { name, lat, lon } = raw.spot ?? {};
  const hasSpot = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return {
    rev: REVISION,
    title: text(raw.title, 80) || '이름 없는 여행',
    start: raw.start,
    spot: hasSpot ? { name: text(name, 40), lat, lon } : null,
    // 정하지 않았으면 null(일본으로 본다)
    country: isCountry(raw.country) ? raw.country : null,
    days: list(raw.days, MAX_DAYS).map((d) => ({
      id: keepId(d?.id),
      title: text(d?.title, 80),
      note: text(d?.note, 500),
      zoom: Object.hasOwn(ZOOMS, d?.zoom) ? Number(d.zoom) : 0,
      items: sortItems(list(d?.items).map((i) => normalizeItem(i ?? {}))),
    })),
    todos: list(raw.todos)
      .map((t) => ({ id: keepId(t?.id), text: text(t?.text, 300), done: Boolean(t?.done) }))
      .filter((t) => t.text),
    // 여행 경비: 함께 쓰는 사람과 지출
    people: normalizePeople(raw.people),
    expenses: normalizeExpenses(raw.expenses),
  };
}

// 보관소 항목을 하루 일정의 한 자리에 넣는다. beforeId 앞에, 없으면 맨 끝에 둔다.
// 시간이 없으면 바로 앞 항목에 붙어 다니므로(sortItems) 놓은 자리가 그대로 유지된다.
export function placeAt(items, item, beforeId = null) {
  const rest = items.filter((i) => i.id !== item.id);
  const at = beforeId ? rest.findIndex((i) => i.id === beforeId) : -1;
  if (at < 0) rest.push(item);
  else rest.splice(at, 0, item);
  return sortItems(rest);
}

// 일정을 끌어 다른 자리로 옮긴다. 시간이 앞뒤 일정 사이에 맞으면 그대로 두고,
// 맞지 않으면 놓은 자리를 지키도록 시간을 비운다. { items, cleared }
export function moveInto(items, item, beforeId = null) {
  const rest = items.filter((i) => i.id !== item.id);
  let at = beforeId ? rest.findIndex((i) => i.id === beforeId) : -1;
  if (at < 0) at = rest.length;
  const timed = (i) => i.time && !isIdea(i);
  const prev = rest.slice(0, at).filter(timed).at(-1)?.time;
  const next = rest.slice(at).find(timed)?.time;
  const cleared = Boolean(item.time && ((prev && item.time < prev) || (next && item.time > next)));
  const moved = cleared ? { ...item, time: '' } : item;
  return { items: placeAt(rest, moved, rest[at]?.id ?? null), cleared };
}

export function resizeDays(days, count) {
  const size = Math.min(MAX_DAYS, Math.max(1, Math.trunc(count) || 1));
  return Array.from({ length: size }, (_, i) => days[i] ?? newDay());
}

// 오늘 일정에서 아직 시작하지 않은 첫 항목. 완료 표시한 것은 건너뛴다.
export const nextItem = (items, time) => items.find((i) => i.time && i.time >= time && !i.done) ?? null;

export function nowIn(timeZone, at = new Date()) {
  const [date, time] = new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(at).split(' ');
  return { date, time };
}

// 하루 경로에 들어갈 장소. 고른 위치가 있으면 이름 대신 좌표를 쓴다. 같은 곳이 이어지면 한 번만 센다.
export function routeStops(items) {
  return items.filter((i) => i.place && i.route).map((i) => i.coords || i.place).filter((p, i, all) => p !== all[i - 1]);
}

// API 키 없이 쓰는 구글 지도 삽입 주소. 구글이 문서로 보장하는 방식은 아니다.
export function mapEmbedUrl(stops, zoom) {
  const query = new URLSearchParams({ hl: 'ko', output: 'embed' });
  if (stops.length === 1) query.set('q', stops[0]);
  else {
    query.set('saddr', stops[0]);
    query.set('daddr', stops.slice(1, MAX_STOPS).join(' to:'));
    query.set('dirflg', 'd');
  }
  if (zoom) query.set('z', zoom);
  return `https://www.google.com/maps?${query}`;
}

// 번호 지도의 바탕. 중심과 확대 수준을 그대로 따른다.
export function mapBaseUrl([lat, lon], zoom) {
  const query = new URLSearchParams({ ll: `${lat.toFixed(6)},${lon.toFixed(6)}`, z: zoom, hl: 'ko', output: 'embed' });
  return `https://www.google.com/maps?${query}`;
}

const searchUrl = (query) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: 1, query })}`;

// 고른 위치가 있으면 그 근처에서 이름을 찾는다.
export const placeUrl = ({ place, coords }) => (coords && !parseCoords(place)
  ? `https://www.google.com/maps/search/${encodeURIComponent(place)}/@${coords},17z`
  : searchUrl(coords || place));

export function directionsUrl(stops) {
  if (stops.length === 1) return searchUrl(stops[0]);
  const used = stops.slice(0, MAX_STOPS);
  const query = new URLSearchParams({ api: 1, travelmode: 'driving', origin: used[0], destination: used.at(-1) });
  if (used.length > 2) query.set('waypoints', used.slice(1, -1).join('|'));
  return `https://www.google.com/maps/dir/?${query}`;
}

// 공유 링크: 키 이름과 id를 뺀 배열을 압축해 주소 뒤(#t=)에 붙인다.
const pack = (t) => [
  1, t.title, t.start, t.spot ? [t.spot.name, t.spot.lat, t.spot.lon] : 0,
  t.days.map((d) => [d.title, d.note, d.items.map((i) => [i.time, i.title, i.note, i.kind, i.place, i.url, i.done ? 1 : 0, i.route ? 1 : 0, i.coords]), d.zoom]),
  t.todos.map((x) => [x.text, x.done ? 1 : 0]),
  t.country ?? 0,
];

function unpack(p) {
  if (!Array.isArray(p) || p[0] !== 1) throw new Error('지원하지 않는 공유 링크입니다');
  const [, title, start, spot, days, todos, country] = p;
  return {
    title, start, country,
    spot: Array.isArray(spot) ? { name: spot[0], lat: spot[1], lon: spot[2] } : null,
    days: list(days).map((d) => ({
      title: d?.[0], note: d?.[1], zoom: d?.[3],
      items: list(d?.[2]).map((i) => {
        const [time, t, note, kind, place, url, done, route, coords] = list(i);
        return { time, title: t, note, kind, place, url, done, route, coords };
      }),
    })),
    todos: list(todos).map((t) => ({ text: t?.[0], done: t?.[1] })),
  };
}

export const sameTrip = (a, b) => JSON.stringify(pack(a)) === JSON.stringify(pack(b));

const through = async (bytes, stream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function encodeTrip(trip) {
  const bytes = await through(new TextEncoder().encode(JSON.stringify(pack(trip))), new CompressionStream('deflate'));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function decodeTrip(code) {
  if (code.length > 60000) throw new Error('공유 링크가 너무 깁니다');
  const bin = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = await through(Uint8Array.from(bin, (c) => c.charCodeAt(0)), new DecompressionStream('deflate'));
  return normalizeTrip(unpack(JSON.parse(new TextDecoder().decode(bytes))));
}
