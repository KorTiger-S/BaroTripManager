import {
  KINDS, MAX_STOPS, ZOOMS, addDays, decodeTrip, diffDays, directionsUrl, encodeTrip, mapEmbedUrl, mapBaseUrl,
  clockText, isIdea, nextItem, parseClock, moveInto, normalizeItem, normalizeTrip, nowIn, placeUrl, planned, resizeDays, routeStops, sameTrip, sortItems, weekday,
} from './trip.js';
import { SEED, upgradeSaved } from './seed.js';
import { h } from './dom.js';
import { align, drawEvents } from './eventmap.js';
import { eventStops } from './geo.js';
import { pannable, zoomView } from './pan.js';
import { closePicker, openPicker } from './picker.js';
import { locate, lookUp, retryFailed } from './places.js';
import { loadForecast } from './weather.js';
import { cachedRate, formatNumber, loadRate, myRate, parseAmount, setMyRate, toWon } from './money.js';
import {
  COUNTRIES, countryOf, coverOf, flagOf, guessCountry, guessPlace, needsMoney, quickAmounts, shortAmount, zoneOf,
} from './country.js';
import { describeChange } from './tree.js';
import {
  ROOM_ID, cachedRoom, canSync, createRoom, getCover, getMembers, openRoom, putCover, sendFeedback, warmUp,
} from './sync.js';
import {
  account, AuthError, canLogin, clientId, cloudList, deleteAccount, dropCloud, inAppBrowser, putCloud,
  saveProfile, setSyncedIds, signIn, signOut, syncedIds,
} from './account.js';
import { cardFaces, coverPhoto, coverSynced, setCardFaces, markCoverSynced, setCoverPhoto, shrinkPhoto } from './covers.js';
import { CATS, digitsOf, settle } from './expenses.js';
import { initExplore, openPublish, publishNote, publishedEntry, renderHome, renderPub, renderUser } from './explore.js';
import { askProfileAfterLogin, initProfile, myProfile, openProfile, refreshCreators } from './profile.js';
import { qrPath, tripText } from './share.js';
import { forgetMe } from './community.js';
import { DESTS, destOf, destsOf } from './discover.js';
import { SPOTS } from './spots.js';
import { PHOTOS, photoFor } from './photos.js';
import { defaultPacking, GROUPS, mergeDefaults, readPacking, writePacking } from './packing.js';
import {
  arrange, countdown, dropTrip, known, mergeLists, newRoomId, onListChange, readList, remember, summary, writeList,
} from './library.js';

const STORE = 'baro-trip:v1';
const RESUME = 'baro-trip:day';
const FOLD = 'baro-trip:fold:';
// 오늘이 며칠인지는 여행하는 나라의 시간으로 본다.
// 이 여행의 현지 시간대(시간대가 여럿인 나라는 도시에 따라)
const zone = () => zoneOf(trip);
const $ = (id) => document.getElementById(id);

function readSaved() {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? normalizeTrip(upgradeSaved(JSON.parse(raw))) : null;
  } catch {
    return null;
  }
}

// saved가 null이면 아직 고친 적이 없는 기기라서 seed.js의 최신 일정을 보여준다.
let saved = readSaved();
let trip = saved ?? normalizeTrip(SEED);
let forecast = null;
let resumeDay = takeResumeDay();
let roomStatus = '';
let room = null; // 전용 링크로 함께 보는 중이면 sync.js의 방, 아니면 null
let selected = initialDay();

// 새 버전으로 바꾸느라 화면을 다시 열었으면 보던 날짜로 돌아간다.
function takeResumeDay() {
  try {
    const day = sessionStorage.getItem(RESUME);
    sessionStorage.removeItem(RESUME);
    return day === null ? null : Number(day);
  } catch {
    return null;
  }
}

function initialDay() {
  if (resumeDay !== null && resumeDay < trip.days.length) return resumeDay;
  const i = diffDays(trip.start, nowIn(zone()).date);
  return i >= 0 && i < trip.days.length ? i : 0;
}

