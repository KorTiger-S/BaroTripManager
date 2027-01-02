// 내 여행 화면의 목록: 여행 카드, 국내·해외 거르기, 정렬, 다가오는·지난 여행 묶음, 카드의 더보기 메뉴.
// 목록에 무엇이 있는지(공유 일정, 이 기기의 일정)와 열기·빼기·표지는 app.js가 정해 넘긴다.
import { face, h } from './dom.js';
import { countryOf, coverOf, flagOf } from './country.js';
import { arrange, countdown } from './library.js';
import { cardFaces, coverPhoto } from './covers.js';
import { photoFor } from './photos.js';
import { addDays, weekday } from './trip.js';

const $ = (id) => document.getElementById(id);
const listView = { filter: 'all', sort: 'date', allPast: false };

// 2026.12.26 (토) ~ 12.29 (화)
const dotDate = (d) => `${d.slice(5, 7)}.${d.slice(8, 10)} (${weekday(d)})`;
const nights = (days) => (days > 1 ? `${days - 1}박 ${days}일` : '당일치기');

// 여행 한 줄: 작은 표지 사진, 이름과 깃발, 날짜, D-day·할 일·공유 상태, 더보기 메뉴.
// 카드 아무 데나 누르면 열린다(.open 단추가 카드 전체를 덮는다).
// 올해 여행은 연도를 빼고 보인다: 01.20 (수) ~ 01.23 (토)
const shortDates = (start, days, year) => {
  const end = addDays(start, days - 1);
  const head = start.slice(0, 4) === year ? dotDate(start) : `${start.slice(0, 4)}.${dotDate(start)}`;
  return days > 1 ? `${head} ~ ${dotDate(end)}` : head; // 해를 넘겨도 끝 날짜는 연도 없이(이어지는 날이라 헷갈리지 않는다)
};
function tripCard(t, today, { onCover, onClearCover }) {
  const country = countryOf(t);
  const photo = coverPhoto(t.id);
  const kind = t.example ? '예시' : '이 기기에만';
  const more = h('details', { className: 'more' },
    h('summary', { className: 'ico-more', 'aria-label': `${t.title} 메뉴` }),
    h('div', { className: 'more-menu' },
      h('button', { type: 'button', onclick: t.onOpen }, '열기'),
      h('button', { type: 'button', onclick: () => onCover(t) }, photo ? '표지 사진 바꾸기' : '표지 사진 넣기'),
      photo ? h('button', { type: 'button', onclick: () => onClearCover(t, photo) }, '기본 그림으로') : null,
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

// entries: 목록에 보일 여행(onOpen, onDrop, current, local, example, past를 붙여서). today: 'YYYY-MM-DD'
export function drawList(entries, today, { onCover, onClearCover }) {
  const card = (t) => tripCard(t, today, { onCover, onClearCover });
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
  $('trip-cards').replaceChildren(...first.map(card));
  $('past-cards').replaceChildren(...(listView.allPast ? later : later.slice(0, 3)).map(card));
  $('coming-title').hidden = !grouped || !first.length || !later.length;
  $('past-title').hidden = !later.length;
  $('past-title').textContent = `지난 여행 ${later.length}`;
  $('past-more').hidden = listView.allPast || later.length <= 3;
  $('past-more').textContent = `지난 여행 ${later.length}개 모두 보기`;
  $('list-none').hidden = shown.length > 0;
}

// redraw: 거르기·정렬이 바뀌면 목록을 다시 그리는 함수(app.js의 renderList). 단추와 메뉴 닫기를 한 번만 연결한다.
export function initTripList(redraw) {
  for (const b of $('list-filters').children) {
    b.onclick = () => { listView.filter = b.dataset.filter; listView.allPast = false; redraw(); };
  }
  // 정렬은 단추 하나로 번갈아 바꾼다(휴대폰에서 거르기 단추와 한 줄에 들어가게).
  $('list-sort').onclick = () => { listView.sort = listView.sort === 'recent' ? 'date' : 'recent'; redraw(); };
  $('past-more').onclick = () => { listView.allPast = true; redraw(); };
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
}
