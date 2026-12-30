// 일정 창의 장소 칸. 검색 결과에서 고르거나, 구글 지도 주소를 붙여 넣거나, 지도를 끌어 위치를 정한다.
// 핀은 늘 지도 가운데에 있고, 보이는 핀의 위치가 저장된다.
import { h } from './dom.js';
import { coordsText, parseCoords, parseMapLink, parsePlusCode, project, unproject } from './geo.js';
import { searchPlaces } from './places.js';
import { mapBaseUrl, placeUrl } from './trip.js';

const $ = (id) => document.getElementById(id);
const [input, coords, note, results, map, base, pan, web] = [
  'place', 'place-coords', 'place-note', 'place-results', 'place-map', 'place-base', 'place-pan', 'place-web',
].map($);
const ZOOM = { min: 6, start: 16, max: 19 };
const TAP_PX = 6;

let center = null;
let zoom = ZOOM.start;
let context = { near: null, start: null, known: [] };
let search = 0; // 늦게 온 검색 결과를 버리기 위한 번호
let loadTimer;

const say = (message) => { note.textContent = message; };
const squash = (s) => s.toLowerCase().replace(/\s/g, '');

function hideMap() {
  clearTimeout(loadTimer);
  center = null;
  map.hidden = true;
  $('place-manual').hidden = false;
  base.replaceChildren();
}

// 새 지도가 다 뜰 때까지 이전 지도를 깔아 둔다.
function loadMap(delay = 0) {
  clearTimeout(loadTimer);
  loadTimer = setTimeout(() => {
    const frame = h('iframe', { src: mapBaseUrl(center, zoom), title: '고른 위치', tabIndex: -1 });
    frame.className = 'loading';
    frame.onload = () => setTimeout(() => {
      while (frame.previousSibling) frame.previousSibling.remove();
      frame.className = '';
    }, 300);
    base.append(frame);
  }, delay);
}

function showMap(at) {
  results.replaceChildren();
  center = at;
  zoom = ZOOM.start;
  map.hidden = false;
  $('place-manual').hidden = true;
  base.replaceChildren();
  loadMap();
}

// 위치를 정한다. 이름이 비어 있으면 좌표가 이름 노릇을 한다.
function choose(at, name = input.value) {
  input.value = name;
  coords.value = coordsText(at);
  showMap(at);
  say('핀이 다르면 지도를 끌어서 맞추세요.');
  linkWeb();
}

function slide(frame, dx, dy) {
  const [x, y] = [Number(frame.dataset.x ?? 0) + dx, Number(frame.dataset.y ?? 0) + dy];
  frame.style.transform = `translate(${x}px, ${y}px)`;
  return { x, y };
}

function moveBy(dx, dy) {
  for (const frame of base.children) Object.assign(frame.dataset, slide(frame, dx, dy));
  const p = project(center, zoom);
  center = unproject({ x: p.x - dx, y: p.y - dy }, zoom);
  coords.value = coordsText(center);
  linkWeb();
  loadMap(350);
}

function zoomBy(step) {
  const next = Math.min(ZOOM.max, Math.max(ZOOM.min, zoom + step));
  if (next === zoom) return;
  zoom = next;
  loadMap(150);
}

function linkWeb() {
  const place = input.value.trim();
  web.hidden = !place && !coords.value;
  if (!web.hidden) web.href = placeUrl({ place: place || coords.value, coords: coords.value });
  $('place-open').href = web.href;
}

// 구글 지도 주소를 붙여 넣었으면 바로 쓴다.
function readLink(text) {
  const link = parseMapLink(text);
  if (!link) return false;
  if (link.at) {
    choose(link.at, link.name);
    return true;
  }
  // 휴대폰 공유 주소에는 위치가 없어서 이름(없으면 주소)으로 바로 찾아 본다.
  input.value = link.name || link.address || '';
  typed();
  if (input.value) find({ also: link.name && link.address, short: true });
  else say('휴대폰 공유 주소에는 위치가 들어 있지 않습니다. 장소 옆 ?를 눌러 좌표 붙여 넣는 법을 확인해 주세요.');
  return true;
}

function typed() {
  search += 1;
  coords.value = '';
  hideMap();
  results.replaceChildren();
  linkWeb();
  say(input.value.trim() ? '찾기를 눌러 위치를 골라 주세요.' : '');
}

function showResults(found) {
  results.replaceChildren(...found.map(({ name, detail, at }) => h('li', {},
    h('button', { type: 'button', onclick: () => { choose(at, name); pan.focus({ preventScroll: true }); } },
      h('b', {}, name), detail ? h('span', {}, detail) : null))));
}

