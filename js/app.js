import {
  KINDS, MAX_STOPS, ZOOMS, addDays, decodeTrip, diffDays, directionsUrl, encodeTrip, mapEmbedUrl, mapBaseUrl,
  nextItem, normalizeItem, normalizeTrip, nowIn, placeUrl, resizeDays, routeStops, sameTrip, sortItems, weekday,
} from './trip.js';
import { SEED, upgradeSaved } from './seed.js';
import { h, svg } from './dom.js';
import { drawEvents } from './eventmap.js';
import { eventStops } from './geo.js';
import { locate, lookUp, retryFailed } from './places.js';
import { loadForecast } from './weather.js';

const STORE = 'baro-trip:v1';
const ZONE = 'Asia/Tokyo';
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
let selected = initialDay();

function initialDay() {
  const i = diffDays(trip.start, nowIn(ZONE).date);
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
function commit(next, { message = '', undo = false, day = selected } = {}) {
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

function render() {
  const focusKey = document.activeElement?.dataset?.key;
  selected = Math.min(selected, trip.days.length - 1);
  renderHeader();
  renderDays();
  renderDay();
  renderTodos();
  if (focusKey) document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
}

function renderHeader() {
  const last = dateOf(trip.days.length - 1);
  const until = diffDays(nowIn(ZONE).date, trip.start);
  const left = trip.todos.filter((t) => !t.done).length;
  document.title = `${trip.title} - 바로트립`;
  $('trip-title').textContent = trip.title;
  $('trip-dates').textContent =
    `${trip.start.slice(0, 4)}년 ${short(trip.start)}(${weekday(trip.start)}) ~ ${short(last)}(${weekday(last)})`;
  $('dday').textContent = until > 0 ? `D-${until}` : -until < trip.days.length ? `${1 - until}일차` : '다녀옴';
  $('todo-jump').textContent = left ? `할 일 ${left}개 남음` : '할 일 모두 완료';
}

const SHIELD = 'M9 3C18 1 30 1 39 3C44 4 46 9 44 14C41 25 36 32 29 39C26 42 22 42 19 39C12 32 7 25 4 14C2 9 4 4 9 3Z';
const shield = () => svg('svg', { viewBox: '0 0 48 44', 'aria-hidden': 'true' }, svg('path', { d: SHIELD }));

function renderDays() {
  const today = nowIn(ZONE).date;
  const { scrollLeft } = $('days');
  $('days').replaceChildren(...trip.days.map((_, i) => {
    const date = dateOf(i);
    const tab = h('button', {
      type: 'button',
      className: 'day-tab',
      key: `day-${i}`,
      'aria-pressed': String(i === selected),
      'aria-label': `${i + 1}일차, ${full(date)}${date === today ? ', 오늘' : ''}`,
      onclick: () => { selected = i; render(); },
    },
    h('span', { className: 'shield' }, shield(), h('b', {}, String(i + 1))),
    h('span', { className: 'tab-date' }, `${short(date)} ${weekday(date)}`));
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
  const day = trip.days[selected];
  const date = dateOf(selected);
  const now = nowIn(ZONE);
  const next = date === now.date ? nextItem(day.items, now.time) : null;
  $('day-date').textContent = `${selected + 1}일차, ${full(date)}`;
  $('day-title').textContent = day.title || '제목 없는 날';
  $('day-note').textContent = day.note;
  $('empty').hidden = day.items.length > 0;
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

function renderMap(day, stops, next) {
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
  $('zoom-field').hidden = events || !usable;
  $('zoom').value = day.zoom;

  if (!usable || !events) $('map-pins').replaceChildren();
  if (!usable) {
    showBase('');
  } else if (events) {
    const { clientWidth: width, clientHeight: height } = $('map');
    const { center, zoom } = drawEvents($('map-pins'), located, { width, height, nextId: next?.id, onPick: showItem });
    showBase(mapBaseUrl(center, zoom), width);
  } else {
    showBase(mapEmbedUrl(route, day.zoom));
  }
}

function mapNote(stops, route, events) {
  if (!stops.length) return '일정에 지도 검색어를 넣으면 지도가 나타납니다.';
  if (!navigator.onLine) return '인터넷에 연결되면 지도가 나타납니다.';
  if (!events) return route.length > MAX_STOPS ? `장소가 많아 앞의 ${MAX_STOPS}곳만 표시합니다.` : '';
  const lost = stops.filter((s) => s.at === null).map((s) => `${s.n}번 ${s.item.title}`);
  if (lost.length) return `위치를 찾지 못한 일정: ${lost.join(', ')}. 지도 검색어를 바꾸거나 좌표를 적어 주세요.`;
  return '선은 방문 순서이고 실제 도로가 아닙니다. 지도를 움직이거나 확대하려면 자동차 경로를 누르세요.';
}

// 주소나 폭이 바뀔 때만 다시 불러온다. src를 바꾸면 뒤로 가기 기록이 쌓여서 iframe을 새로 넣는다.
function showBase(src, width = '') {
  const base = $('map-base');
  const key = src && `${src} ${width}`;
  if ((base.dataset.key ?? '') === key) return;
  base.dataset.key = key;
  base.replaceChildren(...(src ? [h('iframe', { src, title: `${selected + 1}일차 지도`, allowFullscreen: true })] : []));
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

function itemRow(item, isNext, number) {
  const links = [];
  if (item.place) {
    links.push(h('a', {
      href: placeUrl(item.place),
      target: '_blank',
      rel: 'noopener',
      'aria-label': `${item.title} 지도`,
    }, '지도'));
  }
  if (item.url) {
    links.push(h('a', {
      href: item.url, target: '_blank', rel: 'noopener', 'aria-label': `${item.title} 안내 페이지`,
    }, '안내 페이지'));
  }
  links.push(h('button', {
    type: 'button', key: `edit-${item.id}`, 'aria-label': `${item.title} 수정`, onclick: () => openItem(item),
  }, '수정'));

  const row = h('li', { className: `stop ${item.kind}` },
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
      h('h3', {}, item.title),
      item.note ? h('p', { className: 'note' }, item.note) : null,
      h('div', { className: 'links' }, ...links)));
  row.classList.toggle('done', item.done);
  return row;
}

const find = (t, id) => t.days.flatMap((d) => d.items).find((i) => i.id === id);

function renderTodos() {
  $('todo-list').replaceChildren(...trip.todos.map((todo) => h('li', {},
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

/* ---------- 대화상자 ---------- */

// 저장을 누르면 onSave(form 값), 삭제를 누르면 onDelete를 부른다.
function openDialog(id, values, { onSave, onDelete }) {
  const dialog = $(id);
  const form = dialog.querySelector('form');
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === 'boolean') form.elements[name].checked = value;
    else form.elements[name].value = value;
  }
  form.onclick = ({ target }) => {
    if (target.dataset.act) dialog.close(target.dataset.act);
  };
  dialog.returnValue = '';
  dialog.onclose = () => {
    if (dialog.returnValue === 'delete') onDelete();
    if (dialog.returnValue === 'save') onSave(Object.fromEntries(new FormData(form)));
  };
  dialog.showModal();
}

function openItem(item = null) {
  const from = selected;
  const form = $('item-dialog').querySelector('form');
  $('item-heading').textContent = item ? '일정 수정' : '일정 추가';
  form.querySelector('[data-act=delete]').hidden = !item;
  form.elements.day.replaceChildren(...trip.days.map((_, i) => new Option(`${i + 1}일차 ${short(dateOf(i))}`, i)));
  form.elements.kind.replaceChildren(...Object.entries(KINDS).map(([k, v]) => new Option(v, k)));
  const { time, title, kind, note, place, url, route } = item ?? {
    time: '', title: '', kind: 'see', note: '', place: '', url: '', route: true,
  };
  openDialog('item-dialog', { day: from, time, title, kind, note, place, url, route }, {
    onSave(values) {
      const to = Number(values.day);
      const edited = normalizeItem({ ...item, ...values, route: 'route' in values });
      change((t) => {
        const target = t.days[to];
        if (item && to === from) {
          target.items = target.items.map((i) => (i.id === item.id ? edited : i));
        } else {
          t.days[from].items = t.days[from].items.filter((i) => i.id !== item?.id);
          target.items.push(edited);
        }
        target.items = sortItems(target.items);
      }, { message: item ? '일정을 고쳤습니다.' : '일정을 추가했습니다.', day: to });
    },
    onDelete() {
      change((t) => { t.days[from].items = t.days[from].items.filter((i) => i.id !== item.id); },
        { message: '일정을 지웠습니다.', undo: true });
    },
  });
}

for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => { mapMode = button.dataset.mode; render(); };
}

$('zoom').replaceChildren(...Object.entries(ZOOMS).map(([k, v]) => new Option(v, k)));
$('zoom').onchange = ({ target }) => change((t) => { t.days[selected].zoom = Number(target.value); });

$('add-item').onclick = () => openItem();

$('edit-day').onclick = () => {
  const i = selected;
  $('day-heading').textContent = `${i + 1}일차 제목과 메모`;
  openDialog('day-dialog', { title: trip.days[i].title, note: trip.days[i].note }, {
    onSave: ({ title, note }) => change((t) => Object.assign(t.days[i], { title: title.trim(), note: note.trim() })),
  });
};

$('edit-trip').onclick = () => {
  openDialog('trip-dialog', { title: trip.title, start: trip.start, count: trip.days.length }, {
    onSave({ title, start, count }) {
      const days = resizeDays(trip.days, Number(count));
      const lost = trip.days.length - days.length;
      commit(normalizeTrip({ ...trip, title, start, days }), {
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

$('share').onclick = async () => {
  const base = location.origin + location.pathname;
  const url = sameTrip(trip, normalizeTrip(SEED)) ? base : `${base}#t=${await encodeTrip(trip)}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: trip.title, url });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('공유 링크를 복사했습니다.');
  } catch {
    toast('링크를 복사하지 못했습니다. 파일로 저장해서 보내 주세요.');
  }
};

$('export').onclick = () => {
  const href = URL.createObjectURL(new Blob([JSON.stringify(trip, null, 2)], { type: 'application/json' }));
  h('a', { href, download: `${trip.title}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
};

$('import').onclick = () => $('import-file').click();
$('import-file').onchange = async ({ target }) => {
  const [file] = target.files;
  if (!file) return;
  try {
    commit(normalizeTrip(JSON.parse(await file.text())), { message: '파일에서 일정을 불러왔습니다.', undo: true, day: 0 });
  } catch {
    toast('이 파일에서는 일정을 읽을 수 없습니다. 바로트립에서 저장한 JSON 파일인지 확인해 주세요.');
  }
  target.value = '';
};

$('reset').onclick = () => commit(null, { message: '처음 일정으로 되돌렸습니다.', undo: true });

async function receiveShared() {
  if (!location.hash.startsWith('#t=')) return;
  const code = location.hash.slice(3);
  history.replaceState(null, '', location.pathname);
  let incoming;
  try {
    incoming = await decodeTrip(code);
  } catch {
    toast('공유 링크가 깨져서 열 수 없습니다. 링크를 다시 받아 주세요.');
    return;
  }
  const accept = () => commit(incoming, { message: '공유받은 일정을 불러왔습니다.', undo: true, day: 0 });
  if (!saved || sameTrip(saved, incoming)) {
    accept();
    return;
  }
  $('incoming-text').textContent = `"${incoming.title}" 일정으로 바뀌고, 이 기기에서 고친 내용은 사라집니다.`;
  openDialog('incoming-dialog', {}, { onSave: accept });
}

/* ---------- 시작 ---------- */

async function refreshForecast() {
  forecast = trip.spot ? await loadForecast(trip.spot) : null;
  renderWeather();
}

render();
receiveShared();
refreshForecast();

addEventListener('hashchange', receiveShared);
// 다른 탭에서 고친 내용을 따라간다.
addEventListener('storage', ({ key }) => {
  if (key !== STORE && key !== null) return;
  saved = readSaved();
  trip = saved ?? normalizeTrip(SEED);
  render();
});
addEventListener('online', () => { retryFailed(); render(); });
addEventListener('offline', () => render());
// 화면 폭이 바뀌면 번호 핀 위치를 다시 계산한다.
let mapWidth = $('map').clientWidth;
new ResizeObserver(() => {
  const width = $('map').clientWidth;
  if (!width || width === mapWidth) return;
  mapWidth = width;
  render();
}).observe($('map'));
// 켜 둔 채로 시간이 지나면 '다음 일정'과 D-day를 갱신한다.
setInterval(() => { if (!document.hidden) render(); }, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  render();
  refreshForecast();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