const dateOf = (i) => addDays(trip.start, i);
const short = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
const full = (date) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 ${weekday(date)}요일`;

/* ---------- 저장 ---------- */

function persist() {
  try {
    if (saved) localStorage.setItem(STORE, JSON.stringify(saved));
    else localStorage.removeItem(STORE);
    return true;
  } catch {
    return false;
  }
}

// next가 null이면 처음 일정으로 되돌린다.
// money: 경비 기록. 보기 전용 멤버도 경비는 적을 수 있다(서버가 멤버인지 확인한다).
function commit(next, { message = '', undo = false, day = selected, money = false } = {}) {
  if (room && readOnly() && !money) {
    toast('보기 전용 멤버라 고칠 수 없습니다. 여행 주인에게 편집 권한을 부탁해 주세요.');
    render();
    return;
  }
  if (room) {
    const text = describeChange(trip, next);
    selected = day;
    const reverse = room.save(next, text);
    render();
    if (message) toast(message, undo && reverse ? () => !readOnly() && room?.push(reverse, `되돌림: ${text}`) : null);
    return;
  }
  const before = { trip, saved, selected };
  const apply = (state) => {
    const spotChanged = JSON.stringify(state.trip.spot) !== JSON.stringify(trip.spot);
    ({ trip, saved, selected } = state);
    const ok = persist();
    render();
    if (spotChanged) refreshForecast();
    return ok;
  };
  const ok = apply({ trip: next ?? normalizeTrip(SEED), saved: next, selected: day });
  if (!ok) toast('이 브라우저에 저장하지 못했습니다. 파일로 저장해 두세요.');
  else if (message) toast(message, undo ? () => apply(before) : null);
}

function change(fn, options) {
  const next = structuredClone(trip);
  fn(next);
  commit(next, options);
}

let toastTimer;
function toast(message, undo = null) {
  const [label, button] = $('toast').children;
  label.textContent = message;
  button.hidden = !undo;
  button.onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 8000 : 4000);
}

/* ---------- 화면 ---------- */

const LIST = '#trips';
const HOME = '#home';
// 주소가 일정이 아닌 화면을 가리키는지(공유 일정을 받는 동안 주소를 #r=로 바꾸지 않는다)
const browsing = () => location.hash === LIST || location.hash === HOME || /^#[pdu]=/.test(location.hash);
// 일정이 아닌 화면(여행 홈, 공개 일정, 내 여행)을 보는 중
const listing = () => document.body.classList.contains('listing');

function render() {
  if (listing() || document.body.classList.contains('waiting')) return;
  const focusKey = document.activeElement?.dataset?.key;
  selected = Math.min(selected, trip.days.length - 1);
  renderHeader();
  renderCountry();
  renderPackingTile();
  renderDays();
  renderDay();
  renderTodos();
  renderExpenses();
  renderIdeas();
  if (focusKey) document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
}

function renderHeader() {
  const last = dateOf(trip.days.length - 1);
  const until = diffDays(nowIn(zone()).date, trip.start);
  const left = trip.todos.filter((t) => !t.done).length;
  document.title = `${trip.title} - 바로트립`;
  $('trip-title').textContent = trip.title;
  $('trip-dates').textContent =
    `${trip.start.slice(0, 4)}년 ${short(trip.start)}(${weekday(trip.start)}) ~ ${short(last)}(${weekday(last)})`;
  $('dday').textContent = until > 0 ? `D-${until}` : -until < trip.days.length ? `${1 - until}일차` : '다녀옴';
  $('todo-jump').textContent = left ? `할 일 ${left}개 남음` : trip.todos.length ? '할 일 모두 완료' : '할 일 추가';
  // 표지 사진이 있으면 하늘 그림 대신 머리말 배경으로 쓴다.
  const photo = coverPhoto(room?.id ?? 'local');
  const face = document.querySelector('.sign .sign-face');
  face.classList.toggle('has-photo', Boolean(photo));
  if (photo) face.style.setProperty('--photo', `url("${photo}")`);
  else face.style.removeProperty('--photo');
}

function renderDays() {
  const today = nowIn(zone()).date;
  const { scrollLeft } = $('days');
  $('days').replaceChildren(...trip.days.map((_, i) => {
    const date = dateOf(i);
    const tab = h('button', {
      type: 'button',
      className: 'day-tab',
      key: `day-${i}`,
      'aria-pressed': String(i === selected),
      'aria-label': `${i + 1}일차, ${full(date)}${date === today ? ', 오늘' : ''}`,
      onclick: () => { selected = i; resumeDay = null; render(); },
    },
    h('b', { className: 'tab-day' }, short(date)),
    h('span', { className: 'tab-date' }, `${i + 1}일차 ${weekday(date)}`));
    tab.classList.toggle('today', date === today);
    return tab;
  }));
  $('days').scrollLeft = scrollLeft;
  const active = $('days').children[selected];
  const left = active.offsetLeft - $('days').offsetLeft;
  if (left < scrollLeft || left + active.offsetWidth > scrollLeft + $('days').clientWidth) {
    $('days').scrollLeft = left - ($('days').clientWidth - active.offsetWidth) / 2;
  }
}

function renderDay() {
  const day = { ...trip.days[selected], items: planned(trip.days[selected].items) };
  const date = dateOf(selected);
  const now = nowIn(zone());
  const next = date === now.date ? nextItem(day.items, now.time) : null;
  // 제목을 붙이지 않은 날은 날짜를 제목으로 쓴다.
  $('day-date').textContent = day.title ? `${selected + 1}일차, ${full(date)}` : `${selected + 1}일차`;
  $('day-title').textContent = day.title || full(date);
  $('day-note').textContent = day.note;
  $('empty').hidden = day.items.length > 0;
  // 빈 날에는 안내 상자의 단추 하나만 둔다. 여행 전체가 비었으면 일행 초대도 함께 권한다.
  $('add-item').hidden = !day.items.length;
  $('empty-invite').hidden = trip.days.some((d) => d.items.length);
  $('timeline').hidden = day.items.length === 0;
  const stops = eventStops(day.items, locate);
  const numbers = new Map(stops.map((s) => [s.item.id, s.n]));
  $('timeline').replaceChildren(...day.items.map((item) => itemRow(item, item === next, numbers.get(item.id))));
  renderMap(day, stops, next);
  for (const { item, at } of stops) {
    if (at === undefined) lookUp(item.place, trip.spot).then((settled) => { if (settled) render(); });
  }
  renderWeather();
}

let mapMode = 'events';
let moved = null; // 손으로 움직인 번호 지도의 범위와 날짜. null이면 모든 일정이 보이게 맞춘다.
let drawn = null; // 번호를 그려 둔 범위
let shown = null; // 지금 보이는 범위

const dragging = pannable($('map-pan'), $('map'), { getView: () => shown, onMove: follow, onEnd: moveMap });

// 번호와 지도를 보이는 범위에 맞춰 함께 옮긴다.
function follow(view) {
  shown = view;
  align($('map-pins'), drawn, view);
  for (const frame of $('map-base').children) align(frame, frame.view, view);
}

function moveMap(view) {
  moved = view && { ...view, day: trip.days[selected].id };
  if (view) follow(view);
  render();
}

function renderMap(day, stops, next) {
  if (dragging()) return; // 손을 떼면 다시 그린다.
  const events = mapMode === 'events';
  const route = routeStops(day.items);
  const located = stops.filter((s) => s.at);
  const usable = navigator.onLine && (events ? located : route).length > 0;

  $('route').hidden = day.items.length === 0;
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mapMode));
  }
  for (const link of [$('directions'), $('map-open')]) {
    link.hidden = !route.length;
    if (route.length) link.href = directionsUrl(route);
  }
  $('map').hidden = !usable;
  $('map').classList.toggle('events', events);
  $('map-note').textContent = mapNote(stops, route, events);
  $('map-retry').hidden = !usable;
  $('zoom-field').hidden = events || !usable;
  $('zoom').value = day.zoom;

  if (!usable || !events) $('map-pins').replaceChildren();
  if (!usable) {
    showBase('');
  } else if (events) {
    const { clientWidth: width, clientHeight: height } = $('map');
    if (moved?.day !== day.id) moved = null;
    $('map-fit').hidden = !moved;
    drawn = drawEvents($('map-pins'), located, { width, height, moved, nextId: next?.id, onPick: showItem });
    shown = drawn;
    showBase(mapBaseUrl(drawn.center, drawn.zoom), `${day.id} ${width}x${height}`, drawn);
    follow(drawn);
  } else {
    showBase(mapEmbedUrl(route, day.zoom));
  }
}

function mapNote(stops, route, events) {
  if (!stops.length) return '일정에 장소를 넣으면 지도가 나타납니다.';
  if (!navigator.onLine) return '인터넷에 연결되면 지도가 나타납니다.';
  if (!events) return route.length > MAX_STOPS ? `장소가 많아 앞의 ${MAX_STOPS}곳만 표시합니다.` : '';
  const lost = stops.filter((s) => s.at === null).map((s) => `${s.n}번 ${s.item.title}`);
  if (lost.length) return `위치를 찾지 못한 일정: ${lost.join(', ')}. 수정을 눌러 위치를 골라 주세요.`;
  return '선은 방문 순서이고 실제 도로가 아닙니다. 지도를 끌면 움직이고, 두 손가락을 벌리면 확대됩니다.';
}

// 주소나 크기가 바뀔 때만 다시 불러온다. src를 바꾸면 뒤로 가기 기록이 쌓여서 iframe을 새로 넣는다.
// 번호 지도는 scene(날짜와 크기)이 그대로면 새 지도가 다 뜰 때까지 이전 지도를 깔아 둔다.
let baseTimer;
function showBase(src, scene = '', view = null) {
  const base = $('map-base');
  const key = src && `${src} ${scene}`;
  if ((base.dataset.key ?? '') === key) return;
  clearTimeout(baseTimer);
  mapFailed = false;
  const keep = view && base.dataset.scene === scene && base.children.length > 0;
  Object.assign(base.dataset, { key, scene });
  if (!keep) base.replaceChildren();
  if (!src) return;
  const load = () => {
    const frame = h('iframe', { src, title: `${selected + 1}일차 지도`, allowFullscreen: true });
    frame.view = view;
    frame.className = keep ? 'loading' : '';
    frame.onload = () => {
      mapFailed = !connected();
      if (keep && !mapFailed) setTimeout(() => {
        while (frame.previousSibling) frame.previousSibling.remove();
        frame.className = '';
      }, 300);
    };
    if (view) align(frame, view, shown);
    base.append(frame);
  };
  if (keep) baseTimer = setTimeout(load, 350); // 이어서 끌 때마다 불러오지 않는다.
  else load();
}

// 신호가 약할 때 실패한 지도는 저절로 다시 뜨지 않는다. 연결이 돌아오면 새로 불러온다.
let mapFailed = false;
const connected = () => navigator.onLine && (!room || roomStatus === 'live');

function reloadMap() {
  Object.assign($('map-base').dataset, { key: '', scene: '' });
  render();
}

function showItem(item) {
  const row = document.querySelector(`[data-key="done-${item.id}"]`).closest('li');
  row.scrollIntoView({ block: 'center' });
  row.classList.add('picked');
  setTimeout(() => row.classList.remove('picked'), 2000);
}

function renderWeather() {
  const w = trip.spot && forecast?.days[dateOf(selected)];
  $('weather').textContent = w ? [
    `${trip.spot.name} ${w.label}`,
    `${Math.round(w.min)}~${Math.round(w.max)}°C`,
    w.chance != null && `비 올 확률 ${w.chance}%`,
    w.rain >= 0.5 && `강수량 ${Math.round(w.rain)}mm`,
  ].filter(Boolean).join(', ') : '';
}

function itemLinks(item) {
  const links = [];
  if (item.place) {
    links.push(h('a', {
      href: placeUrl(item),
      target: '_blank',
      rel: 'noopener',
      'aria-label': `${item.title} 지도`,
    }, '지도'));
  }
  if (item.image) {
    links.push(h('button', {
      type: 'button', className: 'room-only', key: `image-${item.id}`, 'aria-label': `${item.title} 참고 그림`, 'aria-haspopup': 'dialog', onclick: () => openImage(item),
    }, '참고 그림'));
  }
  if (item.url) {
    links.push(h('a', {
      href: item.url, target: '_blank', rel: 'noopener', 'aria-label': `${item.title} 안내 페이지`,
    }, '안내 페이지'));
  }
  if (!isIdea(item)) {
    links.push(h('button', {
      type: 'button', className: 'to-ideas', key: `shelve-${item.id}`, 'aria-label': `${item.title} 일정 보관소로 옮기기`, onclick: () => toIdeas(item.id),
    }, '보관소로'));
  }
  links.push(h('button', {
    type: 'button', key: `edit-${item.id}`, 'aria-label': `${item.title} 수정`, onclick: () => openItem(item),
  }, '수정'));
  return links;
}

function itemRow(item, isNext, number) {
  const row = h('li', { className: `stop ${item.kind}`, 'data-id': item.id, draggable: fineMouse.matches },
    item.time ? h('time', { dateTime: item.time }, item.time) : h('span', { className: 'no-time' }, '시간 미정'),
    h('button', {
      type: 'button',
      className: number ? 'marker numbered' : 'marker',
      key: `done-${item.id}`,
      'aria-pressed': String(item.done),
      'aria-label': `${item.title} 완료`,
      onclick: () => change((t) => { const i = find(t, item.id); i.done = !i.done; }),
    }, number ? String(number) : null),
    h('div', { className: 'stop-body' },
      h('p', { className: 'kind' }, KINDS[item.kind], isNext ? h('span', { className: 'next' }, '다음 일정') : null),
      h('div', { className: 'stop-head' }, h('h3', {}, item.title), h('div', { className: 'links' }, ...itemLinks(item))),
      item.note ? h('p', { className: 'note' }, item.note) : null));
  row.classList.toggle('done', item.done);
  return row;
}

const find = (t, id) => t.days.flatMap((d) => d.items).find((i) => i.id === id);

function renderTodos() {
  const done = trip.todos.filter((t) => t.done).length;
  $('todo-count').textContent = trip.todos.length ? `${done} / ${trip.todos.length}` : '';
  $('todo-list').replaceChildren(...trip.todos.map((todo) => h('li', { 'data-id': todo.id, draggable: fineMouse.matches },
    h('label', {},
      h('input', {
        type: 'checkbox',
        checked: todo.done,
        key: `todo-${todo.id}`,
        onchange: () => change((t) => { const x = t.todos.find((y) => y.id === todo.id); x.done = !x.done; }),
      }),
      h('span', {}, todo.text)),
    h('button', {
      type: 'button',
      className: 'remove',
      'aria-label': `${todo.text} 삭제`,
      onclick: () => change((t) => { t.todos = t.todos.filter((y) => y.id !== todo.id); },
        { message: '할 일을 지웠습니다.', undo: true }),
    }, '삭제'))));
}

// 일정 보관소: 여행 전체의 후보를 한 목록으로 보인다. 항목은 데이터상 어느 하루에 붙어 있지만 화면에는 날짜 없이 보인다.
function renderIdeas() {
  const ideas = trip.days.flatMap((d) => d.items.filter(isIdea));
  $('idea-count').textContent = ideas.length ? String(ideas.length) : '';
  $('idea-empty').hidden = ideas.length > 0;
  $('idea-drag-hint').hidden = !ideas.length;
  $('idea-drag-hint').textContent = fineMouse.matches
    ? '끌어서 일정의 원하는 자리나 날짜 탭에 놓으면 바로 들어갑니다.'
    : '길게 누른 채 끌어서 일정의 원하는 자리나 위쪽 날짜 탭에 놓으면 바로 들어갑니다.';
  $('idea-list').replaceChildren(...ideas.map((item) => h('li', { 'data-id': item.id, draggable: fineMouse.matches },
    h('div', { className: 'idea-main' },
      h('h3', {}, item.title),
      item.place ? h('p', { className: 'idea-place ico-pin' }, item.place.length > 60 ? `${item.place.slice(0, 60)}…` : item.place) : null,
      item.note ? h('p', { className: 'note' }, item.note) : null,
      h('div', { className: 'links' }, ...itemLinks(item))),
    h('button', {
      type: 'button', className: 'place-in', key: `plan-${item.id}`, 'aria-label': `${item.title} 일정에 넣기`,
      onclick: () => openItem(item, { kind: shelvedKind(item.id) }),
    }, '일정에 넣기'))));
}

// 접어 둔 상자는 이 기기에서 다음에 열 때도 접혀 있다.
for (const box of document.querySelectorAll('details[id]')) {
  try { box.open = !localStorage.getItem(FOLD + box.id); } catch { /* 펼친 채로 둔다 */ }
  box.ontoggle = () => {
    try {
      if (box.open) localStorage.removeItem(FOLD + box.id);
      else localStorage.setItem(FOLD + box.id, '1');
    } catch { /* 기억하지 못할 뿐 접히기는 한다 */ }
  };
}
$('idea-add').onclick = () => openItem(null, { kind: 'idea' });

/* ---------- 추천 관광지 불러오기 ---------- */
// 바로트립이 여행지마다 준비한 가 볼 곳(js/spots.js)을 목록으로 보고 골라 일정 보관소에 담는다.

// 고를 여행지: 이 여행(이름·날씨 장소·일정에 나오는 곳), 같은 나라, 다른 여행지 순
function spotGroups() {
  const code = countryOf(trip).code;
  const mine = destsOf({
    country: code, city: trip.spot?.name ?? '', title: trip.title,
    summary: trip.days.flatMap((d) => d.items.map((i) => `${i.title} ${i.place}`)),
  });
  const same = DESTS.filter((d) => d.country === code && !mine.includes(d.key)).map((d) => d.key);
  const rest = DESTS.filter((d) => d.country !== code).map((d) => d.key);
  return [['이 여행', mine], [`${countryOf(trip).name.replace(/\(.*\)/, '')}의 다른 여행지`, same], ['다른 나라 여행지', rest]]
    .filter(([, keys]) => keys.length);
}
function drawSpots(key) {
  const have = new Set(trip.days.flatMap((d) => d.items.map((i) => i.title)));
  $('spots-list').replaceChildren(...SPOTS[key].map((s, i) => h('li', {},
    h('label', {},
      h('input', { type: 'checkbox', name: 'spot', value: String(i), checked: !have.has(s.title), disabled: have.has(s.title) }),
      h('span', { className: 'spot-text' },
        h('b', {}, s.title, have.has(s.title) ? h('span', { className: 'spot-have' }, ' 이미 있음') : null),
        h('small', {}, s.note)),
      h('span', { className: `kind kind-${s.kind}` }, KINDS[s.kind])))));
  const boxes = () => [...$('spots-list').querySelectorAll('input:not(:disabled)')];
  const label = () => {
    const n = boxes().filter((b) => b.checked).length;
    $('spots-save').textContent = n ? `${n}곳 불러오기` : '고른 곳이 없습니다';
    $('spots-save').disabled = !n;
    const all = boxes().length > 0 && n === boxes().length;
    $('spots-toggle').textContent = all ? '모두 빼기' : '모두 고르기';
    $('spots-toggle').hidden = !boxes().length;
  };
  $('spots-toggle').onclick = () => {
    const on = boxes().some((b) => !b.checked);
    for (const b of boxes()) b.checked = on;
    label();
  };
  $('spots-list').onchange = label;
  label();
}
// key를 주면 그 여행지를 먼저 보인다(여행 홈에서 여행지를 골라 새 여행을 만든 뒤).
function openSpots(key = null) {
  const groups = spotGroups();
  const first = key && SPOTS[key] ? key : groups[0][1][0];
  $('spots-dest').replaceChildren(...groups.map(([label, keys]) => h('optgroup', { label },
    ...keys.map((k) => h('option', { value: k }, `${destOf(k).name} (${SPOTS[k].length}곳)`)))));
  $('spots-dest').value = first;
  $('spots-dest').onchange = () => drawSpots($('spots-dest').value);
  drawSpots(first);
  openDialog('spots-dialog', {}, {
    onSave() {
      const at = $('spots-dest').value;
      const picked = [...$('spots-list').querySelectorAll('input:checked:not(:disabled)')].map((b) => SPOTS[at][Number(b.value)]);
      if (!picked.length) return;
      const items = picked.map((s) => normalizeItem({ title: s.title, kind: 'idea', place: s.place, note: s.note }));
      rememberKinds(Object.fromEntries(items.map((it, i) => [it.id, picked[i].kind])));
      change((t) => { t.days[0].items.push(...items); },
        { message: `${destOf(at).name} 추천 관광지 ${items.length}곳을 일정 보관소에 불러왔습니다.`, undo: true });
      $('idea-box').open = true;
    },
  });
}
$('idea-spots').onclick = () => openSpots();

/* ---------- 여행지 사진 출처 ---------- */
$('photo-credits').onclick = () => {
  $('credit-list').replaceChildren(...DESTS.filter((d) => PHOTOS[d.key]).map((d) => {
    const p = PHOTOS[d.key];
    return h('li', {},
      h('b', {}, d.name),
      h('span', {}, ' · ', h('a', { href: p.page, target: '_blank', rel: 'noopener' }, p.title.replace(/^File:/, '')),
        p.author ? ` · ${p.author}` : '', ' · ',
        p.licenseUrl ? h('a', { href: p.licenseUrl, target: '_blank', rel: 'noopener' }, p.license) : p.license));
  }));
  openDialog('credit-dialog', {}, {});
};

/* 보관소 끌어다 놓기(마우스가 있는 PC). 일정 카드에 놓으면 그 자리에, 날짜 탭에 놓으면 그날 맨 끝에 넣는다.
   놓을 때는 시간을 알 수 없으므로 '시간 미정'으로 넣고, 바로 앞 항목 뒤에 붙어 있게 한다. */
const fineMouse = matchMedia('(pointer: fine)');
fineMouse.addEventListener?.('change', () => render());
let dragged = null;
let dragKind = 'item'; // 'item'(보관소·일정) 또는 'todo'(할 일)
const dropMarks = () => document.querySelectorAll('.drop-before, .drop-end, .drop-on, .drop-here');
const clearDrop = () => { for (const el of dropMarks()) el.classList.remove('drop-before', 'drop-end', 'drop-on', 'drop-here'); };

// 끌어 놓은 항목을 day의 beforeId 앞(없으면 맨 끝)에 둔다.
// 보관소 항목은 '시간 미정' 관광 일정이 되고, 일정은 시간이 앞뒤와 맞지 않을 때만 시간을 비운다.
function placeIdea(id, day, beforeId = null) {
  if (id === beforeId) return;
  const next = structuredClone(trip);
  const item = find(next, id);
  if (!item) return;
  const from = next.days.findIndex((d) => d.items.some((i) => i.id === id));
  const idea = isIdea(item);
  for (const d of next.days) d.items = d.items.filter((i) => i.id !== id);
  const result = moveInto(next.days[day].items, idea ? { ...item, kind: shelvedKind(id), time: '' } : item, beforeId);
  next.days[day].items = result.items;
  // 제자리에 놓았으면 아무것도 바꾸지 않는다.
  if (JSON.stringify(next.days) === JSON.stringify(trip.days)) return;
  const message = idea ? `${day + 1}일차에 넣었습니다. 시간은 '수정'에서 정하세요.`
    : result.cleared ? `순서에 맞게 '${item.title}'의 시간을 비웠습니다. 시간은 '수정'에서 정하세요.`
      : from !== day ? `${day + 1}일차로 옮겼습니다.` : '순서를 바꿨습니다.';
  commit(next, { message, undo: true, day });
}

// 정해 둔 일정을 일정 보관소로 옮긴다. 시간과 완료 표시는 비우고, 원래 종류(식사, 관광 등)는
// 이 기기에 기억해 두었다가 다시 일정에 넣을 때 그대로 쓴다(서버에는 보관소 항목으로만 저장된다).
const SHELVED = 'baro-trip:shelved-kind';
function shelvedKinds() {
  try { return JSON.parse(localStorage.getItem(SHELVED)) ?? {}; } catch { return {}; }
}
const shelvedKind = (id) => { const k = shelvedKinds()[id]; return Object.hasOwn(KINDS, k) && k !== 'idea' ? k : 'see'; };
// 보관소 항목을 일정에 넣을 때 쓸 종류를 기억해 둔다(추천 장소: 관광, 식사 등).
function rememberKinds(map) {
  try {
    const ideas = new Set(trip.days.flatMap((d) => d.items.filter(isIdea).map((i) => i.id)));
    const kept = Object.fromEntries(Object.entries(shelvedKinds()).filter(([k]) => ideas.has(k)).slice(-200));
    localStorage.setItem(SHELVED, JSON.stringify({ ...kept, ...map }));
  } catch { /* 기억하지 못하면 다시 넣을 때 관광으로 고른다 */ }
}
function toIdeas(id) {
  const item = find(trip, id);
  if (!item || isIdea(item)) return;
  try {
    // 오래된 기록이 쌓이지 않게 지금 일정에 있는 보관소 항목 것만 남긴다.
    const ideas = new Set(trip.days.flatMap((d) => d.items.filter(isIdea).map((i) => i.id)));
    const kept = Object.fromEntries(Object.entries(shelvedKinds()).filter(([k]) => ideas.has(k)).slice(-200));
    localStorage.setItem(SHELVED, JSON.stringify({ ...kept, [id]: item.kind }));
  } catch { /* 기억하지 못하면 다시 넣을 때 관광으로 고른다 */ }
  change((t) => Object.assign(find(t, id), { kind: 'idea', time: '', done: false }),
    { message: `'${item.title}'을 일정 보관소로 옮겼습니다.`, undo: true });
}

// 할 일은 할 일 목록 안에서만 순서를 바꾼다.
function moveTodo(id, beforeId = null) {
  if (id === beforeId) return;
  const next = structuredClone(trip);
  const todo = next.todos.find((t) => t.id === id);
  if (!todo) return;
  const rest = next.todos.filter((t) => t.id !== id);
  const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1;
  rest.splice(at < 0 ? rest.length : at, 0, todo);
  next.todos = rest;
  if (JSON.stringify(next.todos) === JSON.stringify(trip.todos)) return;
  commit(next, { message: '할 일 순서를 바꿨습니다.', undo: true });
}
const kindOf = (li) => (li.closest('#todo-list') ? 'todo' : 'item');
const labelOf = (li) => li.querySelector('h3, label span')?.textContent ?? '';

// 보관소 항목, 일정 줄, 할 일을 끌 수 있다.
const dragSources = [$('idea-list'), $('timeline'), $('todo-list')];
const onDragStart = (event) => {
  const li = event.target.closest?.('li[data-id]');
  if (!li) return;
  dragged = li.dataset.id;
  dragKind = kindOf(li);
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', labelOf(li));
  li.classList.add('dragging');
  document.body.classList.add(dragKind === 'todo' ? 'drag-todo' : 'drag-idea');
};
const onDragEnd = () => {
  dragged = null;
  clearDrop();
  document.body.classList.remove('drag-idea', 'drag-todo');
  for (const li of document.querySelectorAll('.dragging')) li.classList.remove('dragging');
};
for (const source of dragSources) {
  source.addEventListener('dragstart', onDragStart);
  source.addEventListener('dragend', onDragEnd);
}

// 마우스 높이로 어느 일정 앞에 놓일지 찾는다. 모든 일정보다 아래면 null(맨 끝).
function dropBefore(y, list = $('timeline')) {
  const rows = [...list.children];
  return rows.find((row) => { const r = row.getBoundingClientRect(); return y < r.top + r.height / 2; }) ?? null;
}
const schedule = document.querySelector('.schedule');
schedule.addEventListener('dragover', (event) => {
  if (!dragged || dragKind !== 'item') return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  clearDrop();
  schedule.classList.add('drop-here');
  const row = dropBefore(event.clientY);
  if (row) row.classList.add('drop-before');
  else if ($('timeline').children.length) $('timeline').classList.add('drop-end');
});
schedule.addEventListener('dragleave', (event) => {
  if (!schedule.contains(event.relatedTarget)) clearDrop();
});
schedule.addEventListener('drop', (event) => {
  if (!dragged || dragKind !== 'item') return;
  event.preventDefault();
  const before = dropBefore(event.clientY)?.dataset.id ?? null;
  const id = dragged;
  clearDrop();
  placeIdea(id, selected, before);
});
$('days').addEventListener('dragover', (event) => {
  const tab = event.target.closest?.('.day-tab');
  if (!dragged || dragKind !== 'item' || !tab) return;
  event.preventDefault();
  clearDrop();
  tab.classList.add('drop-on');
});
$('days').addEventListener('dragleave', (event) => {
  if (!$('days').contains(event.relatedTarget)) clearDrop();
});
$('days').addEventListener('drop', (event) => {
  const tab = event.target.closest?.('.day-tab');
  if (!dragged || dragKind !== 'item' || !tab) return;
  event.preventDefault();
  const id = dragged;
  clearDrop();
  placeIdea(id, [...$('days').children].indexOf(tab));
});

// 일정 줄을 일정 보관소 상자에 놓으면 보관소로 옮긴다.
const ideaBox = $('ideas');
const shelvable = () => dragged && dragKind === 'item' && find(trip, dragged) && !isIdea(find(trip, dragged));
ideaBox.addEventListener('dragover', (event) => {
  if (!shelvable()) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  clearDrop();
  ideaBox.classList.add('drop-here');
});
ideaBox.addEventListener('dragleave', (event) => {
  if (!ideaBox.contains(event.relatedTarget)) clearDrop();
});
ideaBox.addEventListener('drop', (event) => {
  if (!shelvable()) return;
  event.preventDefault();
  const id = dragged;
  clearDrop();
  toIdeas(id);
});

const todoList = $('todo-list');
todoList.addEventListener('dragover', (event) => {
  if (!dragged || dragKind !== 'todo') return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  clearDrop();
  const row = dropBefore(event.clientY, todoList);
  if (row) row.classList.add('drop-before');
  else todoList.classList.add('drop-end');
});
todoList.addEventListener('dragleave', (event) => {
  if (!todoList.contains(event.relatedTarget)) clearDrop();
});
todoList.addEventListener('drop', (event) => {
  if (!dragged || dragKind !== 'todo') return;
  event.preventDefault();
  const before = dropBefore(event.clientY, todoList)?.dataset.id ?? null;
  const id = dragged;
  clearDrop();
  moveTodo(id, before);
});

/* 휴대폰: 길게 눌러 끌기. 0.4초 동안 손가락을 거의 움직이지 않으면 집어 든다.
   그 전에 움직이면 보통 스크롤로 둔다. 끄는 동안 화면 위아래 끝에 손가락을 대면 저절로 스크롤된다. */
const HOLD_MS = 400;
const touchDrag = { timer: 0, id: null, start: null, ghost: null, x: 0, y: 0, frame: 0, target: null };

function touchTarget(x, y) {
  const el = document.elementFromPoint(x, y);
  if (dragKind === 'todo') return el?.closest?.('#todo-box') ? { todo: dropBefore(y, $('todo-list')) } : null;
  const tab = el?.closest?.('.day-tab');
  if (tab) return { tab };
  if (el?.closest?.('#ideas') && shelvable()) return { ideas: true };
  if (el?.closest?.('.schedule')) return { before: dropBefore(y) };
  return null;
}
function markTouch() {
  const { x, y } = touchDrag;
  touchDrag.ghost.style.transform = `translate(${x - 24}px, ${y - 64}px)`;
  clearDrop();
  const got = touchTarget(x, y);
  touchDrag.target = got;
  if (got && 'todo' in got) {
    if (got.todo) got.todo.classList.add('drop-before');
    else $('todo-list').classList.add('drop-end');
  } else if (got?.tab) got.tab.classList.add('drop-on');
  else if (got?.ideas) $('ideas').classList.add('drop-here');
  else if (got) {
    document.querySelector('.schedule').classList.add('drop-here');
    if (got.before) got.before.classList.add('drop-before');
    else if ($('timeline').children.length) $('timeline').classList.add('drop-end');
  }
}
// 손가락이 날짜 탭 줄 바로 아래나 아래 탭 바로 위에 있으면 그쪽으로 스크롤한다.
function autoScroll() {
  if (!touchDrag.ghost) return;
  const top = $('days').getBoundingClientRect().bottom;
  const bottom = innerHeight - (document.querySelector('.rail')?.offsetHeight ?? 0);
  const { y } = touchDrag;
  const step = y > top && y < top + 70 ? -Math.ceil((top + 70 - y) / 6)
    : y > bottom - 70 && y < bottom ? Math.ceil((y - bottom + 70) / 6) : 0;
  if (step) { scrollBy(0, step); markTouch(); }
  touchDrag.frame = requestAnimationFrame(autoScroll);
}
function liftTouch(li) {
  touchDrag.id = li.dataset.id;
  dragged = li.dataset.id;
  dragKind = kindOf(li);
  navigator.vibrate?.(20);
  li.classList.add('dragging');
  document.body.classList.add(dragKind === 'todo' ? 'drag-todo' : 'drag-idea', 'touch-dragging');
  touchDrag.ghost = h('div', { className: 'drag-ghost', 'aria-hidden': 'true' }, labelOf(li));
  document.body.append(touchDrag.ghost);
  markTouch();
  touchDrag.frame = requestAnimationFrame(autoScroll);
}
function endTouch(drop) {
  clearTimeout(touchDrag.timer);
  if (!touchDrag.ghost) { touchDrag.start = null; return false; }
  cancelAnimationFrame(touchDrag.frame);
  const { id, target } = touchDrag;
  touchDrag.ghost.remove();
  Object.assign(touchDrag, { id: null, start: null, ghost: null, target: null });
  dragged = null;
  clearDrop();
  document.body.classList.remove('drag-idea', 'drag-todo', 'touch-dragging');
  for (const li of document.querySelectorAll('.dragging')) li.classList.remove('dragging');
  if (drop && target && 'todo' in target) moveTodo(id, target.todo?.dataset.id ?? null);
  else if (drop && target?.tab) placeIdea(id, [...$('days').children].indexOf(target.tab));
  else if (drop && target?.ideas) toIdeas(id);
  else if (drop && target) placeIdea(id, selected, target.before?.dataset.id ?? null);
  return true;
}
const onTouchStart = (event) => {
  const li = event.target.closest('li[data-id]');
  if (!li || event.touches.length > 1) return;
  const t = event.touches[0];
  Object.assign(touchDrag, { start: { x: t.clientX, y: t.clientY }, x: t.clientX, y: t.clientY });
  clearTimeout(touchDrag.timer);
  touchDrag.timer = setTimeout(() => liftTouch(li), HOLD_MS);
};
// 집어 든 뒤에는 화면이 스크롤되지 않게 막는다(passive: false).
addEventListener('touchmove', (event) => {
  if (!touchDrag.start) return;
  const t = event.touches[0];
  touchDrag.x = t.clientX;
  touchDrag.y = t.clientY;
  if (!touchDrag.ghost) {
    if (Math.hypot(t.clientX - touchDrag.start.x, t.clientY - touchDrag.start.y) > 10) endTouch(false);
    return;
  }
  event.preventDefault();
  markTouch();
}, { passive: false });
addEventListener('touchend', (event) => {
  // 끌기를 마친 손가락이 아래 단추를 누른 것으로 치지 않게 한다.
  if (endTouch(true)) event.preventDefault();
});
addEventListener('touchcancel', () => endTouch(false));
// 길게 눌렀을 때 뜨는 메뉴를 막는다.
for (const source of dragSources) {
  source.addEventListener('touchstart', onTouchStart, { passive: true });
  source.addEventListener('contextmenu', (event) => { if (touchDrag.start) event.preventDefault(); });
}

// 지도 접기: 접은 상태는 이 기기에서 기억한다. 펼칠 때 지도를 다시 그린다.
function foldMap(folded, remember = true) {
  $('route').classList.toggle('folded', folded);
  $('route-body').hidden = folded;
  $('map-fold').setAttribute('aria-expanded', String(!folded));
  $('map-fold').setAttribute('aria-label', folded ? '지도 펼치기' : '지도 접기');
  if (remember) {
    try {
      if (folded) localStorage.setItem(FOLD + 'route', '1');
      else localStorage.removeItem(FOLD + 'route');
    } catch { /* 기억하지 못할 뿐 접히기는 한다 */ }
  }
  if (!folded && remember) render();
}
try { foldMap(Boolean(localStorage.getItem(FOLD + 'route')), false); } catch { /* 펼친 채로 둔다 */ }
$('map-fold').onclick = () => foldMap($('map-fold').getAttribute('aria-expanded') === 'true');

// 메뉴: 화면 안의 상자로 옮겨 간다. 주소(#)를 바꾸면 공유 링크가 사라지므로 단추로 둔다.
for (const go of document.querySelectorAll('[data-go]')) {
  go.onclick = () => {
    const to = go.dataset.go;
    if (to === 'account') { closeMore(); return openAccount(); }
    if (to === 'theme') { closeMore(); return openTheme(); }
    if (to === 'feedback') { closeMore(); return openFeedback(); }
    // 여행 목록에서는 지금 여행으로 돌아간 뒤 그 상자로 간다.
    if (listing()) {
      if (room) location.hash = `#r=${room.id}`;
      else { history.pushState(null, '', location.pathname); showList(false); }
      if (to !== 'top') setTimeout(() => go.onclick(), 60);
      else scrollTo(0, 0);
      return;
    }
    closeMore();
    if (to === 'money') return $('money').click();
    if (to === 'packing') return $('packing-open').click();
    if (to === 'top') return scrollTo({ top: 0 });
    if (to === 'todos') $('todo-box').open = true;
    if (to === 'expenses') $('exp-box').open = true;
    if (to === 'route' && $('route').classList.contains('folded')) foldMap(false);
    $(to).scrollIntoView({ block: 'start' });
  };
}