async function find({ also = '', short = false } = {}) {
  const text = input.value.trim();
  if (!text) {
    say('장소 이름을 적어 주세요.');
    input.focus();
    return;
  }
  if (readLink(text)) return;
  const at = parseCoords(text) ?? parsePlusCode(text, context.near);
  if (at) {
    choose(at);
    return;
  }
  const id = ++search;
  const words = text.split(/\s+/).map(squash);
  const mine = context.known
    .filter((k) => words.every((w) => squash(`${k.name} ${k.detail}`).includes(w)))
    .filter((k, i, all) => all.findIndex((o) => o.name === k.name) === i)
    .slice(0, 3);
  showResults(mine);
  say('찾는 중입니다.');
  let found = null;
  try { found = await searchPlaces(text, context.near); } catch { /* 아래에서 알린다 */ }
  if (also && found && !found.length) {
    try { found = await searchPlaces(also, context.near); } catch { /* 이름으로 찾은 결과를 쓴다 */ }
  }
  if (id !== search) return;
  const all = [...mine, ...(found ?? [])];
  showResults(all);
  if (all.length) say(short
    ? '공유 주소에는 위치가 없어 이름으로 찾았습니다. 맞는 곳을 골라 주세요.'
    : '맞는 곳을 골라 주세요. 없으면 지도에서 직접 고를 수 있습니다.');
  else if (short) say('휴대폰 공유 주소에는 위치가 들어 있지 않아 이름으로 찾았지만 찾지 못했습니다. 장소 옆 ?를 눌러 좌표 붙여 넣는 법을 확인해 주세요.');
  else if (found) say('찾지 못했습니다. 일본어나 영어 이름으로 다시 찾거나, 장소 옆 ?를 눌러 좌표 붙여 넣는 법을 확인하거나, 지도에서 직접 골라 주세요.');
  else say('지금은 검색할 수 없습니다. 지도에서 직접 골라 주세요.');
}

// at: 지금 일정의 위치, near: 여행지, start: 직접 고를 때 처음 보여 줄 곳, known: 이 여행에 이미 쓴 장소
export function openPicker({ at, near, start, known }) {
  context = { near, start, known };
  search += 1;
  hideMap();
  results.replaceChildren();
  say('');
  linkWeb();
  if (at) {
    showMap(at);
    say('핀이 다르면 지도를 끌어서 맞추세요.');
  } else if (input.value) say('지도에 표시할 위치가 아직 없습니다. 찾기를 눌러 골라 주세요.');
}

export function closePicker() {
  search += 1;
  hideMap();
}

$('place-find').onclick = () => find();
// 좌표나 구글 지도 주소를 붙여 넣으면 찾기를 누르지 않아도 바로 쓴다.
input.oninput = () => {
  if (readLink(input.value)) return;
  const at = parseCoords(input.value) ?? parsePlusCode(input.value, context.near);
  if (at) choose(at);
  else typed();
};
input.onkeydown = (event) => {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  find();
};
$('place-manual').onclick = () => {
  search += 1;
  choose(context.start ?? [context.near?.lat ?? 35.68, context.near?.lon ?? 139.77]);
  say('지도를 끌어서 핀을 맞추세요.');
  map.scrollIntoView({ block: 'nearest' });
};
$('place-in').onclick = () => zoomBy(1);
$('place-out').onclick = () => zoomBy(-1);

let drag = null;
pan.onpointerdown = (event) => {
  drag = { x: event.clientX, y: event.clientY };
  pan.setPointerCapture(event.pointerId);
};
pan.onpointermove = (event) => {
  if (drag) for (const frame of base.children) slide(frame, event.clientX - drag.x, event.clientY - drag.y);
};
pan.onpointerup = (event) => {
  if (!drag) return;
  const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
  drag = null;
  if (Math.hypot(dx, dy) > TAP_PX) moveBy(dx, dy);
  else { // 누르기만 했으면 그곳을 가운데로
    const box = pan.getBoundingClientRect();
    moveBy(box.left + box.width / 2 - event.clientX, box.top + box.height / 2 - event.clientY);
  }
};
pan.onpointercancel = () => {
  drag = null;
  for (const frame of base.children) slide(frame, 0, 0);
};
const ARROWS = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
pan.onkeydown = (event) => {
  if (event.key in ARROWS) moveBy(...ARROWS[event.key]);
  else if (event.key === '+' || event.key === '=') zoomBy(1);
  else if (event.key === '-') zoomBy(-1);
  else return;
  event.preventDefault();
};
