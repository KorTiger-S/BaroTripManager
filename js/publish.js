// 공개 일정: 내 여행을 다른 사람이 구경하고 가져갈 수 있게 올리는 사본. 화면과 무관해 node 테스트에서도 쓴다.
// 공개하는 것: 여행 이름, 나라·도시, 며칠, 떠나는 달, 날짜별 일정(시간, 제목, 장소, 위치, 종류), 고른 테마,
// 닉네임, (고르면) 경비 총액과 분류별 합계. 메모, 관련 링크, 참고 그림, 완료 표시, 할 일, 멤버, 초대 링크,
// 지출 하나하나와 사람 이름은 절대 올리지 않는다.
import { countryOf, guessPlace, isCountry } from './country.js';
import { CATS } from './expenses.js';
import { visits } from './discover.js';
import { coordsText, parseCoords } from './geo.js';
import { KINDS, isIdea, sortItems } from './trip.js';

// 테마: 공개할 때 작성자가 고르고, 여행 홈에서 골라 본다.
export const THEMES = {
  food: '먹방 여행',
  parents: '부모님과 함께',
  kids: '아이와 함께',
  couple: '커플 여행',
  solo: '혼자 떠나는 여행',
  car: '렌터카 여행',
  budget: '가성비 여행',
  rest: '휴양',
  activity: '액티비티',
};
export const MAX_NICK = 20;
const MAX_SUMMARY = 120;
const MAX_ITEMS = 40;
const DAYS = 60;

const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (v) => (Number.isFinite(v) ? v : 0);
const PID = /^[\w-]{20,40}$/;
export const isPid = (id) => typeof id === 'string' && PID.test(id);

// 공개 번호: 시간순으로 정렬되는 앞부분 + 추측할 수 없는 뒷부분
export const newPid = (now = Date.now()) => now.toString(36).padStart(9, '0') + crypto.randomUUID().replaceAll('-', '').slice(0, 16);

// 2박 3일
export const nightsText = (days) => (days > 1 ? `${days - 1}박 ${days}일` : '당일치기');

// 하루를 한 줄로: 날 제목이 있으면 그것, 없으면 앞의 일정 이름 셋
export function daySummary(day) {
  const items = (day.items ?? []).filter((i) => !isIdea(i));
  const names = items.map((i) => i.title).filter((t) => t && t !== '제목 없음');
  const head = text(day.title, 80);
  const body = names.slice(0, 3).join(' · ') + (names.length > 3 ? ` 외 ${names.length - 3}곳` : '');
  return text(head ? (body ? `${head}: ${body}` : head) : body || '자유 일정', MAX_SUMMARY);
}

// 경비: 지출 하나하나가 아니라 총액과 분류별 합계, 나눈 사람 수만
export function costOf(trip) {
  const list = trip.expenses ?? [];
  if (!list.length) return null;
  const byCat = {};
  let total = 0;
  const heads = new Set();
  for (const e of list) {
    total += e.amount;
    byCat[e.cat] = (byCat[e.cat] ?? 0) + e.amount;
    for (const id of e.split) heads.add(id);
    if (e.payer) heads.add(e.payer);
  }
  const round = (n) => Math.round(n * 100) / 100;
  for (const k of Object.keys(byCat)) byCat[k] = round(byCat[k]);
  return { currency: countryOf(trip).currency, total: round(total), byCat, heads: Math.max(1, heads.size) };
}

// 내 여행 → 공개 사본 { info, plan }. info는 카드에, plan은 상세 화면과 가져오기에 쓴다.
export function toPublic(trip, { uid, nick, themes = [], withCost = false, now = Date.now() }) {
  const country = countryOf(trip);
  const days = trip.days.slice(0, DAYS);
  const plan = days.map((d) => ({
    title: text(d.title, 80),
    items: d.items.filter((i) => !isIdea(i)).slice(0, MAX_ITEMS).map((i) => {
      const item = { title: text(i.title, 120), kind: Object.hasOwn(KINDS, i.kind) ? i.kind : 'free' };
      if (i.time) item.time = i.time;
      if (i.place) item.place = text(i.place, 200);
      if (i.coords) item.coords = i.coords;
      return item;
    }),
  }));
  const info = {
    uid,
    nick: text(nick, MAX_NICK),
    title: text(trip.title, 80) || '이름 없는 여행',
    country: country.code,
    city: text(trip.spot?.name || guessPlace(trip.title) || country.name.replace(/\(.*\)/, ''), 40),
    days: days.length,
    month: trip.start.slice(0, 7),
    summary: days.map(daySummary),
    at: now,
    stops: plan.reduce((n, d) => n + d.items.length, 0),
  };
  const picked = themes.filter((t) => Object.hasOwn(THEMES, t));
  if (picked.length) info.themes = Object.fromEntries(picked.map((t) => [t, true]));
  const cost = withCost ? costOf(trip) : null;
  if (cost) info.cost = cost;
  return { info, plan };
}