// 아래 탭의 더보기: 환율, 여행 관리, 준비물, 보관소로 가는 작은 메뉴
function closeMore() {
  $('more-sheet').hidden = true;
  $('more-go').setAttribute('aria-expanded', 'false');
}
$('more-go').onclick = (event) => {
  event.stopPropagation();
  const open = $('more-sheet').hidden;
  $('more-sheet').hidden = !open;
  $('more-go').setAttribute('aria-expanded', String(open));
  if (open) $('more-sheet').querySelector('button:not([hidden])')?.focus({ preventScroll: true });
};
document.addEventListener('click', (event) => {
  if (!$('more-sheet').hidden && !$('more-sheet').contains(event.target)) closeMore();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('more-sheet').hidden) { closeMore(); $('more-go').focus(); }
});

$('todo-jump').onclick = () => {
  $('todo-box').open = true;
  if (!trip.todos.length) setTimeout(() => $('todo-text').focus({ preventScroll: true }), 300);
};

/* ---------- 대화상자 ---------- */

$('place-help').onclick = () => {
  $('coords-dialog').showModal();
  $('coords-dialog').scrollTop = 0;
};

$('tax').onclick = () => {
  $('tax-dialog').showModal();
  $('tax-dialog').scrollTop = 0;
};

/* ---------- 준비물 체크리스트 ---------- */
// 여행마다 이 기기에만 저장한다. 공유 일정은 방 번호, 나머지는 'local'로 구분한다.
const packId = () => room?.id ?? 'local';
let packing = [];

function renderPackingTile() {
  const list = readPacking(packId());
  const done = list.filter((i) => i.done).length;
  $('packing-count').textContent = list.length ? `${done} / ${list.length}` : '';
  $('publish-state').textContent = publishNote(publishKey());
}

function savePacking(next, { message = '', undo = false } = {}) {
  const before = packing;
  if (!writePacking(packId(), next)) return toast('이 기기에 저장할 공간이 모자랍니다.');
  packing = next;
  renderPacking();
  if (message) toast(message, undo ? () => { writePacking(packId(), before); packing = before; renderPacking(); } : null);
}

function renderPacking() {
  const done = packing.filter((i) => i.done).length;
  $('packing-progress').textContent = packing.length ? `${done} / ${packing.length}` : '';
  $('packing-bar').style.width = packing.length ? `${Math.round((done / packing.length) * 100)}%` : '0%';
  $('packing-empty').hidden = packing.length > 0;
  $('packing-uncheck').hidden = !done;
  $('packing-list').replaceChildren(...GROUPS.map((group) => {
    const items = packing.filter((i) => i.group === group);
    if (!items.length) return null;
    const left = items.filter((i) => !i.done).length;
    return h('section', { className: 'pack-group' },
      h('h3', {}, group, h('span', {}, left ? `${left}개 남음` : '다 챙김')),
      h('ul', {}, ...items.map((item) => h('li', { className: item.done ? 'done' : '' },
        h('label', {},
          h('input', {
            type: 'checkbox',
            checked: item.done,
            onchange: () => savePacking(packing.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i))),
          }),
          h('span', {}, item.text)),
        h('button', {
          type: 'button',
          className: 'remove',
          'aria-label': `${item.text} 지우기`,
          onclick: () => savePacking(packing.filter((i) => i.id !== item.id), { message: `'${item.text}'을 지웠습니다.`, undo: true }),
        }, '삭제')))));
  }).filter(Boolean));
  renderPackingTile();
}

$('packing-group').replaceChildren(...GROUPS.map((g) => new Option(g, g)));
$('packing-group').value = '기타';
$('packing-open').onclick = () => {
  packing = readPacking(packId());
  renderPacking();
  $('packing-dialog').showModal();
  $('packing-dialog').scrollTop = 0;
};
$('packing-close').onclick = () => $('packing-dialog').close();
$('packing-form').onsubmit = (event) => {
  event.preventDefault();
  const text = $('packing-text').value.trim();
  if (!text) return;
  savePacking([...packing, { id: crypto.randomUUID(), text, group: $('packing-group').value, done: false }]);
  $('packing-text').value = '';
  $('packing-text').focus();
};
$('packing-defaults').onclick = () => {
  const country = countryOf(trip);
  const { list, added } = mergeDefaults(packing, defaultPacking({
    home: country.code === 'KR',
    beach: coverOf(country.code, `${trip.title} ${trip.spot?.name ?? ''}`) === 'beach',
    money: country.unit,
    days: trip.days.length,
  }));
  if (!added) return toast('기본 준비물이 이미 모두 들어 있습니다.');
  savePacking(list, { message: `기본 준비물 ${added}개를 불러왔습니다.`, undo: true });
};
$('packing-uncheck').onclick = () => {
  savePacking(packing.map((i) => ({ ...i, done: false })), { message: '체크를 모두 풀었습니다.', undo: true });
};

/* ---------- 환율 계산기 ---------- */

// 계산기는 지금 보는 여행의 나라 돈을 원화로 바꾼다. 나라가 바뀌면 글자와 빠른 금액도 바뀐다.
const money = { cur: null, fetched: null };
const moneyCountry = () => countryOf(trip);
// 입력칸 오른쪽 단위: 짧은 이름(엔, 동, 달러)이 있으면 그것, 아니면 기호
const unitOf = (c) => (c.unit.length <= 2 ? c.unit : c.symbol);

function renderCountry() {
  const c = moneyCountry();
  document.body.classList.toggle('no-money', !needsMoney(c));
  document.body.classList.toggle('not-japan', c.code !== 'JP');
  if (money.cur === c.currency) return;
  money.cur = c.currency;
  money.fetched = cachedRate(c.currency);
  const title = `${c.unit} → 원화 계산기`;
  $('money').textContent = c.symbol;
  $('money').classList.toggle('long', c.symbol.length > 1);
  $('money').setAttribute('aria-label', title);
  $('money').title = title;
  $('money-coin').textContent = c.symbol;
  $('money-coin').classList.toggle('long', c.symbol.length > 2);
  $('money-heading').textContent = title;
  $('money-name').textContent = c.unit;
  $('money-unit').textContent = unitOf(c);
  $('money-rate-label').textContent = `환율(${c.per === 1 ? '1' : formatNumber(c.per)}${unitOf(c)}당 원)`;
  drawQuick();
  $('money-yen').value = '';
  showMoneyCard();
  if (!needsMoney(c)) return;
  const cur = c.currency;
  loadRate(cur).then((got) => {
    if (!got || money.cur !== cur) return;
    money.fetched = got;
    drawQuick();
    showMoneyCard();
    if ($('money-dialog').open && document.activeElement !== $('money-rate')) showRate();
  });
}

// 환율 입력칸 값: 나라마다 정한 단위당 원
const perUnit = () => (myRate(money.cur) ?? (money.fetched ? money.fetched.rate * moneyCountry().per : null));
// 빠른 금액: 자주 가는 나라는 정해 둔 금액, 그 밖의 나라는 환율로 1만·5만·10만·50만 원쯤 되는 금액
const quickNow = () => quickAmounts(moneyCountry(), (perUnit() ?? 0) / moneyCountry().per);
function drawQuick() {
  const quick = quickNow();
  $('money-yen').placeholder = `예: ${formatNumber(quick[1] ?? 100)}`;
  $('money-quick').replaceChildren(...quick.map((n) => h('button', {
    type: 'button', className: 'quiet',
    onclick: () => { $('money-yen').value = formatNumber(n); showWon(); },
  }, shortAmount(n))));
}

function showWon() {
  const amount = parseAmount($('money-yen').value);
  const per = parseAmount($('money-rate').value);
  $('money-won').textContent = !$('money-yen').value.trim() ? '0원'
    : Number.isFinite(amount) && per > 0 ? `약 ${formatNumber(toWon(amount, per / moneyCountry().per))}원`
      : '숫자를 확인해 주세요';
}

function showRate() {
  const mine = myRate(money.cur);
  const got = money.fetched;
  const value = perUnit();
  if (value) $('money-rate').value = formatNumber(value, value < 1 ? 4 : 2);
  const [, m, d] = got?.date.split('-').map(Number) ?? [];
  $('money-note').textContent = mine ? '직접 적은 환율로 계산합니다.'
    : got ? `${m}월 ${d}일 기준 환율입니다(은행 간 기준값).`
      : '환율을 받지 못했습니다. 위에 직접 적어 주세요.';
  $('money-reset').hidden = !(mine && got);
  showWon();
}

// 카드에는 자주 쓰는 금액이 몇 원인지 보인다. 누르면 계산기가 열린다.
function showMoneyCard() {
  const c = moneyCountry();
  const quick = quickNow();
  const sample = quick[2] ?? quick[0] ?? 1;
  const value = perUnit();
  $('money-card-amount').textContent = `${formatNumber(sample)}${c.unit}`;
  $('money-card-won').textContent = value ? `약 ${formatNumber(toWon(sample, value / c.per))}원` : '계산기 열기';
  $('money-card-note').textContent = value
    ? `${c.per === 1 ? 1 : formatNumber(c.per)}${unitOf(c)} = ${formatNumber(value, value < 1 ? 4 : 2)}원${myRate(money.cur) ? ', 직접 적은 환율' : ''}` : '';
}
$('money-dialog').addEventListener('close', showMoneyCard);
$('money-open').onclick = () => $('money').click();

