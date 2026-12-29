// 이 기기에서 열어 본 공유 일정 목록. 일정 내용은 서버에 있고, 여기에는 목록에 보일 요약만 둔다.
import { ROOM_ID } from './sync.js';
import { addDays, diffDays, isDate } from './trip.js';

const KEY = 'baro-trip:list';
const MAX = 50;

// 이름, 날짜가 이상한 항목은 버린다. 다른 기기나 예전 버전이 남긴 값일 수 있다.
export function cleanList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw.filter((t) => t && ROOM_ID.test(t.id) && isDate(t.start) && Number.isInteger(t.days) && t.days > 0
    && typeof t.title === 'string' && !seen.has(t.id) && seen.add(t.id)).slice(0, MAX)
    .map(({ id, title, start, days, at, country, place, todo }) => ({
      id, title, start, days, at: Number.isFinite(at) ? at : 0,
      country: typeof country === 'string' && /^[A-Z]{2}$/.test(country) ? country : null,
      place: typeof place === 'string' ? place.slice(0, 40) : null,
      todo: Array.isArray(todo) && todo.length === 2 && todo.every(Number.isInteger) ? todo : null,
    }));
}

export function readList() {
  try {
    return cleanList(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return [];
  }
}

// 목록이 바뀌면 알려 줄 곳(로그인했을 때 계정에 올리기). 바뀐 항목과 지운 번호를 넘긴다.
let listener = null;
export function onListChange(fn) { listener = fn; }

export function writeList(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 목록에 안 남을 뿐 일정은 열린다 */ }
}

// 목록 카드에 보일 요약: 이름, 날짜, 나라, 장소(날씨 장소), 할 일 [끝낸 수, 전체 수]
export const summary = (id, trip, at = Date.now()) => ({
  id, title: trip.title, start: trip.start, days: trip.days.length, at,
  country: trip.country ?? null,
  place: trip.spot?.name ?? null,
  todo: [trip.todos.filter((t) => t.done).length, trip.todos.length],
});
const SAME = ['title', 'start', 'days', 'country', 'place'];

// 열어 본 일정을 목록에 넣거나 요약을 새로 고친다. 바뀐 게 없으면 저장하지 않는다.
export function remember(entry) {
  const list = readList();
  const old = list.find((t) => t.id === entry.id);
  if (old && SAME.every((k) => old[k] === entry[k]) && String(old.todo) === String(entry.todo)
    && entry.at - old.at < 60000) return;
  writeList(cleanList([entry, ...list.filter((t) => t.id !== entry.id)]));
  listener?.({ put: readList().find((t) => t.id === entry.id) ?? null });
}

export const known = (id) => readList().some((t) => t.id === id);

export function dropTrip(id) {
  writeList(readList().filter((t) => t.id !== id));
  listener?.({ drop: id });
}

// 다가오는 여행과 여행 중인 것을 날짜순으로 먼저, 다녀온 여행은 최근 것부터 뒤에 둔다.
export function arrange(list, today) {
  const ended = (t) => diffDays(addDays(t.start, t.days - 1), today) > 0;
  const coming = list.filter((t) => !ended(t)).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : b.at - a.at));
  const past = list.filter(ended).sort((a, b) => (a.start > b.start ? -1 : a.start < b.start ? 1 : b.at - a.at));
  return { coming, past };
}

// 여행까지 남은 날. 'D-3', '2일차', '다녀옴'
export function countdown(start, days, today) {
  const until = diffDays(today, start);
  return until > 0 ? `D-${until}` : -until < days ? `${1 - until}일차` : '다녀옴';
}

// 링크로 열리는 무작위 번호. 이 번호를 알아야만 일정을 보고 고칠 수 있다.
export function newRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
}

// 계정의 목록과 이 기기의 목록 합치기.
// synced: 이 기기가 지난번에 계정과 맞춘 여행 번호들. 그중 계정에 없는 것은 다른 기기에서 뺀 것이므로 여기서도 뺀다.
// 계정에 없고 맞춘 적도 없는 것은 이 기기에서 새로 연 것이므로 계정에 올린다.
// 같은 여행은 최근에 연(at) 쪽 요약을 쓴다. { list, upload }
export function mergeLists(local, cloud, synced = []) {
  const known = new Set(synced);
  const byId = new Map(cloud.map((t) => [t.id, t]));
  const upload = [];
  for (const t of local) {
    const c = byId.get(t.id);
    if (c) {
      if (t.at > c.at) { byId.set(t.id, t); upload.push(t); }
    } else if (!known.has(t.id)) {
      byId.set(t.id, t);
      upload.push(t);
    }
  }
  return { list: cleanList([...byId.values()].sort((a, b) => b.at - a.at)), upload };
}