// 서버에서 받은 공개 일정 목록을 믿을 수 있는 모양으로. 규칙이 검사하지만 한 번 더 거른다.
export function normalizeBoard(raw) {
  return Object.entries(raw && typeof raw === 'object' ? raw : {})
    .filter(([pid, v]) => isPid(pid) && v?.info && typeof v.info === 'object')
    .map(([pid, v]) => {
      const i = v.info;
      const cost = i.cost && Number.isFinite(i.cost.total) ? {
        currency: text(i.cost.currency, 3),
        total: i.cost.total,
        heads: Math.max(1, Math.trunc(num(i.cost.heads)) || 1),
        byCat: Object.fromEntries(Object.entries(i.cost.byCat ?? {}).filter(([k, n]) => Object.hasOwn(CATS, k) && Number.isFinite(n))),
      } : null;
      return {
        pid,
        uid: text(i.uid, 128),
        nick: text(i.nick, MAX_NICK) || '여행자',
        title: text(i.title, 80) || '이름 없는 여행',
        country: isCountry(i.country) ? i.country : 'JP',
        city: text(i.city, 40),
        days: Math.min(DAYS, Math.max(1, Math.trunc(num(i.days)) || 1)),
        month: /^\d{4}-\d{2}$/.test(i.month) ? i.month : '',
        summary: (Array.isArray(i.summary) ? i.summary : Object.values(i.summary ?? {})).map((s) => text(s, MAX_SUMMARY)).slice(0, DAYS),
        themes: Object.keys(i.themes ?? {}).filter((t) => Object.hasOwn(THEMES, t)),
        at: num(i.at),
        stops: Math.max(0, Math.trunc(num(i.stops))),
        cost,
        likes: Math.max(0, Math.trunc(num(v.likes))),
        saves: Math.max(0, Math.trunc(num(v.saves))),
        cover: Boolean(i.cover),
      };
    });
}

// 상세 화면과 가져오기에 쓰는 날짜별 일정
export function normalizePlan(raw) {
  return (Array.isArray(raw) ? raw : Object.values(raw ?? {})).slice(0, DAYS).map((d) => ({
    title: text(d?.title, 80),
    items: sortItems((Array.isArray(d?.items) ? d.items : Object.values(d?.items ?? {})).slice(0, MAX_ITEMS).map((i) => {
      const at = parseCoords(text(i?.coords, 40));
      return {
        time: /^([01]\d|2[0-3]):[0-5]\d$/.test(i?.time) ? i.time : '',
        title: text(i?.title, 120) || '제목 없음',
        kind: Object.hasOwn(KINDS, i?.kind) && i.kind !== 'idea' ? i.kind : 'free',
        place: text(i?.place, 200),
        coords: at ? coordsText(at) : '',
      };
    })),
  }));
}

// 공개 일정 → 내 새 여행(normalizeTrip에 넣을 값). 날짜는 가져오는 사람이 정한다.
export function fromPublic(entry, plan, { title, start }) {
  const first = plan.flatMap((d) => d.items).map((i) => parseCoords(i.coords)).find(Boolean);
  return {
    title: text(title, 80) || entry.title,
    start,
    country: entry.country,
    spot: first ? { name: entry.city, lat: first[0], lon: first[1] } : null,
    days: plan.map((d) => ({ title: d.title, items: d.items.map((i) => ({ ...i, route: Boolean(i.place) })) })),
    todos: [],
  };
}

// 요즘 인기: 좋아요와 저장(저장이 더 무겁다)을, 오래된 일정일수록 조금씩 낮춰 센다.
export function hotScore(e, now = Date.now()) {
  const ageDays = Math.max(0, (now - e.at) / 86400000);
  return (e.likes + 2 * e.saves + 1) / (ageDays + 2) ** 1.2;
}

export const SORTS = {
  hot: { name: '요즘 인기', by: (a, b, now) => hotScore(b, now) - hotScore(a, now) },
  likes: { name: '좋아요 많은 순', by: (a, b) => b.likes - a.likes || b.at - a.at },
  saves: { name: '저장 많은 순', by: (a, b) => b.saves - a.saves || b.at - a.at },
  recent: { name: '최근 공개된 순', by: (a, b) => b.at - a.at },
};

// 여행 홈 거르기: where(all/home/abroad), theme, dest(여행지), 검색어(제목·도시·나라·일정 요약)
export function filterBoard(list, { where = 'all', theme = '', dest = '', query = '' } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((e) => {
    if (where === 'home' && e.country !== 'KR') return false;
    if (where === 'abroad' && e.country === 'KR') return false;
    if (theme && !e.themes.includes(theme)) return false;
    if (dest && !visits(e, dest)) return false;
    if (!words.length) return true;
    const hay = `${e.title} ${e.city} ${countryOf(e).name} ${e.summary.join(' ')} ${e.themes.map((t) => THEMES[t]).join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