$('money').onclick = () => {
  renderCountry();
  showRate();
  $('money-dialog').showModal();
  $('money-yen').select();
};
$('money-yen').oninput = showWon;
$('money-rate').oninput = () => {
  const per = parseAmount($('money-rate').value);
  setMyRate(per > 0 ? per : null, money.cur);
  $('money-note').textContent = per > 0 ? '직접 적은 환율로 계산합니다.' : '';
  $('money-reset').hidden = !(per > 0 && money.fetched);
  showWon();
};
// 엔터를 눌러도 창이 닫히지 않고 휴대폰 자판만 내려간다.
for (const id of ['money-yen', 'money-rate']) {
  $(id).onkeydown = (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.target.blur();
  };
}
$('money-reset').onclick = () => {
  setMyRate(null, money.cur);
  showRate();
};

async function openImage(item) {
  const [img, note, size] = ['image-view', 'image-note', 'image-size'].map($);
  const ready = () => img.dataset.key === item.image;
  const zoom = (big) => {
    img.classList.toggle('big', big);
    size.textContent = big ? '화면에 맞추기' : '크게 보기';
  };
  $('image-heading').textContent = item.title;
  img.dataset.key = item.image;
  img.alt = `${item.title} 참고 그림`;
  img.hidden = size.hidden = true;
  note.hidden = false;
  note.textContent = '그림을 불러오는 중';
  zoom(false);
  // 누른 자리가 가운데에 오게 키운다.
  const toggle = (x, y) => {
    const before = img.clientWidth;
    zoom(!img.classList.contains('big'));
    const [frame, scale] = [img.parentElement, img.clientWidth / before];
    frame.scrollLeft = x * scale - frame.clientWidth / 2;
    $('image-dialog').scrollTop = y * scale - $('image-dialog').clientHeight / 2;
  };
  img.onclick = ({ offsetX, offsetY }) => toggle(offsetX, offsetY);
  size.onclick = () => toggle(img.clientWidth / 2, img.clientHeight / 2);
  $('image-dialog').showModal();
  try {
    const src = await room.image(item.image);
    if (!ready()) return;
    img.src = src;
    img.hidden = size.hidden = false;
    note.hidden = true;
  } catch {
    if (ready()) note.textContent = '그림을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요.';
  }
}

// 저장을 누르면 onSave(form 값), 삭제를 누르면 onDelete를 부른다.
// check(form)가 문구를 돌려주면 창을 닫지 않고 그 문구를 창 안에 보인다(적은 내용이 사라지지 않게).
function openDialog(id, values, { onSave, onDelete, onClose, check }) {
  const dialog = $(id);
  const form = dialog.querySelector('form');
  let error = form.querySelector('.form-error');
  if (!error) {
    error = h('p', { className: 'form-error', role: 'alert' });
    // 아래에 붙은 단추 줄 안에 두어 창을 내려 보지 않아도 보이게 한다.
    form.querySelector('.dialog-actions')?.prepend(error);
  }
  error.textContent = '';
  form.onsubmit = (event) => {
    const problem = event.submitter?.value === 'save' ? check?.(form) : '';
    if (!problem) return;
    event.preventDefault();
    error.textContent = problem;
  };
  form.oninput = () => { error.textContent = ''; };
  form.onchange = form.oninput;
  resetCountries(form);
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === 'boolean') form.elements[name].checked = value;
    else form.elements[name].value = value;
  }
  form.onclick = ({ target }) => {
    if (target.dataset.act) dialog.close(target.dataset.act);
  };
  dialog.returnValue = '';
  dialog.onclose = () => {
    onClose?.();
    if (dialog.returnValue === 'delete') onDelete();
    if (dialog.returnValue === 'save') onSave(Object.fromEntries(new FormData(form)));
  };
  dialog.showModal();
}

// kind를 주면 종류를 그것으로 바꿔서 연다.
function openItem(item = null, { day = selected, kind: as = item?.kind ?? 'see' } = {}) {
  const placing = as !== 'idea' && item && isIdea(item);
  // 보관소에서 일정에 넣을 때는 지금 보는 날을 먼저 고른다.
  const from = item && !placing ? trip.days.findIndex((d) => d.items.some((i) => i.id === item.id)) : day;
  const form = $('item-dialog').querySelector('form');
  const nameOf = (kind) => (kind === 'idea' ? '보관소 항목' : '일정');
  $('item-heading').textContent = placing ? '일정에 넣기' : `${nameOf(as)} ${item ? '수정' : '추가'}`;
  form.querySelector('[data-act=delete]').hidden = !item;
  form.elements.day.replaceChildren(...trip.days.map((_, i) => new Option(`${i + 1}일차 ${short(dateOf(i))}`, i)));
  form.elements.kind.replaceChildren(...Object.entries(KINDS).map(([k, v]) => new Option(v, k)));
  const { time, title, note, place, coords, url, route } = item ?? {
    time: '', title: '', note: '', place: '', coords: '', url: '', route: true,
  };
  // 보관소 항목에는 날짜와 시간이 없다.
  const dated = () => {
    const idea = form.elements.kind.value === 'idea';
    form.elements.day.closest('.row').hidden = idea;
    // 숨긴 시간 칸이 잘못된 값으로 저장을 막지 않게 비운다.
    if (idea) { $('clock-h').value = ''; $('clock-m').value = ''; readClock(); }
    $('clock-note').hidden = idea;
  };
  form.elements.kind.onchange = dated;
  openDialog('item-dialog', { day: from, time, title, kind: as, note, place, coords, url, route }, {
    onClose: closePicker,
    onSave(values) {
      if (values.kind === 'idea') values.time = '';
      const to = Number(values.day);
      const edited = normalizeItem({ ...item, ...values, route: 'route' in values });
      change((t) => {
        // 창을 열어 둔 사이 일행이 고친 값은 살리고, 내가 바꾼 칸만 적용한다.
        const latest = (item && find(t, item.id)) ?? edited;
        const mine = Object.entries(edited).filter(([k, v]) => v !== item?.[k]);
        const result = { ...latest, ...Object.fromEntries(mine) };
        const target = t.days[Math.min(to, t.days.length - 1)];
        const at = target.items.findIndex((i) => i.id === result.id);
        if (at >= 0) target.items[at] = result;
        else {
          for (const d of t.days) d.items = d.items.filter((i) => i.id !== result.id);
          target.items.push(result);
        }
        target.items = sortItems(target.items);
      }, {
        message: placing && !isIdea(edited) ? '일정에 넣었습니다.' : `${nameOf(edited.kind)}을 ${item ? '고쳤습니다' : '추가했습니다'}.`,
        day: isIdea(edited) ? selected : to,
      });
    },
    onDelete() {
      change((t) => { for (const d of t.days) d.items = d.items.filter((i) => i.id !== item.id); },
        { message: `${nameOf(item.kind)}을 지웠습니다.`, undo: true });
    },
  });
  const known = knownPlaces();
  openPicker({
    at: place ? locate({ place, coords }) : null,
    near: trip.spot,
    start: known.findLast((k) => k.day === from)?.at,
    known,
  });
  dated();
  setClock(time);
}

/* 시간 칸: 시와 분을 따로 숫자로 적고, 오전/오후는 단추로 고른다. 실제 값은 숨은 time 칸에 'HH:MM'으로 둔다. */
const clockForm = () => $('item-dialog').querySelector('form');
let clockPm = false;
function showPm(pm) {
  clockPm = pm;
  for (const b of document.querySelectorAll('.ampm button')) b.setAttribute('aria-pressed', String((b.dataset.pm === '1') === pm));
}
// 'HH:MM'을 칸에 나눠 넣는다. 시는 12시간으로 보인다.
function fillClock(time) {
  const [text, mm] = time ? clockText(time).text.split(':') : ['', ''];
  $('clock-h').value = text;
  $('clock-m').value = mm;
}
function setClock(time) {
  if (time) showPm(clockText(time).pm);
  fillClock(time);
  readClock();
}
// 시 칸에 '1430', '14:30', '오후 2시'처럼 한꺼번에 적거나 붙여 넣으면 시와 분으로 나눈다.
function splitHour() {
  const raw = $('clock-h').value.trim();
  if (/^\d{0,2}$/.test(raw)) return;
  const got = parseClock(raw, clockPm);
  if (!got?.time) return;
  showPm(got.pm);
  fillClock(got.time);
  $('clock-m').focus();
}
// 시·분을 읽어 숨은 칸에 넣고, 어떻게 저장될지 아래에 알려 준다.
function readClock() {
  const hour = $('clock-h').value.trim();
  const minute = $('clock-m').value.trim();
  const hidden = clockForm().elements.time;
  const got = !hour && !minute ? { time: '', pm: clockPm }
    : /^\d{1,2}$/.test(hour) && /^\d{0,2}$/.test(minute) ? parseClock(`${hour}:${minute || '0'}`, clockPm) : null;
  if (!got) {
    hidden.value = '';
    $('clock-h').setCustomValidity('시간을 확인해 주세요');
    $('clock-note').textContent = '시간을 확인해 주세요. 시는 0~23, 분은 0~59입니다.';
    return null;
  }
  $('clock-h').setCustomValidity('');
  hidden.value = got.time;
  if (got.time) showPm(got.pm);
  $('clock-note').textContent = got.time ? `${got.pm ? '오후' : '오전'} ${clockText(got.time).text}에 넣습니다.` : '';
  return got;
}
$('clock-h').oninput = () => {
  splitHour();
  const hour = $('clock-h').value;
  readClock();
  // 두 자리이거나 3~9처럼 더 이어질 수 없는 숫자면 분 칸으로 넘어간다.
  if (document.activeElement === $('clock-h') && (/^\d{2}$/.test(hour) || /^[3-9]$/.test(hour))) {
    $('clock-m').focus();
    $('clock-m').select();
  }
};
$('clock-m').oninput = readClock;
// 분 칸이 비었을 때 지우기를 누르면 시 칸으로 돌아간다.
$('clock-m').onkeydown = (event) => {
  if (event.key === 'Backspace' && !$('clock-m').value) {
    event.preventDefault();
    $('clock-h').focus();
  }
};
// 칸을 벗어나면 12시간 글자로 정리한다. 예: 시 14 → 2 (오후), 분 5 → 05. 비어 있는 분 칸은 그대로 둔다.
$('clock-h').addEventListener('blur', () => {
  const got = readClock();
  if (got?.time) $('clock-h').value = clockText(got.time).text.split(':')[0];
});
$('clock-m').addEventListener('blur', () => {
  if (readClock()?.time && $('clock-m').value) $('clock-m').value = $('clock-m').value.padStart(2, '0');
});
for (const b of document.querySelectorAll('.ampm button')) {
  b.onclick = () => {
    const got = readClock();
    showPm(b.dataset.pm === '1');
    // 이미 적은 시각은 같은 시·분으로 오전/오후만 바꾼다. 분 칸은 건드리지 않는다.
    if (got?.time) $('clock-h').value = clockText(got.time).text.split(':')[0];
    readClock();
  };
}

// 이 여행에 이미 쓴 장소. 같은 곳을 다시 넣을 때 검색하지 않고 고른다.
function knownPlaces() {
  const all = trip.days.flatMap((d, day) => d.items.map((item) => ({
    day, name: item.place, detail: `${day + 1}일차 ${item.title}`, at: item.place && locate(item),
  })));
  return all.filter((p) => p.at);
}

for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => { mapMode = button.dataset.mode; render(); };
}

$('map-retry').onclick = reloadMap;
$('map-in').onclick = () => moveMap(zoomView(shown, 1));
$('map-out').onclick = () => moveMap(zoomView(shown, -1));
$('map-fit').onclick = () => moveMap(null);

$('zoom').replaceChildren(...Object.entries(ZOOMS).map(([k, v]) => new Option(v, k)));
$('zoom').onchange = ({ target }) => change((t) => { t.days[selected].zoom = Number(target.value); });

$('add-item').onclick = () => openItem();
$('empty-add').onclick = () => openItem();
$('empty-invite').onclick = () => $('share').click();

$('edit-day').onclick = () => {
  const i = selected;
  $('day-heading').textContent = `${i + 1}일차 제목과 메모`;
  openDialog('day-dialog', { title: trip.days[i].title, note: trip.days[i].note }, {
    onSave: ({ title, note }) => change((t) => Object.assign(t.days[i], { title: title.trim(), note: note.trim() })),
  });
};

// 나라 고르기 칸. 고른 값은 일정에 저장되어 일행에게도 같게 보인다.
// 나라가 200곳이 넘어 옆에 찾기 칸을 둔다. 나라·도시·돈 이름을 치면 맞는 나라만 남기고, 지금 것이 없으면 첫째를 고른다.
const countryLabel = (c) => `${c.name} (${c.currency === 'KRW' ? '환율 없음' : c.unit})`;
const squash = (text) => String(text).toLowerCase().replace(/\s+/g, '');
function fillCountries(field, query = '') {
  const select = field.querySelector('select');
  const hint = field.querySelector('.country-hint');
  const q = squash(query);
  const keep = select.value;
  const opt = (c) => new Option(countryLabel(c), c.code);
  const found = q ? COUNTRIES.filter((c) => [c.name, ...c.cities, c.unit, c.currency].some((n) => squash(n).includes(q))) : [];
  hint.textContent = !q ? '' : found.length ? `${found.length}곳을 찾았습니다.` : '맞는 나라가 없습니다. 다른 이름으로 찾아보세요.';
  if (q && !found.length) return;
  select.replaceChildren(...(q ? found.map(opt) : [
    h('optgroup', { label: '자주 가는 나라' }, ...COUNTRIES.filter((c) => c.often).map(opt)),
    h('optgroup', { label: '모든 나라 (가나다순)' }, ...COUNTRIES.filter((c) => !c.often).map(opt)),
  ]));
  select.value = keep;
  if (!select.value && found.length) {
    select.value = found[0].code;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
for (const field of document.querySelectorAll('.country-field')) {
  const search = field.querySelector('.country-search');
  fillCountries(field);
  search.oninput = () => fillCountries(field, search.value);
  // 찾기 칸에서 엔터를 눌러도 창이 저장되지 않게, 고른 나라 목록으로 옮겨 간다.
  search.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    field.querySelector('select').focus();
  };
}
// 창을 열 때마다 찾기 칸을 비워 모든 나라가 다시 보이게 한다(값을 넣기 전에).
function resetCountries(form) {
  for (const field of form.querySelectorAll('.country-field')) {
    field.querySelector('.country-search').value = '';
    fillCountries(field);
  }
}

// 여행 정보 수정 창의 표지 사진: 지금 보는 여행의 표지를 바로 바꾼다.
const currentCoverTrip = () => ({ id: room?.id ?? 'local', local: !room });
function renderCoverEdit() {
  const photo = coverPhoto(currentCoverTrip().id);
  const country = countryOf(trip);
  $('cover-preview').src = photo ?? photoFor({ country: country.code, city: trip.spot?.name ?? '', title: trip.title })
    ?? `icons/covers/${coverOf(country.code, `${trip.title} ${trip.spot?.name ?? ''}`)}.svg`;
  $('cover-change').textContent = photo ? '사진 바꾸기' : '사진 넣기';
  $('cover-reset').hidden = !photo;
}
$('cover-change').onclick = () => pickCover(currentCoverTrip());
$('cover-reset').onclick = () => clearCover(currentCoverTrip(), coverPhoto(currentCoverTrip().id));

$('edit-trip').onclick = () => {
  renderCoverEdit();
  $('cover-note').textContent = room ? '고르면 바로 바뀌고 일행에게도 보입니다.' : '고르면 바로 바뀝니다.';
  $('cover-undo').hidden = true;
  openDialog('trip-dialog', { title: trip.title, start: trip.start, count: trip.days.length, country: countryOf(trip).code }, {
    onSave({ title, start, count, country }) {
      const days = resizeDays(trip.days, Number(count));
      const lost = trip.days.length - days.length;
      commit(normalizeTrip({ ...trip, title, start, days, country }), {
        message: lost > 0 ? `마지막 ${lost}일을 지웠습니다.` : '여행 정보를 고쳤습니다.', undo: lost > 0,
      });
    },
  });
};

$('todo-form').onsubmit = (event) => {
  event.preventDefault();
  const value = $('todo-text').value.trim();
  if (!value) return;
  change((t) => t.todos.push({ id: crypto.randomUUID(), text: value, done: false }));
  $('todo-text').value = '';
};

/* ---------- 공유, 파일 ---------- */

// 일정 공유 창: 초대 링크(복사, 보내기, QR, 잠금), 여행 홈 공개, 일정표 글과 파일
const appBase = () => location.origin + location.pathname;
async function copyText(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('복사하지 못했습니다. 글자를 길게 눌러 직접 복사해 주세요.');
  }
}
let shareLink = '';
async function openShare() {
  shareLink = room ? `${appBase()}#r=${room.id}`
    : sameTrip(trip, normalizeTrip(SEED)) ? appBase() : `${appBase()}#t=${await encodeTrip(trip)}`;
  $('share-url').value = shareLink;
  $('share-invite-title').textContent = room ? '일행 초대' : '일정 보내기';
  $('share-send').hidden = !navigator.share;
  // 사본 링크는 일정이 통째로 들어 있어 길면 QR 코드가 너무 촘촘해 카메라로 읽기 어렵다.
  $('share-qr-toggle').hidden = shareLink.length > 300;
  $('share-qr').hidden = true;
  $('share-qr-toggle').setAttribute('aria-expanded', 'false');
  $('share-qr-toggle').textContent = 'QR 코드';
  $('share-room').hidden = Boolean(room) || !canSync;
  renderShareAccess();
  renderSharePublish();
  openDialog('share-dialog', {}, {});
}
function renderShareAccess() {
  $('share-access').hidden = !room;
  if (!room) {
    $('share-invite-note').textContent = '이 일정은 이 기기에만 저장되어 있습니다. 링크를 받은 사람의 기기에는 사본이 열리고, 서로 고친 내용은 주고받지 않습니다.';
    return;
  }
  $('share-invite-note').textContent = access?.locked
    ? '초대 링크를 받은 일행이 Google로 로그인하면 멤버가 되어 함께 보고 고칩니다.'
    : '이 링크를 받은 사람은 누구나 로그인 없이 이 일정을 보고 함께 고칠 수 있습니다. 일행에게만 보내세요.';
  $('share-lock-state').replaceChildren(...[...$('lock-state').childNodes].map((n) => n.cloneNode(true)));
  for (const key of ['hidden', 'textContent', 'className']) $('share-lock')[key] = $('lock-toggle')[key];
  const count = memberList().length;
  $('share-members').textContent = count ? `함께하는 사람 ${count}명 보기` : '함께하는 사람 보기';
}
function renderSharePublish() {
  const mine = publishedEntry(publishKey());
  const counts = mine?.entry ? ` 지금 좋아요 ${mine.entry.likes}개, 저장 ${mine.entry.saves}개입니다.` : '';
  $('share-pub-note').textContent = mine
    ? `여행 홈에 공개 중입니다.${counts} 공개한 뒤에 고친 일정은 '공개 내용 고치기'로 다시 올려야 반영됩니다.`
    : '공개하면 다른 여행자가 여행 홈에서 이 일정을 구경하고 자기 여행으로 가져갈 수 있습니다. 메모, 링크, 지출 내역, 함께하는 사람, 초대 링크는 공개되지 않습니다.';
  $('share-publish').textContent = mine ? '공개 내용 고치기' : '일정 공개하기';
  $('share-pub-copy').hidden = !mine;
  $('share-pub-view').hidden = !mine;
}
const pubLink = () => `${appBase()}#p=${publishedEntry(publishKey())?.pid}`;

$('share').onclick = openShare;
$('share-copy').onclick = () => {
  $('share-url').select();
  copyText(shareLink, room ? '초대 링크를 복사했습니다. 일행에게만 보내 주세요.' : '공유 링크를 복사했습니다.');
};
$('share-url').onclick = () => $('share-url').select();
$('share-send').onclick = async () => {
  try {
    await navigator.share({ title: trip.title, text: room ? `"${trip.title}" 일정을 같이 짜요.` : trip.title, url: shareLink });
  } catch (error) {
    if (error.name !== 'AbortError') toast('보내지 못했습니다. 링크를 복사해서 보내 주세요.');
  }
};
$('share-qr-toggle').onclick = () => {
  const open = $('share-qr').hidden;
  if (open) {
    const { size, d } = qrPath(shareLink);
    const svg = $('share-qr-svg');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.replaceChildren(path);
  }
  $('share-qr').hidden = !open;
  $('share-qr-toggle').setAttribute('aria-expanded', String(open));
  $('share-qr-toggle').textContent = open ? 'QR 코드 접기' : 'QR 코드';
};
$('share-room').onclick = () => {
  if (!confirm('지금 일정을 옮겨 일행과 함께 고치는 공유 일정을 새로 만들까요?\n\n이 기기의 일정은 그대로 남고, 새 공유 일정이 열립니다.')) return;
  $('share-dialog').close();
  startTrip(trip, '공유 일정을 만들었습니다. 일정 공유를 눌러 일행에게 초대 링크를 보내세요.');
};
$('share-lock').onclick = () => toggleLock();
$('share-members').onclick = () => {
  $('share-dialog').close();
  $('members').scrollIntoView({ block: 'start' });
};
$('share-publish').onclick = () => {
  $('share-dialog').close();
  $('publish-open').click();
};
$('share-pub-copy').onclick = () => copyText(pubLink(), '공개 링크를 복사했습니다. 누구에게 보내도 괜찮은 링크입니다.');
$('share-pub-view').onclick = () => {
  $('share-dialog').close();
  location.hash = `#p=${publishedEntry(publishKey())?.pid}`;
};
$('share-text').onclick = () => {
  const pub = publishedEntry(publishKey());
  copyText(tripText(trip, pub ? pubLink() : ''), '일정표를 글로 복사했습니다. 메신저에 붙여 넣어 보내세요.');
};
$('share-file').onclick = () => $('export').click();

$('export').onclick = () => {
  const href = URL.createObjectURL(new Blob([JSON.stringify(trip, null, 2)], { type: 'application/json' }));
  h('a', { href, download: `${trip.title}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
};

// 공유 일정에서 일정을 통째로 바꿀 때 경비는 그대로 둔다(경비는 멤버만 고칠 수 있다).
const keepMoney = (next) => (room ? { ...next, people: trip.people, expenses: trip.expenses } : next);
$('import').onclick = () => $('import-file').click();
$('import-file').onchange = async ({ target }) => {
  const [file] = target.files;
  if (!file) return;
  try {
    commit(keepMoney(normalizeTrip(JSON.parse(await file.text()))), { message: '파일에서 일정을 불러왔습니다.', undo: true, day: 0 });
  } catch {
    toast('이 파일에서는 일정을 읽을 수 없습니다. 바로트립에서 저장한 JSON 파일인지 확인해 주세요.');
  }
  target.value = '';
};

$('reset').onclick = () => commit(null, { message: '처음 일정으로 되돌렸습니다.', undo: true });

async function receiveShared() {
  if (!location.hash.startsWith('#t=')) return;
  const code = location.hash.slice(3);
  history.replaceState(null, '', location.pathname + (room ? `#r=${room.id}` : ''));
  let incoming;
  try {
    incoming = await decodeTrip(code);
  } catch {
    toast('공유 링크가 깨져서 열 수 없습니다. 링크를 다시 받아 주세요.');
    return;
  }
  const accept = () => commit(keepMoney(incoming), { message: '공유받은 일정을 불러왔습니다.', undo: true, day: 0 });
  if (!room && (!saved || sameTrip(saved, incoming))) {
    accept();
    return;
  }
  $('incoming-text').textContent = room
    ? `일행과 함께 보는 일정이 모두에게 "${incoming.title}" 일정으로 바뀝니다.`
    : `"${incoming.title}" 일정으로 바뀌고, 이 기기에서 고친 내용은 사라집니다.`;
  openDialog('incoming-dialog', {}, { onSave: accept });
}

/* ---------- 색상 테마 ---------- */

// 이 기기에만 저장한다. 색은 css/style.css의 :root[data-theme]에, 처음 칠하는 일은 js/theme-boot.js가 한다.
const THEMES = [
  { id: 'sky', name: '하늘', note: '기본, 맑은 하늘', sky: ['#4b9bf0', '#c6e6ff', '#1d6ccf'], sign: '#1f6feb', paper: ['#eef3fb', '#0e1521'] },
  { id: 'forest', name: '숲', note: '세이지 초록', sky: ['#7fae97', '#dcece3', '#58876f'], sign: '#3d7a5f', paper: ['#f1f5f2', '#121815'] },
  { id: 'sunset', name: '살구', note: '모래빛 살구', sky: ['#d39a79', '#f5e3d4', '#ad7255'], sign: '#a65f3d', paper: ['#f7f3ee', '#18130f'] },
  { id: 'lavender', name: '라벤더', note: '부드러운 회보라', sky: ['#968dc8', '#e6e3f4', '#6f66a8'], sign: '#6a5fa6', paper: ['#f4f3f8', '#141320'] },
  { id: 'blossom', name: '벚꽃', note: '말린 장미색', sky: ['#c98fa0', '#f3e2e7', '#a3677a'], sign: '#a5536b', paper: ['#f8f3f4', '#18121a'] },
];
const THEME_KEY = 'baro-trip:theme';
const themeNow = () => document.documentElement.dataset.theme || 'sky';
function applyTheme(id) {
  const theme = THEMES.find((t) => t.id === id) ?? THEMES[0];
  if (theme.id === 'sky') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme.id;
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  theme.paper.forEach((color, i) => { if (metas[i]) metas[i].content = color; });
  try {
    if (theme.id === 'sky') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme.id);
  } catch { /* 이번에만 바뀐다 */ }
}
function openTheme() {
  const now = themeNow();
  $('theme-list').replaceChildren(...THEMES.map((t) => {
    const swatch = h('span', { className: 'theme-swatch', 'aria-hidden': 'true' }, h('i'));
    swatch.style.background = `linear-gradient(180deg, ${t.sky[0]} 0%, ${t.sky[1]} 55%, ${t.sky[2]} 56%, ${t.sky[2]} 100%)`;
    swatch.firstChild.style.background = t.sign;
    return h('label', { className: 'theme-option' },
      h('input', { type: 'radio', name: 'theme', value: t.id, checked: t.id === now, onchange: () => applyTheme(t.id) }),
      swatch,
      h('span', { className: 'theme-name' }, t.name, h('small', {}, t.note)),
      h('span', { className: 'theme-check', 'aria-hidden': 'true' }));
  }));
  openDialog('theme-dialog', {}, {});
}

/* ---------- 일정 공개하기 ---------- */

function publishKey() { return room?.id ?? 'local'; }
function renderPublishState() {
  $('publish-state').textContent = publishNote(publishKey());
  if ($('share-dialog').open) renderSharePublish();
  if (page() === 'home') renderHome();
}
$('publish-open').onclick = () => openPublish({ trip, key: publishKey(), cover: coverPhoto(publishKey()) });

/* ---------- 의견 보내기 ---------- */

function openFeedback() {
  const dialog = $('feedback-dialog');
  const form = dialog.querySelector('form');
  const count = () => { $('feedback-count').textContent = `${form.elements.text.value.length} / 1000`; };
  openDialog('feedback-dialog', { text: form.elements.text.value }, {});
  count();
  const error = form.querySelector('.form-error');
  const send = form.querySelector('button[value=save]');
  form.oninput = () => { error.textContent = ''; count(); };
  // 보내는 동안과 보내지 못했을 때는 창을 닫지 않아 적은 글이 남는다.
  form.onsubmit = async (event) => {
    if (event.submitter?.value !== 'save') return;
    event.preventDefault();
    const text = form.elements.text.value.trim();
    if (!text) { error.textContent = '내용을 적어 주세요.'; return; }
    send.disabled = true;
    send.textContent = '보내는 중…';
    let ok = false;
    try { ok = await sendFeedback({ kind: form.elements.kind.value, text }); } catch { /* 아래에서 알린다 */ }
    send.disabled = false;
    send.textContent = '보내기';
    if (!ok) { error.textContent = '보내지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'; return; }
    form.reset();
    dialog.close();
    toast('의견을 보냈습니다. 고맙습니다!');
  };
}

/* ---------- 여행 경비 ---------- */

// 금액은 여행하는 나라의 돈(현지 통화) 그대로 적고 나눈다. 환율은 따지지 않는다.
const cash = () => countryOf(trip);
const digits = () => digitsOf(cash().currency);
const cashText = (n) => `${cash().symbol}${formatNumber(n, Number.isInteger(n) ? 0 : digits())}`;

// 경비는 공유 일정에서 로그인한 멤버만 적는다. null이면 적을 수 있고, 아니면 그 까닭.
function expenseGate() {
  if (!room) return 'solo';
  if (!account()) return 'login';
  if (!access?.members?.[account().uid]) return 'member';
  return null;
}

// 정산에 넣을 사람: 지금 멤버와, 지출에 이름이 남아 있는 사람(나간 멤버). 이름은 멤버 목록, 없으면 저장해 둔 이름.
function people() {
  const list = memberList().map((m) => ({ id: m.uid, name: m.name || '이름 없음' }));
  const known = new Set(list.map((p) => p.id));
  for (const id of (trip.expenses ?? []).flatMap((e) => [e.payer, ...e.split])) {
    if (known.has(id)) continue;
    known.add(id);
    list.push({ id, name: trip.people?.find((p) => p.id === id)?.name ?? '나간 멤버', left: true });
  }
  return list;
}
const personFace = (p) => face(access?.members?.[p.id] ?? { name: p.name });

function renderExpenses() {
  const list = trip.expenses ?? [];
  const all = people();
  const byId = new Map(all.map((p) => [p.id, p]));
  const members = all.filter((p) => !p.left);
  const result = settle(all, list, digits());
  const gate = expenseGate();
  $('exp-count').textContent = list.length ? `${list.length}건` : '';
  $('exp-empty').hidden = list.length > 0;
  $('exp-add').hidden = Boolean(gate);
  $('exp-login').hidden = gate !== 'login';
  $('exp-gate').textContent = {
    solo: '경비는 일행과 함께 보는 공유 일정에서, 로그인한 멤버끼리 기록합니다.',
    login: '이 여행에 참여한 멤버만 지출을 기록할 수 있습니다. 로그인하면 멤버로 참여합니다.',
    member: '이 여행의 멤버만 지출을 기록할 수 있습니다.',
  }[gate] ?? '';
  // replaceChildren은 null도 글자로 넣으므로 빈 칸은 걸러 낸다.
  $('exp-total').replaceChildren(...[
    h('span', {}, `총 지출 (${cash().unit})`),
    h('b', {}, cashText(result.total)),
    members.length && list.length ? h('span', {}, `멤버 ${members.length}명, 1인 평균 ${cashText(Math.round(result.total / members.length * 10 ** digits()) / 10 ** digits())}`) : null,
  ].filter(Boolean));
  $('exp-cats').replaceChildren(...Object.entries(CATS).filter(([k]) => result.byCat[k])
    .map(([k, label]) => h('span', { className: 'chip' }, `${label} ${cashText(result.byCat[k])}`)));

  // 정산
  const settleBox = [];
  if (list.length && all.length) {
    const shown = result.people.filter((r) => r.paid || r.share || !byId.get(r.id).left);
    settleBox.push(h('h3', {}, '사람별'),
      h('ul', { className: 'exp-people' }, ...shown.map((r) => h('li', {},
        personFace(r),
        h('span', { className: 'who' }, r.name, h('small', {}, `낸 돈 ${cashText(r.paid)} · 쓴 몫 ${cashText(r.share)}`)),
        h('span', { className: `bal ${r.balance > 0 ? 'plus' : r.balance < 0 ? 'minus' : ''}` },
          r.balance > 0 ? `${cashText(r.balance)} 받기` : r.balance < 0 ? `${cashText(-r.balance)} 보내기` : '정산 끝')))));
    settleBox.push(h('h3', {}, '이렇게 보내면 끝'));
    settleBox.push(result.transfers.length
      ? h('ul', { className: 'exp-transfers' }, ...result.transfers.map((t) => h('li', {},
        h('span', {}, `${byId.get(t.from)?.name} → ${byId.get(t.to)?.name}`), h('b', {}, cashText(t.amount)))))
      : h('p', { className: 'hint' }, '보낼 돈이 없습니다.'));
    if (result.transfers.length) {
      settleBox.push(h('button', { type: 'button', className: 'quiet copy ico-share', onclick: () => shareSettle(result, byId, members.length) }, '정산 결과 보내기'));
    }
  }
  $('exp-settle').replaceChildren(...settleBox);

  // 지출 목록: 날짜별(날짜 없는 것 먼저), 같은 날은 적은 순서. 멤버만 눌러서 고친다.
  const dates = [...new Set(list.map((e) => e.date))].sort();
  $('exp-list').replaceChildren(...dates.flatMap((date) => {
    const day = list.filter((e) => e.date === date);
    const index = trip.days.findIndex((_, i) => dateOf(i) === date);
    const label = !date ? '날짜 없음' : index >= 0 ? `${index + 1}일차 ${short(date)}(${weekday(date)})` : `${short(date)}(${weekday(date)})`;
    return [
      h('li', { className: 'exp-day' }, h('span', {}, label), h('span', {}, cashText(day.reduce((sum, e) => sum + e.amount, 0)))),
      ...day.map((e) => {
        const count = e.split.filter((id) => byId.has(id)).length || members.length;
        const body = [
          h('span', { className: 'cat' }, CATS[e.cat]),
          h('span', { className: 'what' }, h('b', {}, e.title), h('small', {}, `${byId.get(e.payer)?.name ?? '알 수 없음'} 냄${count ? ` · ${count}명이 나눔` : ''}`)),
          h('span', { className: 'won' }, cashText(e.amount)),
        ];
        return h('li', { className: 'exp-item' }, gate
          ? h('div', { className: 'row-view' }, ...body)
          : h('button', { type: 'button', onclick: () => openExpense(e) }, ...body));
      }),
    ];
  }));
}

async function shareSettle(result, byId, count) {
  const lines = [`[${trip.title}] 여행 경비 정산`, `총 ${cashText(result.total)} (멤버 ${count}명)`, '',
    ...result.transfers.map((t) => `${byId.get(t.from)?.name} → ${byId.get(t.to)?.name}: ${cashText(t.amount)}`)];
  const text = lines.join('\n');
  try {
    if (navigator.share && coarse.matches) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      toast('정산 결과를 복사했습니다. 단톡방에 붙여 넣으세요.');
    }
  } catch (error) {
    if (error?.name !== 'AbortError') toast('복사하지 못했습니다.');
  }
}
const coarse = matchMedia('(pointer: coarse)');

function openExpense(e = null) {
  if (expenseGate()) { renderExpenses(); return; }
  const form = $('expense-dialog').querySelector('form');
  const c = cash();
  const me = account().uid;
  // 고를 수 있는 사람: 지금 멤버, 고치는 지출에 남아 있는 나간 멤버
  const all = people().filter((p) => !p.left || (e && (e.payer === p.id || e.split.includes(p.id))));
  $('expense-heading').textContent = e ? '지출 수정' : '지출 추가';
  form.querySelector('[data-act=delete]').hidden = !e;
  $('expense-symbol').textContent = c.symbol;
  $('expense-unit').textContent = c.unit;
  const today = nowIn(zone()).date;
  const dates = trip.days.map((_, i) => dateOf(i));
  form.elements.date.replaceChildren(new Option('날짜 없음', ''),
    ...dates.map((d, i) => new Option(`${i + 1}일차 ${short(d)}(${weekday(d)})`, d)),
    ...(e?.date && !dates.includes(e.date) ? [new Option(`${short(e.date)}(${weekday(e.date)})`, e.date)] : []));
  form.elements.payer.replaceChildren(...all.map((p) => new Option(p.left ? `${p.name}(나감)` : p.name, p.id)));
  $('expense-split').replaceChildren(...all.map((p) => h('label', {},
    h('input', { type: 'checkbox', name: 'split', value: p.id, checked: e ? (e.split.length ? e.split.includes(p.id) : !p.left) : !p.left }), p.name)));
  $('expense-cats').replaceChildren(...Object.entries(CATS).map(([k, label]) => h('label', {},
    h('input', { type: 'radio', name: 'cat', value: k, checked: (e?.cat ?? 'food') === k }), label)));
  form.elements.title.value = e?.title ?? '';
  form.elements.amount.value = e ? String(e.amount) : '';
  form.elements.date.value = e ? e.date : (dates.includes(today) ? today : '');
  form.elements.payer.value = e?.payer ?? me;
  // '모두'는 언제나 모두를 고른다(다시 눌러도 모두 풀리지 않는다).
  $('split-all').onclick = () => {
    for (const b of form.querySelectorAll('[name=split]')) b.checked = true;
    form.oninput?.();
  };
  openDialog('expense-dialog', {}, {
    check() {
      if (!form.elements.title.value.trim()) return '내용을 적어 주세요.';
      if (!Number.isFinite(parseAmount(form.elements.amount.value))) return '금액을 숫자로 적어 주세요. 예: 3,200';
      if (!form.querySelector('[name=split]:checked')) return '나눌 사람을 한 명 이상 골라 주세요.';
      return '';
    },
    onSave() {
      const amount = parseAmount(form.elements.amount.value);
      const split = [...form.querySelectorAll('[name=split]:checked')].map((b) => b.value);
      // 나눌 사람은 늘 적어 둔다. 나중에 들어온 멤버가 예전 지출을 함께 내지 않도록.
      const next = {
        id: e?.id ?? crypto.randomUUID(),
        date: form.elements.date.value,
        title: form.elements.title.value.trim().slice(0, 80),
        amount: Math.round(amount * 10 ** digits()) / 10 ** digits(),
        payer: form.elements.payer.value,
        split,
        cat: form.querySelector('[name=cat]:checked')?.value ?? 'etc',
      };
      saveExpenses((list) => {
        const at = list.findIndex((x) => x.id === next.id);
        if (at >= 0) list[at] = next;
        else list.push(next);
      }, e ? '지출을 고쳤습니다.' : '지출을 적었습니다.');
    },
    onDelete: () => saveExpenses((list) => list.splice(list.findIndex((x) => x.id === e.id), 1), '지출을 지웠습니다.'),
  });
}

// 지출을 고치고, 지출에 나오는 사람의 이름을 함께 남긴다(멤버가 나가도 정산에 이름이 보이게).
function saveExpenses(fn, message) {
  change((t) => {
    t.expenses ??= [];
    fn(t.expenses);
    const names = new Map((t.people ?? []).map((p) => [p.id, p.name]));
    for (const m of memberList()) names.set(m.uid, (m.name || '이름 없음').slice(0, 20));
    const used = [...new Set(t.expenses.flatMap((x) => [x.payer, ...x.split]))];
    const next = used.filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id) }));
    // 이름이 그대로면 순서와 내용을 건드리지 않는다(쓸데없는 저장을 줄인다).
    if (JSON.stringify(next) !== JSON.stringify(t.people ?? [])) t.people = next;
  }, { message, undo: true, money: true });
}
$('exp-add').onclick = () => openExpense();
$('exp-login').onclick = () => openAccount();

/* ---------- 함께 고치기 ---------- */

function showStatus(status, unsent) {
  const back = status === 'live' && roomStatus === 'offline';
  roomStatus = status;
  if (back && mapFailed) reloadMap();
  // 멤버 전용 여행을 열 수 없으면 일정 대신 안내를 보인다.
  const shut = status === 'locked' || status === 'denied';
  document.body.classList.toggle('waiting', status === 'loading' || shut);
  $('waiting-login').hidden = status !== 'locked' || !canLogin;
  $('waiting-msg').textContent = status === 'locked'
    ? (canLogin
      ? '멤버만 볼 수 있는 여행입니다. 초대받았다면 Google로 로그인하면 바로 들어갈 수 있습니다.'
      : '멤버만 볼 수 있는 여행입니다.')
    : status === 'denied'
      ? '이 여행에 들어갈 수 없습니다. 여행 주인이 멤버에서 내보냈을 수 있습니다. 여행 주인에게 물어봐 주세요.'
      : '공유 일정을 불러오는 중입니다. 오래 걸리면 인터넷 연결을 확인해 주세요.';
  if (shut) document.title = '멤버 전용 여행 - 바로트립';
  $('sync-status').textContent = {
    loading: '',
    connecting: unsent ? '저장하는 중' : '연결하는 중',
    live: unsent ? '저장하는 중' : '일행과 함께 고치는 중',
    offline: unsent ? `연결되면 ${unsent}건을 저장합니다` : '오프라인, 마지막으로 받은 일정입니다',
    gone: '',
    failed: '',
    locked: '',
    denied: '',
  }[status];
}

/* ---------- 함께하는 사람(멤버) ---------- */

let access = null;
const ROLE = { owner: '주인', editor: '편집 가능', viewer: '보기 전용' };
const myRole = () => (access && account() ? access.members[account().uid]?.role ?? null : null);
function readOnly() {
  return Boolean(room && access?.locked && myRole() === 'viewer');
}
function face(m) {
  return m.photo
    ? h('img', { className: 'avatar', src: m.photo, alt: '', referrerPolicy: 'no-referrer' })
    : h('span', { className: 'avatar initial', 'aria-hidden': 'true' }, (m.name || '?').slice(0, 1));
}
// 주인 먼저, 그다음 들어온 순서
const memberList = () => Object.entries(access?.members ?? {})
  .map(([uid, m]) => ({ uid, ...m }))
  .sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : (a.at ?? 0) - (b.at ?? 0)));

function renderMembers() {
  const me = account();
  const list = room ? memberList() : [];
  document.body.classList.toggle('readonly', readOnly());
  renderExpenses();
  // 머리말: 멤버 얼굴
  const shown = list.slice(0, 4);
  $('member-faces').hidden = !list.length;
  $('member-faces').replaceChildren(...shown.map(face),
    ...(list.length > shown.length ? [h('span', { className: 'more-faces' }, `+${list.length - shown.length}`)] : []));
  $('member-faces').setAttribute('aria-label', `함께하는 사람 ${list.length}명`);
  $('room-badge').textContent = access?.locked ? '멤버 전용' : '공유 중';
  $('room-badge').classList.toggle('ico-lock', Boolean(access?.locked));
  $('room-note').textContent = access?.locked
    ? '고친 내용은 멤버 모두에게 바로 보입니다. 로그인한 멤버만 이 여행을 볼 수 있습니다.'
    : '고친 내용은 초대 링크를 가진 모두에게 바로 보입니다. 링크를 아는 사람은 누구나 고칠 수 있으니 일행에게만 보내세요.';
  if (!room) return;
  const owner = access?.owner ?? null;
  const mine = me && owner === me.uid;
  $('lock-state').replaceChildren(...(access?.locked
    ? [h('b', {}, '멤버 전용'), '로그인한 멤버만 볼 수 있습니다. 초대 링크를 받은 사람은 Google로 로그인하면 멤버가 됩니다.']
    : [h('b', {}, '링크 공개'), '초대 링크를 가진 사람은 로그인하지 않아도 보고 고칠 수 있습니다.']));
  $('member-list').replaceChildren(...(list.length ? list.map((m) => {
    const isMe = me?.uid === m.uid;
    const name = `${m.name || '이름 없음'}${isMe ? ' (나)' : ''}`;
    const controls = mine && !isMe
      ? [
        h('select', {
          'aria-label': `${m.name} 권한`,
          onchange: async (e) => {
            if (!await room?.setRole(m.uid, e.target.value)) toast('권한을 바꾸지 못했습니다. 인터넷 연결을 확인해 주세요.');
          },
        }, ...['editor', 'viewer'].map((r) => h('option', { value: r, selected: m.role === r }, ROLE[r]))),
        h('button', {
          type: 'button',
          className: 'kick',
          onclick: async () => {
            if (!confirm(`${m.name}님을 이 여행에서 내보낼까요? 내보낸 사람은 초대 링크로 다시 들어올 수 없습니다.`)) return;
            toast(await room?.removeMember(m.uid) ? `${m.name}님을 내보냈습니다.` : '내보내지 못했습니다. 인터넷 연결을 확인해 주세요.');
          },
        }, '내보내기'),
      ]
      : [h('span', { className: 'role' }, ROLE[m.role] ?? '')];
    return h('li', {}, face(m), h('span', { className: 'who' }, name), ...controls);
  }) : [h('li', { className: 'hint' }, access ? '아직 로그인한 멤버가 없습니다.' : '불러오는 중입니다.')]));
  // 잠그기: 주인이 없으면 누구나(로그인해서) 맡아 잠글 수 있다.
  const canLock = canLogin && me && access && (!owner || mine);
  $('lock-toggle').hidden = !canLock;
  $('lock-toggle').textContent = access?.locked ? '잠금 풀기' : '멤버 전용으로 잠그기';
  $('lock-toggle').className = `quiet ${access?.locked ? 'ico-unlock' : 'ico-lock'}`;
  const blocked = Object.keys(access?.blocked ?? {}).length;
  $('unblock').hidden = !mine || !blocked;
  $('unblock').textContent = `내보낸 사람 ${blocked}명 다시 받기`;
  $('members-login').hidden = !canLogin || Boolean(me);
  if ($('share-dialog').open) renderShareAccess();
}

$('lock-toggle').onclick = () => toggleLock();
async function toggleLock() {
  if (!room) return;
  if (access?.locked) {
    if (!confirm('잠금을 풀까요? 링크 공개로 바뀌어 초대 링크를 가진 사람은 로그인하지 않아도 보고 고칠 수 있게 됩니다.')) return;
    toast(await room.unlock() ? '잠금을 풀었습니다. 이제 링크로 누구나 볼 수 있습니다.' : '잠금을 풀지 못했습니다.');
    return;
  }
  const notJoined = memberList().length <= 1;
  const claim = access?.owner ? '' : '\n\n잠그면 내가 이 여행의 주인이 되어 멤버의 권한을 정할 수 있습니다.';
  if (!confirm(`멤버 전용으로 잠글까요?${claim}\n\n로그인한 멤버만 볼 수 있게 됩니다. 일행은 초대 링크를 열고 Google로 로그인하면 멤버가 됩니다.${notJoined ? '\n\n아직 다른 멤버가 없습니다. 일행이 로그인하지 않았다면 잠근 뒤에는 로그인해야 볼 수 있습니다.' : ''}\n\n카카오톡 안에서는 구글 로그인이 막혀 있어 일행이 다른 브라우저로 열어야 합니다.`)) return;
  toast(await room.lock() ? '멤버 전용으로 잠갔습니다.' : '잠그지 못했습니다. 인터넷 연결을 확인해 주세요.');
}
$('unblock').onclick = async () => {
  const ids = Object.keys(access?.blocked ?? {});
  const results = await Promise.all(ids.map((uid) => room?.unblock(uid)));
  toast(results.every(Boolean) ? '내보낸 사람이 초대 링크로 다시 들어올 수 있습니다.' : '일부를 처리하지 못했습니다. 다시 해 주세요.');
};

let creating = null; // 방금 만들어 서버에 올리는 중인 여행 { id, made }

function joinRoom(id) {
  if (room?.id === id) return;
  room?.leave();
  // 처음 받은 초대 링크일 때만 이 기기에서 따로 고친 일정을 옮길지 묻는다.
  const mine = cachedRoom()?.id === id || known(id) ? null : saved;
  let first = true;
  document.body.classList.add('in-room');
  access = null;
  const ready = creating?.id === id ? creating.made : null;
  creating = null;
  room = openRoom(id, {
    ready,
    onAccess(next) {
      access = next;
      setCardFaces(id, next.members);
      renderMembers();
      if (!listing()) render();
    },
    onStatus(status, unsent) {
      showStatus(status, unsent);
      if (status === 'failed') {
        dropTrip(id);
        leaveRoom();
        history.replaceState(null, '', LIST);
        openLink();
        toast('새 여행을 만들지 못했습니다. 인터넷 연결을 확인하고 잠시 뒤 다시 해 주세요.');
        return;
      }
      if (status !== 'gone') return;
      dropTrip(id);
      leaveRoom();
      toast('공유 일정을 찾을 수 없습니다. 초대 링크를 다시 확인해 주세요.');
    },
    onTrip(next) {
      const spotChanged = first || JSON.stringify(next.spot) !== JSON.stringify(trip.spot);
      trip = next;
      remember(summary(id, next));
      if (first) {
        selected = initialDay();
        refreshCovers([id]);
      }
      document.body.classList.remove('waiting');
      render();
      if (spotChanged) refreshForecast();
      if (first && mine && !sameTrip(mine, next)) offerMine(mine);
      first = false;
      // 길에서 바로 볼 수 있게 미리 받아 둔다.
      for (const { image } of trip.days.flatMap((d) => d.items)) if (image) room?.image(image).catch(() => {});
    },
    onReject: () => toast('저장할 수 없는 내용이라 되돌렸습니다.'),
  });
  renderMembers();
  if (location.hash !== `#r=${id}` && !browsing()) history.replaceState(null, '', `${location.pathname}#r=${id}`);
}

function leaveRoom() {
  room = null;
  access = null;
  renderMembers();
  trip = saved ?? normalizeTrip(SEED);
  selected = initialDay();
  document.body.classList.remove('in-room', 'waiting');
  $('sync-status').textContent = '';
  if (!browsing()) history.replaceState(null, '', location.pathname);
  render();
  refreshForecast();
}

// 초대 링크를 열기 전에 이 기기에서 따로 고친 일정이 있으면 한 번 물어본다.
function offerMine(mine) {
  openDialog('mine-dialog', {}, {
    onSave: () => commit(mine, { message: '내 일정으로 바꿨습니다.', undo: true, day: 0 }),
  });
}

$('leave').onclick = () => {
  if (room.unsent()) {
    toast('아직 저장하지 못한 내용이 있습니다. 인터넷에 연결된 뒤 다시 눌러 주세요.');
    return;
  }
  const { id } = room;
  const owner = access?.owner && access.owner === account()?.uid;
  if (owner && !confirm('이 여행의 주인입니다. 나가도 주인으로 남고, 목록에서만 빠집니다. 나갈까요?')) return;
  room.quit();
  room.leave();
  dropTrip(id);
  leaveRoom();
  history.replaceState(null, '', LIST);
  openLink();
  toast('공유 일정에서 나와 목록에서 뺐습니다. 초대 링크로 다시 들어올 수 있습니다.');
};

const when = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});

// 고친 사람의 얼굴: 기록에 남은 사람 번호(by)로 멤버를 찾는다. 번호가 없는 예전 기록은 같은 이름인 멤버
// (같은 이름이 둘이면 첫 글자만). 로그인하지 않고 고친 기록은 빈 얼굴로 둔다.
function historyFace({ who, by }) {
  const member = by && access?.members[by];
  if (member) return face(member);
  if (!who) return h('span', { className: 'avatar initial nobody', 'aria-hidden': 'true' });
  if (by) return face({ name: who }); // 멤버에서 빠진 사람
  const same = memberList().filter((m) => m.name === who);
  return face(same.length === 1 ? same[0] : { name: who });
}

$('history').onclick = async () => {
  const dialog = $('history-dialog');
  const show = (...nodes) => $('history-list').replaceChildren(...nodes);
  show(h('li', {}, '불러오는 중'));
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.showModal();
  try {
    const entries = await room.history();
    show(...(entries.length ? entries : [null]).map((entry) => (entry ? h('li', {},
      historyFace(entry),
      h('div', { className: 'what' }, h('time', {}, when.format(entry.at)), entry.who ? h('span', { className: 'who' }, ` · ${entry.who}`) : '', h('p', {}, entry.text)),
      h('button', {
        type: 'button',
        className: 'remove',
        'aria-label': `${entry.text} 되돌리기`,
        hidden: readOnly(),
        onclick: () => {
          room?.push(entry.undo, `되돌림: ${entry.text}`.slice(0, 200));
          dialog.close();
          toast('되돌렸습니다.');
        },
      }, '되돌리기')) : h('li', {}, '아직 고친 내용이 없습니다.'))));
  } catch {
    show(h('li', {}, '기록을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'));
  }
};

/* ---------- 여행 목록 ---------- */

// 화면 바꾸기: trip(일정), list(내 여행), home(여행 홈), pub(공개 일정 자세히)
const page = () => document.body.dataset.page ?? 'trip';
function showPage(next, pid = null) {
  const before = page();
  document.body.dataset.page = next;
  document.body.classList.toggle('listing', next !== 'trip');
  $('trip-list').hidden = next !== 'list';
  $('home').hidden = next !== 'home';
  $('pub').hidden = next !== 'pub' && next !== 'user';
  // 메뉴에서 지금 화면 표시
  for (const a of document.querySelectorAll('.rail a.go[data-page]')) a.setAttribute('aria-current', a.dataset.page === next ? 'page' : 'false');
  document.querySelector('.rail [data-go="top"]').setAttribute('aria-current', next === 'trip' ? 'page' : 'false');
  if (next === 'list') {
    document.title = '내 여행 - 바로트립';
    renderList();
    if (before !== 'list') { scrollTo(0, 0); $('list-title').focus({ preventScroll: true }); }
  } else if (next === 'home') {
    document.title = '여행 홈 - 바로트립';
    renderHome();
    if (before !== 'home') { scrollTo(0, 0); $('home-title').focus({ preventScroll: true }); }
    // 일정 화면의 '오사카 일정 더 보기'처럼 여행지를 골라 들어오면 그 목록으로 내린다.
    if (before !== 'home' && location.hash.startsWith('#d=')) $('pub-title').scrollIntoView({ block: 'start' });
  } else if (next === 'pub') {
    scrollTo(0, 0);
    renderPub(pid).then(() => $('pub-name')?.focus({ preventScroll: true }));
  } else if (next === 'user') {
    scrollTo(0, 0);
    renderUser(pid).then(() => $('pub-name')?.focus({ preventScroll: true }));
  } else if (before !== 'trip') {
    render();
  }
}
const showList = (on) => (on ? showPage('list') : page() !== 'trip' && showPage('trip'));

// 2026.12.26 (토) ~ 12.29 (화)
const dotDate = (d) => `${d.slice(5, 7)}.${d.slice(8, 10)} (${weekday(d)})`;
const tripDates = (start, days) => `${start.slice(0, 4)}.${dotDate(start)} ~ ${dotDate(addDays(start, days - 1))}`;
const nights = (days) => (days > 1 ? `${days - 1}박 ${days}일` : '당일치기');

// 여행 한 줄: 작은 표지 사진, 이름과 깃발, 날짜, D-day·할 일·공유 상태, 더보기 메뉴.
// 카드 아무 데나 누르면 열린다(.open 단추가 카드 전체를 덮는다).
// 올해 여행은 연도를 빼고 보인다: 01.20 (수) ~ 01.23 (토)
const shortDates = (start, days, year) => {
  const end = addDays(start, days - 1);
  const head = start.slice(0, 4) === year ? dotDate(start) : `${start.slice(0, 4)}.${dotDate(start)}`;
  return days > 1 ? `${head} ~ ${dotDate(end)}` : head; // 해를 넘겨도 끝 날짜는 연도 없이(이어지는 날이라 헷갈리지 않는다)
};
function tripCard(t) {
  const country = countryOf(t);
  const photo = coverPhoto(t.id);
  const kind = t.example ? '예시' : '이 기기에만';
  const today = nowIn(zone()).date;
  const more = h('details', { className: 'more' },
    h('summary', { className: 'ico-more', 'aria-label': `${t.title} 메뉴` }),
    h('div', { className: 'more-menu' },
      h('button', { type: 'button', onclick: t.onOpen }, '열기'),
      h('button', { type: 'button', onclick: () => pickCover(t) }, photo ? '표지 사진 바꾸기' : '표지 사진 넣기'),
      photo ? h('button', { type: 'button', onclick: () => clearCover(t, photo) }, '기본 그림으로') : null,
      t.onDrop ? h('button', { type: 'button', className: 'remove-trip', onclick: t.onDrop }, '목록에서 빼기') : null));
  const count = countdown(t.start, t.days, today);
  return h('li', { className: `my-trip${t.current ? ' current' : ''}${t.past ? ' past' : ''}` },
    h('img', {
      className: 'my-trip-img', alt: '', loading: 'lazy', width: 84, height: 84,
      src: photo ?? photoFor({ country: t.country ?? country.code, city: t.place ?? '', title: t.title })
        ?? `icons/covers/${coverOf(t.country ?? country.code, `${t.title} ${t.place ?? ''}`)}.svg`,
    }),
    h('div', { className: 'my-trip-body' },
      h('h2', {},
        h('button', { type: 'button', className: 'open', onclick: t.onOpen, 'aria-current': t.current ? 'page' : 'false' }, t.title),
        h('span', { className: 'flag', title: country.name, 'aria-hidden': 'true' }, flagOf(country.code))),
      h('p', { className: 'my-trip-when' }, shortDates(t.start, t.days, today.slice(0, 4))),
      h('p', { className: 'my-trip-meta' },
        t.past ? null : h('span', { className: 'my-trip-count' }, count),
        h('span', {}, nights(t.days)),
        t.todo?.[1] ? h('span', { className: 'ico-check' }, `할 일 ${t.todo[0]}/${t.todo[1]}`) : null,
        // 거의 모든 여행이 공유 중이라 그때는 적지 않는다
        t.local ? h('span', { className: 'ico-device' }, kind) : null,
        t.current ? h('span', { className: 'my-trip-now' }, '보는 중') : null,
        cardFacesOf(t))),
    more);
}

// 카드 표지 위 멤버 얼굴(로그인한 멤버가 있을 때만)
function cardFacesOf(t) {
  const faces = t.local ? null : cardFaces(t.id);
  if (!faces?.list.length) return null;
  const more = faces.total - faces.list.length;
  return h('div', { className: 'faces card-faces', 'aria-label': `함께하는 사람 ${faces.total}명`, role: 'img' },
    ...faces.list.map((m) => face({ name: m.n, photo: m.p })),
    more > 0 ? h('span', { className: 'more-faces' }, `+${more}`) : null);
}

// 다른 일정으로 옮기기 전에, 지금 공유 일정에 아직 보내지 못한 수정이 있으면 막는다.
function canSwitch() {
  if (!room?.unsent()) return true;
  toast('아직 저장하지 못한 내용이 있습니다. 인터넷에 연결된 뒤 다시 골라 주세요.');
  return false;
}

// 표지 사진: 카드 메뉴에서 고른다. 공유 일정은 서버에 올려 일행도 보고, 이 기기에는 사본을 둔다.
let coverFor = null;
function pickCover(t) {
  coverFor = t;
  $('cover-file').value = '';
  $('cover-file').click();
}

// 표지 알림: 여행 정보 수정 창이 열려 있으면 알림이 창에 가리므로 창 안에 보인다.
function coverNotice(message, undo = null) {
  if (!$('trip-dialog').open) return toast(message, undo);
  $('cover-note').textContent = message;
  $('cover-undo').hidden = !undo;
  $('cover-undo').onclick = () => { $('cover-undo').hidden = true; undo(); };
}

// 표지를 바꾼다(url이 null이면 기본 그림). 공유 일정은 먼저 서버에 올린다. 성공하면 true
async function changeCover(t, url) {
  if (!t.local) {
    if (!await putCover(t.id, url)) {
      coverNotice('표지 사진을 일행에게 보내지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요.');
      return false;
    }
    markCoverSynced(t.id);
  }
  if (!setCoverPhoto(t.id, url)) coverNotice('이 기기에 사진을 저장할 공간이 모자랍니다. 일행에게는 보입니다.');
  if (listing()) renderList();
  else render();
  if ($('trip-dialog').open) renderCoverEdit();
  return true;
}

$('cover-file').onchange = async () => {
  const t = coverFor;
  const file = $('cover-file').files[0];
  if (!t || !file) return;
  const url = await shrinkPhoto(file);
  if (!url) return coverNotice('이 파일은 사진으로 읽지 못했습니다. JPG나 PNG 사진을 골라 주세요.');
  const before = coverPhoto(t.id);
  coverNotice('표지 사진을 넣는 중입니다.');
  if (!await changeCover(t, url)) return;
  coverNotice(t.local ? '표지 사진을 넣었습니다.' : '표지 사진을 넣었습니다. 일행에게도 보입니다.', () => changeCover(t, before));
};
async function clearCover(t, photo) {
  if (await changeCover(t, null)) coverNotice('기본 그림으로 바꿨습니다.', () => changeCover(t, photo));
}

// 공유 일정의 표지를 서버에서 받아 온다. 한 일정은 10분에 한 번만 묻는다.
const coverChecked = new Map();
// 카드 얼굴: 여행마다 10분에 한 번 서버의 멤버 목록을 받는다.
const facesChecked = new Map();
async function refreshFaces(ids) {
  const due = ids.filter((id) => Date.now() - (facesChecked.get(id) ?? 0) > 600000);
  if (!due.length) return;
  let changed = false;
  await Promise.all(due.map(async (id) => {
    facesChecked.set(id, Date.now());
    let members;
    try { members = await getMembers(id); } catch { facesChecked.delete(id); return; }
    if (members === null) return; // 멤버 전용이라 볼 수 없으면 알던 얼굴을 그대로 둔다
    const before = JSON.stringify(cardFaces(id));
    setCardFaces(id, members);
    if (JSON.stringify(cardFaces(id)) !== before) changed = true;
  }));
  if (changed && listing()) renderList();
}

async function refreshCovers(ids) {
  const due = ids.filter((id) => Date.now() - (coverChecked.get(id) ?? 0) > 600000);
  if (!due.length) return;
  let changed = false;
  await Promise.all(due.map(async (id) => {
    coverChecked.set(id, Date.now());
    let server;
    try { server = await getCover(id); } catch { coverChecked.delete(id); return; }
    const mine = coverPhoto(id);
    if (server) {
      if (server !== mine) { setCoverPhoto(id, server); changed = true; }
      markCoverSynced(id);
    } else if (mine && !coverSynced(id)) {
      // 예전에 이 기기에만 넣어 둔 사진은 이번에 일행에게 보낸다.
      if (await putCover(id, mine)) markCoverSynced(id);
    } else if (mine) {
      setCoverPhoto(id, null); // 일행이 기본 그림으로 바꿨다
      changed = true;
    }
  }));
  if (changed) {
    if (listing()) renderList();
    else render();
  }
}

const listView = { filter: 'all', sort: 'date', allPast: false };

function renderList() {
  const today = nowIn(zone()).date;
  const shared = (t) => ({
    ...t,
    current: room?.id === t.id,
    onOpen() {
      if (room?.id !== t.id && !canSwitch()) return;
      location.hash = `#r=${t.id}`;
    },
    onDrop() {
      // 지금 보는 일정이면 '공유 일정에서 나가기'와 같다. 보내지 못한 수정이 있으면 막는다.
      if (room?.id === t.id) {
        if (!canSwitch()) return;
        room.leave();
        leaveRoom();
      }
      dropTrip(t.id);
      renderList();
      toast(`"${t.title}"을 목록에서 뺐습니다. 초대 링크로 다시 들어올 수 있습니다.`, () => { remember(t); renderList(); });
    },
  });
  const list = readList();
  const none = !list.length;
  const entries = list.map(shared);
  // 이 기기에서 고친 일정이 있거나, 아직 아무 여행도 없거나, 지금 보는 중일 때만 보인다.
  if (saved || none || !room) {
    const local = saved ?? normalizeTrip(SEED);
    entries.push({
      ...summary('local', local, room ? 0 : Date.now()),
      place: guessPlace(local.title) ?? local.spot?.name ?? null,
      local: true,
      example: !saved,
      current: !room,
      onOpen() {
        if (!canSwitch()) return;
        if (room) {
          room.leave();
          leaveRoom();
        }
        history.pushState(null, '', location.pathname);
        showList(false);
        scrollTo(0, 0);
      },
    });
  }
  // 장소가 없으면 여행 이름에서 도시 이름을 찾는다.
  for (const t of entries) t.place = guessPlace(t.title) ?? t.place;
  const home = (t) => countryOf(t).code === 'KR';
  const counts = { all: entries.length, home: entries.filter(home).length, abroad: entries.filter((t) => !home(t)).length };
  for (const b of $('list-filters').children) {
    const f = b.dataset.filter;
    b.replaceChildren(`${{ all: '전체', home: '국내', abroad: '해외' }[f]} `, h('span', { className: 'seg-count' }, String(counts[f])));
    b.setAttribute('aria-pressed', String(f === listView.filter));
  }
  const shown = entries.filter((t) => listView.filter === 'all' || (listView.filter === 'home') === home(t));
  const { coming, past } = arrange(shown, today);
  for (const t of past) t.past = true;
  $('list-sort').textContent = listView.sort === 'recent' ? '최근 연 순' : '출발일순';
  $('list-sort').setAttribute('aria-label', `정렬: ${$('list-sort').textContent}. 누르면 ${listView.sort === 'recent' ? '출발일순' : '최근 연 순'}으로 바뀝니다`);
  // 출발일순은 '다가오는 여행'과 '지난 여행'으로 나눈다. 지난 여행은 처음에 셋만.
  const grouped = listView.sort !== 'recent';
  const first = grouped ? coming : [...shown].sort((a, b) => b.at - a.at);
  const later = grouped ? past : [];
  $('trip-cards').replaceChildren(...first.map(tripCard));
  $('past-cards').replaceChildren(...(listView.allPast ? later : later.slice(0, 3)).map(tripCard));
  $('coming-title').hidden = !grouped || !first.length || !later.length;
  $('past-title').hidden = !later.length;
  $('past-title').textContent = `지난 여행 ${later.length}`;
  $('past-more').hidden = listView.allPast || later.length <= 3;
  $('past-more').textContent = `지난 여행 ${later.length}개 모두 보기`;
  $('list-none').hidden = shown.length > 0;
  if (canSync) {
    refreshCovers(list.map((t) => t.id));
    refreshFaces(list.filter((t) => !t.local).map((t) => t.id));
  }
  // 공유 일정이 없을 때는 무엇을 하면 되는지와 단추 하나만 보인다.
  $('list-empty').hidden = !none || !canSync;
  $('new-trip').hidden = !canSync;
  $('list-hint').hidden = none;
}

for (const b of $('list-filters').children) {
  b.onclick = () => { listView.filter = b.dataset.filter; listView.allPast = false; renderList(); };
}
// 정렬은 단추 하나로 번갈아 바꾼다(휴대폰에서 거르기 단추와 한 줄에 들어가게).
$('list-sort').onclick = () => { listView.sort = listView.sort === 'recent' ? 'date' : 'recent'; renderList(); };
$('past-more').onclick = () => { listView.allPast = true; renderList(); };
// 더보기 메뉴는 하나만 열린다. 메뉴 밖을 누르거나, 메뉴에서 하나를 고르거나, Esc를 누르면 닫는다.
const openMenus = () => document.querySelectorAll('.my-trip details.more[open]');
document.addEventListener('click', (event) => {
  const picked = event.target.closest('.more-menu button');
  for (const d of openMenus()) if (!d.contains(event.target) || picked) d.open = false;
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  for (const d of openMenus()) {
    const inside = d.contains(document.activeElement);
    d.open = false;
    if (inside) d.querySelector('summary').focus();
  }
});


// 새 여행 만들기 창. 여행 홈의 여행지에서 열면 이름·나라를 채우고, 고른 추천 장소를 일정 보관소에 넣어 만든다.
$('new-trip').onclick = () => openNewTrip();
function openNewTrip({ title: name = '', country: where = 'JP', dest = null } = {}) {
  if (account()) warmUp();
  const form = $('new-trip-dialog').querySelector('form');
  // 여행 이름에 도시나 나라 이름이 있으면 나라를 미리 고른다. 직접 고르면 그 뒤로는 따라가지 않는다.
  let picked = false;
  form.elements.country.onchange = () => { picked = true; };
  form.elements.title.oninput = () => {
    const guess = guessCountry(form.elements.title.value);
    // 찾기 칸에 나라를 찾는 중이면 그대로 둔다.
    if (!picked && guess && !form.querySelector('.country-search').value) form.elements.country.value = guess;
  };
  openDialog('new-trip-dialog', { title: name, start: addDays(nowIn(zone()).date, 30), count: 3, country: where }, {
    onSave({ title, start, count, country }) {
      startTrip({ title, start, country, days: resizeDays([], Number(count)), todos: [] },
        '새 여행을 만들었습니다. 일정 공유를 눌러 일행에게 초대 링크를 보내세요.',
        // 여행 홈의 여행지에서 만들었으면 그곳의 추천 관광지 목록을 바로 열어 고르게 한다.
        dest ? () => openSpots(dest) : null);
    },
  });
}

// 새 공유 일정을 만들어 연다(새 여행 만들기, 공개 일정 가져오기).
function startTrip(raw, message, then = null) {
  let fresh;
  try {
    fresh = normalizeTrip(raw);
  } catch {
    toast('날짜를 확인해 주세요.');
    return;
  }
  if (!canSync) { toast('지금은 새 여행을 만들 수 없습니다.'); return; }
  if (!canSwitch()) return;
  // 서버에 올라가는 동안 바로 열어 둔다. 고친 내용은 다 올라간 뒤 보낸다.
  const id = newRoomId();
  const made = createRoom(id, fresh);
  creating = { id, made };
  remember(summary(id, fresh));
  location.hash = `#r=${id}`;
  made.then(() => { toast(message); if (room?.id === id) then?.(); }, () => {});
}

function openLink() {
  if (location.hash === LIST) {
    showList(true);
    return;
  }
  if (location.hash === HOME || location.hash.startsWith('#d=')) {
    showPage('home');
    return;
  }
  const pid = /^#p=([\w-]{1,40})$/.exec(location.hash)?.[1];
  if (pid) {
    showPage('pub', pid);
    return;
  }
  const uid = /^#u=([\w-]{1,128})$/.exec(location.hash)?.[1];
  if (uid) {
    showPage('user', uid);
    return;
  }
  // 새 일정을 여는 중이면 불러올 때까지 예전 일정을 보이지 않는다.
  const id = /^#r=(.+)$/.exec(location.hash)?.[1];
  if (canSync && id && ROOM_ID.test(id)) joinRoom(id);
  showList(false);
  if (!(canSync && id && ROOM_ID.test(id))) receiveShared();
}

/* ---------- 시작 ---------- */

async function refreshForecast() {
  forecast = trip.spot ? await loadForecast(trip.spot) : null;
  renderWeather();
}

// 주소만으로 열면 여행 목록부터 보인다. 새 버전으로 바꾸느라 다시 연 경우는 보던 일정으로 돌아간다.
if (!location.hash && resumeDay === null) history.replaceState(null, '', HOME);
initExplore({ toast, openDialog, openAccount, startTrip, openNewTrip, onPublishChange: renderPublishState });
initProfile({
  toast, openDialog, openAccount,
  onProfileChange() {
    renderAccount();
    if (page() === 'home') renderHome();
    const uid = /^#u=([\w-]{1,128})$/.exec(location.hash)?.[1];
    if (uid) renderUser(uid);
  },
});
const opened = location.hash;
// 공유 일정을 열 때는 예시 일정과 그 지도를 먼저 불러오지 않는다.
// 마지막으로 본 공유 일정은 목록을 보는 동안에도 받아 두어 인터넷 없이 열 수 있게 한다.
const joining = canSync && (opened.startsWith('#r=') ? ROOM_ID.test(opened.slice(3)) : cachedRoom());
if (joining) document.body.classList.add('waiting');
else {
  if (opened !== LIST) render();
  refreshForecast();
}
if (canSync && cachedRoom() && !opened.startsWith('#r=')) joinRoom(cachedRoom().id);
if (opened.startsWith('#t=')) history.replaceState(null, '', location.pathname + opened);
openLink();

addEventListener('hashchange', openLink);
// 다른 탭에서 고친 내용을 따라간다.
addEventListener('storage', ({ key }) => {
  if (key !== STORE && key !== null) return;
  saved = readSaved();
  if (room) return;
  trip = saved ?? normalizeTrip(SEED);
  render();
});
addEventListener('online', () => { retryFailed(); if (mapFailed) reloadMap(); else render(); });
addEventListener('offline', () => render());
// 지도 크기가 바뀌면 번호 핀 위치를 다시 계산한다.
const mapSize = () => `${$('map').clientWidth}x${$('map').clientHeight}`;
let lastSize = mapSize();
new ResizeObserver(() => {
  if (!$('map').clientWidth || mapSize() === lastSize) return;
  lastSize = mapSize();
  render();
}).observe($('map'));
// 켜 둔 채로 시간이 지나면 '다음 일정'과 D-day를 갱신한다.
setInterval(() => { if (!document.hidden) render(); }, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  render();
  refreshForecast();
});

// 새 버전이 다 받아지면, 입력 중이 아닐 때 한 번 다시 열어 바꾼다.
async function keepFresh() {
  const workers = navigator.serviceWorker;
  let switching = false;
  if (workers.controller) {
    workers.addEventListener('controllerchange', () => {
      if (switching) return;
      switching = true;
      try { sessionStorage.setItem(RESUME, selected); } catch { /* 첫 날짜부터 보인다 */ }
      location.reload();
    });
  }
  const registration = await workers.register('sw.js', { updateViaCache: 'none' });
  const typing = () => document.querySelector('dialog[open]') || $('todo-text').value;
  const offer = () => {
    if (!registration.waiting || !workers.controller) return;
    if (typing()) setTimeout(offer, 2000);
    else registration.waiting.postMessage('activate');
  };
  offer();
  registration.addEventListener('updatefound', () => {
    const next = registration.installing;
    next.addEventListener('statechange', () => { if (next.state === 'installed') offer(); });
  });
  let checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || Date.now() - checked < 60000) return;
    checked = Date.now();
    registration.update().catch(() => {});
  });
}

/* ---------- 구글 로그인(여행 목록 맞추기) ---------- */

document.body.classList.toggle('can-login', canLogin);
const PENDING = 'baro-trip:account-drops';
const pendingDrops = () => { try { return JSON.parse(localStorage.getItem(PENDING)) ?? []; } catch { return []; } };
const setPendingDrops = (ids) => { try { localStorage.setItem(PENDING, JSON.stringify(ids)); } catch { /* 다음에 */ } };
let syncState = { at: 0, error: '' };

// 오른쪽 위 계정 단추: 로그인 전에는 '로그인', 로그인하면 얼굴. 얼굴을 누르면 계정 메뉴가 열린다.
function renderAccountChip() {
  const me = account();
  for (const btn of document.querySelectorAll('.account-btn')) {
    btn.classList.toggle('in', Boolean(me));
    btn.classList.toggle('out', !me);
    const round = btn.classList.contains('round');
    if (!me) {
      btn.className = btn.className.replace(/ ?ico-user/g, '') + (round ? ' ico-user' : '');
      btn.replaceChildren(round ? h('span', { className: 'sr' }, '로그인') : '로그인');
      btn.setAttribute('aria-label', 'Google로 로그인');
      btn.removeAttribute('aria-haspopup');
    } else {
      btn.classList.remove('ico-user');
      btn.replaceChildren(avatar(me));
      btn.setAttribute('aria-label', `내 계정: ${me.name || me.email}`);
      btn.setAttribute('aria-haspopup', 'menu');
    }
    btn.title = me ? (me.name || me.email) : '로그인';
  }
  if (!me) closeAccountMenu();
  // 로그인하면 좋아요·저장 표시가, 로그아웃하면 '내가 공개한 일정'이 바뀐다.
  if (page() === 'home') renderHome();
}

let menuFrom = null;
function closeAccountMenu() {
  $('account-menu').hidden = true;
  menuFrom?.setAttribute('aria-expanded', 'false');
  menuFrom = null;
}
function openAccountMenu(btn) {
  const me = account();
  if (!me) return openAccount();
  if (menuFrom === btn) return closeAccountMenu();
  closeAccountMenu();
  closeMore();
  menuFrom = btn;
  btn.setAttribute('aria-expanded', 'true');
  $('account-menu-face').replaceChildren(avatar(me));
  $('account-menu-name').textContent = me.name || '이름 없음';
  $('account-menu-email').textContent = me.email;
  $('account-menu').hidden = false;
  placeAccountMenu();
  $('account-menu-open').focus({ preventScroll: true });
}
// 메뉴는 단추 바로 아래에 붙는다. 화면을 굴리면 단추를 따라간다.
function placeAccountMenu() {
  if (!menuFrom) return;
  const r = menuFrom.getBoundingClientRect();
  const menu = $('account-menu');
  menu.style.top = `${Math.round(r.bottom + 8)}px`;
  menu.style.right = `${Math.max(12, Math.round(innerWidth - r.right))}px`;
}
for (const btn of document.querySelectorAll('.account-btn')) {
  btn.onclick = (e) => { e.stopPropagation(); openAccountMenu(btn); };
}
$('account-menu-open').onclick = () => { closeAccountMenu(); openAccount(); };
$('account-menu-out').onclick = () => { closeAccountMenu(); $('sign-out').click(); };
document.addEventListener('click', (e) => { if (menuFrom && !$('account-menu').contains(e.target)) closeAccountMenu(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menuFrom) { const from = menuFrom; closeAccountMenu(); from.focus(); }
});
addEventListener('resize', placeAccountMenu);
addEventListener('scroll', placeAccountMenu, { passive: true });
function avatar(me) {
  return me.photo
    ? h('img', { className: 'avatar', src: me.photo, alt: '', referrerPolicy: 'no-referrer' })
    : h('span', { className: 'avatar initial', 'aria-hidden': 'true' }, (me.name || me.email || '?').slice(0, 1));
}

// 이 기기의 여행 목록과 계정의 목록을 맞춘다.
let syncing = null;
function syncAccount() {
  if (!canLogin || !account()) return Promise.resolve();
  syncing ??= (async () => {
    try {
      for (const id of pendingDrops()) await dropCloud(id);
      setPendingDrops([]);
      const { list, upload } = mergeLists(readList(), await cloudList(), syncedIds());
      for (const t of upload) await putCloud(t);
      writeList(list);
      setSyncedIds(list.map((t) => t.id));
      syncState = { at: Date.now(), error: '' };
    } catch (error) {
      syncState = { ...syncState, error: error instanceof AuthError && error.code === 'SIGNED_OUT' ? '' : '인터넷 연결을 확인해 주세요. 연결되면 다시 맞춥니다.' };
    } finally {
      syncing = null;
      renderAccountChip();
      if (listing()) renderList();
      if ($('account-dialog').open) renderAccount();
    }
  })();
  return syncing;
}

// 목록이 바뀌면 바로 계정에도 반영한다. 실패하면 다음에 맞출 때 다시 한다.
onListChange(({ put, drop }) => {
  if (!canLogin || !account()) return;
  if (put) {
    putCloud(put).then(() => setSyncedIds([...new Set([...syncedIds(), put.id])])).catch(() => {});
  }
  if (drop) {
    setSyncedIds(syncedIds().filter((id) => id !== drop));
    dropCloud(drop).catch(() => setPendingDrops([...new Set([...pendingDrops(), drop])]));
  }
});

const ago = new Intl.RelativeTimeFormat('ko', { numeric: 'auto' });
function renderAccount() {
  const me = account();
  $('account-out').hidden = Boolean(me);
  $('account-in').hidden = !me;
  if (!me) {
    const inApp = inAppBrowser();
    $('inapp-note').hidden = !inApp;
    $('gsi-button').hidden = Boolean(inApp);
    return;
  }
  $('account-name').textContent = me.name || '이름 없음';
  $('account-email').textContent = me.email;
  $('account-photo').hidden = !me.photo;
  if (me.photo) $('account-photo').src = me.photo;
  $('account-initial').hidden = Boolean(me.photo);
  $('account-initial').textContent = (me.name || me.email || '?').slice(0, 1);
  const count = readList().length;
  const minutes = Math.round((syncState.at - Date.now()) / 60000);
  // 여행자 프로필
  const prof = myProfile();
  $('account-creator-note').textContent = prof
    ? `여행자 닉네임: ${prof.nick} · 팔로워 ${prof.followers}명`
    : '여행자 프로필을 만들면 일정을 공개할 때 내 닉네임과 페이지로 보이고, 사람들이 나를 팔로우할 수 있어요.';
  $('account-profile').textContent = prof ? '프로필 고치기' : '여행자 프로필 만들기';
  $('account-page').hidden = !prof;
  $('account-sync').textContent = syncState.error
    || (syncing ? '여행 목록을 동기화하는 중입니다.'
      : syncState.at ? `${minutes === 0 ? '방금' : ago.format(minutes, 'minute')} 여행 ${count}개를 동기화했습니다. 다른 기기에서도 같은 계정으로 로그인하면 이 목록이 그대로 보입니다.`
        : '아직 동기화하지 않았습니다.');
}

// 구글 로그인 단추: 창을 열 때 한 번만 불러온다.
let gsiLoaded = null;
function loadGsi() {
  gsiLoaded ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve(window.google?.accounts?.id);
    script.onerror = () => { gsiLoaded = null; reject(new Error('구글 로그인 단추를 불러오지 못했습니다')); };
    document.head.append(script);
  });
  return gsiLoaded;
}
function showAccountError(message) {
  $('account-error').textContent = message;
  $('account-error').hidden = !message;
}
async function renderGsiButton() {
  if (account() || inAppBrowser()) return;
  try {
    const gsi = await loadGsi();
    gsi.initialize({ client_id: clientId, callback: onCredential, ux_mode: 'popup', auto_select: false, itp_support: true });
    gsi.renderButton($('gsi-button'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ko', width: 280 });
  } catch {
    showAccountError('구글 로그인 단추를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.');
  }
}
async function onCredential({ credential }) {
  showAccountError('');
  try {
    const me = await signIn(credential);
    renderAccount();
    renderAccountChip();
    room?.reconnect();
    renderMembers();
    if (roomStatus === 'locked') $('account-dialog').close();
    saveProfile(me).catch(() => {});
    await syncAccount();
    toast(`${me.name || me.email}님, 로그인했습니다. 여행 목록을 동기화했습니다.`);
    // 처음 로그인했으면 여행자 프로필(닉네임)을 만들게 한다.
    await askProfileAfterLogin(() => $('account-dialog').close());
    renderAccount();
  } catch {
    showAccountError('로그인하지 못했습니다. 잠시 뒤 다시 해 주세요.');
  }
}

function openAccount() {
  showAccountError('');
  renderAccount();
  if (account()) refreshCreators().then(renderAccount);
  $('account-dialog').showModal();
  renderGsiButton();
  if (account()) syncAccount();
}
$('account-close').onclick = () => $('account-dialog').close();
$('account-profile').onclick = () => { $('account-dialog').close(); openProfile(); };
$('account-page').onclick = () => { $('account-dialog').close(); location.hash = `#u=${account().uid}`; };
$('account-sync-now').onclick = () => { syncAccount(); renderAccount(); };
$('sign-out').onclick = () => {
  signOut();
  window.google?.accounts?.id?.disableAutoSelect();
  room?.reconnect();
  renderMembers();
  renderAccount();
  renderAccountChip();
  renderGsiButton();
  toast('로그아웃했습니다. 이 기기의 여행 목록은 그대로 남습니다.');
};
$('delete-account').onclick = async () => {
  if (!confirm('계정을 지울까요? 계정에 둔 여행 목록과 프로필, 여행 홈에 공개한 일정과 좋아요·저장 기록이 지워집니다.')) return;
  try {
    await forgetMe();
    await deleteAccount();
    setPendingDrops([]);
    room?.reconnect();
    renderMembers();
    renderAccount();
    renderAccountChip();
    renderGsiButton();
    toast('계정을 지웠습니다. 이 기기의 여행 목록은 그대로 남습니다.');
  } catch (error) {
    $('account-sync').textContent = error instanceof AuthError && /TOO_OLD|INVALID_ID_TOKEN/.test(error.code)
      ? '보안을 위해 로그아웃한 뒤 다시 로그인하고 바로 지워 주세요.'
      : '계정을 지우지 못했습니다. 인터넷 연결을 확인해 주세요.';
  }
};
$('open-outside').onclick = () => {
  const url = location.href;
  if (inAppBrowser() === 'kakao') location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  else if (/Android/i.test(navigator.userAgent)) {
    location.href = `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`;
  } else $('copy-link').click();
};
$('copy-link').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    $('copy-link').textContent = '복사했습니다';
  } catch {
    $('copy-link').textContent = '복사하지 못했습니다';
  }
};

renderAccountChip();
if (account()) syncAccount();
let lastSync = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !account() || Date.now() - lastSync < 60000) return;
  lastSync = Date.now();
  syncAccount();
});

if (location.search) history.replaceState(null, '', location.pathname + location.hash);
if ('serviceWorker' in navigator) keepFresh().catch(() => {});
