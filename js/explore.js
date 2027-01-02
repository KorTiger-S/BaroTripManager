// 여행 홈(#home)과 공개 일정 자세히 보기(#p=번호), 여행자 페이지(#u=uid), 일정 공개하기 창.
// 앱의 다른 부분(알림, 대화상자, 로그인 창, 새 여행 만들기)은 initExplore로 받아 쓴다.
import { account } from './account.js';
import { loadBoard, loadCover, loadEntry, loadMarks, loadPickCounts, publish, report, setMark, unpublish } from './community.js';
import { countryOf, coverOf, flagOf } from './country.js';
import { destOf, destsOf, forMe, hasProfile, profileOf, rankDests, similarTo } from './discover.js';
import { h, scroller } from './dom.js';
import { CATS } from './expenses.js';
import { readList } from './library.js';
import { SPOTS } from './spots.js';
import { photoFor, photoOf } from './photos.js';
import { formatNumber } from './money.js';
import { pickOf, PICKS } from './picks.js';
import { authorName, feedOf, LINKS, rankCreators, statsOf } from './creators.js';
import { avatar, creatorOf, creatorsNow, following, myProfile, openProfile, refreshCreators, toggleFollow } from './profile.js';
import {
  costOf, filterBoard, fromPublic, isPid, MAX_NICK, newPid, nightsText, SORTS, THEMES, toPublic,
} from './publish.js';
import { KINDS, addDays, directionsUrl, placeUrl, routeStops } from './trip.js';

const $ = (id) => document.getElementById(id);
const PUBLISHED = 'baro-trip:published'; // 이 기기의 여행 → 공개 번호(초대 링크 번호는 이 기기에만 둔다)
const PAGE = 8;
const FRESH_MS = 60000;

let app = null;
const view = { where: 'all', theme: '', dest: '', dmode: 'hot', dall: false, themesOpen: false, tab: '', query: '', shown: PAGE, rank: 'recent' };
let board = null; // { list, offline, at }
let marks = null; // { liked: Set, saved: Set, uid }
const covers = new Map(); // 공개 번호 → 표지 사진(data URL) 또는 null

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 이 기기에 남지 않을 뿐 */ } };
export const publishedPid = (key) => read(PUBLISHED, {})[key] ?? null;
const setPublished = (key, pid) => {
  const all = read(PUBLISHED, {});
  if (pid) all[key] = pid;
  else delete all[key];
  write(PUBLISHED, all);
};

const symbolOf = (currency) => {
  const c = [...new Set(['JP', 'VN', 'TH', 'TW', 'KR', 'US', 'FR', 'GB', 'CN', 'HK', 'PH', 'SG', 'MY', 'ID', 'AU', 'CA', 'CH', 'MO'])]
    .map((code) => countryOf({ country: code })).find((x) => x.currency === currency);
  return c?.symbol ?? `${currency} `;
};
const costText = (cost) => {
  if (!cost) return '';
  const sym = symbolOf(cost.currency);
  const each = cost.heads > 1 ? ` · 1인 ${sym}${formatNumber(Math.round(cost.total / cost.heads))}` : '';
  return `예상 경비 ${sym}${formatNumber(cost.total, Number.isInteger(cost.total) ? 0 : 2)}${each}`;
};
const ago = (at) => {
  const d = Math.floor((Date.now() - at) / 86400000);
  if (d < 1) return '오늘 공개';
  if (d < 7) return `${d}일 전 공개`;
  if (d < 31) return `${Math.floor(d / 7)}주 전 공개`;
  return `${new Date(at).getFullYear()}.${new Date(at).getMonth() + 1} 공개`;
};
const placeName = (e) => e.city || countryOf(e).name.replace(/\(.*\)/, '');
// 표지: 작성자가 올린 사진이 없으면 다녀온 여행지의 사진, 그것도 없으면 그림
const svgCover = (e) => photoFor(e) ?? `icons/covers/${coverOf(e.country, `${e.title} ${e.city}`)}.svg`;

export function initExplore(deps) {
  app = deps;
  $('home-search').onsubmit = (event) => { event.preventDefault(); $('home-query').blur(); };
  $('home-query').oninput = () => { view.query = $('home-query').value.trim(); view.shown = PAGE; drawHome(); };
  $('pub-more').onclick = () => { view.shown += PAGE; drawHome(); };
  $('home-new').onclick = () => $('new-trip').click();
  for (const el of document.querySelectorAll('#home .scroll-x')) scroller(el);
  $('themes-toggle').onclick = () => { view.themesOpen = !view.themesOpen; drawFilters(); };
  $('dest-all').onclick = () => { view.dall = !view.dall; drawDests(); };
  // 창 너비가 바뀌면 첫 줄에 들어가는 테마 수가 달라진다.
  new ResizeObserver(() => fitThemes()).observe($('home-themes'));
  new ResizeObserver(() => fitDests()).observe($('dest-row'));
  $('publish-themes').replaceChildren(...Object.entries(THEMES).map(([k, name]) => h('label', {},
    h('input', { type: 'checkbox', name: 'themes', value: k }), name)));
}

/* ---------- 여행 홈 ---------- */

// 바로트립 추천 일정의 좋아요·저장 수를 받아 PICKS에 넣는다.
let picksAt = 0;
function loadPicks() {
  return loadPickCounts().then((counts) => {
    for (const p of PICKS) Object.assign(p, counts[p.pid] ?? { likes: 0, saves: 0 });
    picksAt = Date.now();
  }).catch(() => {});
}

async function refresh(force = false) {
  const people = refreshCreators(force);
  if (force || !board || Date.now() - board.at >= FRESH_MS) {
    const picks = loadPicks();
    try {
      board = { ...(await loadBoard()), at: Date.now() };
    } catch {
      board = board ?? { list: [], offline: true, failed: true, at: 0 };
    }
    await picks;
  }
  await people;
  const me = account();
  if (me && marks?.uid !== me.uid) {
    try { marks = { ...(await loadMarks()), uid: me.uid }; } catch { marks = null; }
  }
  if (!me) marks = null;
}

// 여행지는 주소(#d=키)로 고른다. 뒤로 가기로 전체 보기로 돌아온다.
const destFromHash = () => (location.hash.startsWith('#d=') && destOf(decodeURIComponent(location.hash.slice(3))) ? decodeURIComponent(location.hash.slice(3)) : '');
const month = () => new Date().getMonth() + 1;

export async function renderHome() {
  const dest = destFromHash();
  if (dest !== view.dest) { view.dest = dest; view.shown = PAGE; }
  drawHome();
  await refresh();
  drawHome();
}

// 국내·해외는 작은 세 칸, 테마는 한 줄만 보이다가 '테마 더보기'로 아래로 펼친다.
function drawFilters() {
  segButtons($('home-where'), [['all', '전체'], ['home', '국내'], ['abroad', '해외']], view.where, (k) => { view.where = k; view.shown = PAGE; drawHome(); });
  const box = $('home-themes');
  // 맨 앞의 '모든 테마'는 테마를 고르지 않은 상태(국내·해외의 '전체'와 짝). 고른 테마를 다시 눌러도 풀린다.
  const chip = ([k, name]) => h('button', {
    type: 'button', className: `theme-chip${k ? '' : ' all-themes'}`, 'aria-pressed': String(view.theme === k),
    onclick: () => { view.theme = view.theme === k ? '' : k; view.shown = PAGE; drawHome(); },
  }, name);
  const all = [['', '모든 테마'], ...Object.entries(THEMES)];
  box.classList.toggle('open', view.themesOpen);
  box.replaceChildren(...all.map(chip));
  fitThemes();
}

// 접혀 있을 때: 첫 줄에 들어가지 않는 테마는 가리고(누를 수 없게) '테마 더보기'를 보인다.
// 고른 테마가 가려지면 '모든 테마' 바로 뒤로 옮겨 늘 보이게 한다.
function fitThemes() {
  const box = $('home-themes');
  const toggle = $('themes-toggle');
  for (const b of box.children) b.inert = false;
  if (!box.offsetParent) return; // 홈이 숨어 있으면 잴 수 없다(다시 그릴 때 맞춘다)
  const top = box.firstElementChild?.offsetTop ?? 0;
  const over = () => [...box.children].filter((b) => b.offsetTop > top + 4);
  if (!view.themesOpen) {
    const picked = [...box.children].find((b) => b.getAttribute('aria-pressed') === 'true');
    if (picked && over().includes(picked)) box.firstElementChild.after(picked); // '모든 테마' 바로 뒤
  }
  const hidden = over();
  toggle.hidden = !hidden.length && !view.themesOpen;
  if (!view.themesOpen) for (const b of hidden) b.inert = true;
  toggle.setAttribute('aria-expanded', String(view.themesOpen));
  toggle.textContent = view.themesOpen ? '접기' : `더보기 ${hidden.length}`;
  toggle.setAttribute('aria-label', view.themesOpen ? '테마 접기' : `테마 ${hidden.length}개 더보기`);
}

// 고른 여행지의 일정 보관소(바로트립이 고른 가 볼 곳). 이 장소들을 보관소에 넣어 새 여행을 만들 수 있다.
function drawSpotBox(dest) {
  $('spots-box').hidden = !dest;
  if (!dest) return;
  const spots = SPOTS[dest.key];
  $('spots-title').textContent = `${dest.name} 일정 보관소`;
  $('spots-note').textContent = `바로트립이 고른 가 볼 곳 ${spots.length}곳. 내 여행의 일정 보관소에서 '추천 관광지 불러오기'로 골라 담을 수 있어요.`;
  $('spots-cards').replaceChildren(...spots.map((s) => h('li', {},
    h('b', {}, s.title),
    h('span', { className: `kind kind-${s.kind}` }, KINDS[s.kind]),
    h('small', {}, s.note),
    h('a', { href: placeUrl({ place: s.place, coords: '' }), target: '_blank', rel: 'noopener' }, '지도에서 보기'))));
  // 휴대폰에서 아래 공개 일정이 너무 밀리지 않게 처음에는 넷만 보인다.
  $('spots-cards').classList.toggle('short', !view.sall);
  $('spots-all').hidden = view.sall || spots.length <= 4;
  $('spots-all').textContent = `${spots.length}곳 모두 보기`;
  $('spots-all').onclick = () => { view.sall = true; drawSpotBox(dest); };
  $('spots-new').onclick = () => app.openNewTrip({ title: `${dest.name} 여행`, country: dest.country, dest: dest.key });
}

// 내 관심: 이 기기의 여행 목록과 좋아요·저장한 일정
function profile() {
  const all = board?.list ?? [];
  const marked = marks ? all.filter((e) => marks.liked.has(e.pid) || marks.saved.has(e.pid)) : [];
  return profileOf({ trips: readList(), marked });
}

// 작은 두세 칸짜리 고르기(여행지 기준, 순위 기간)
function segButtons(box, items, current, pick) {
  box.replaceChildren(...items.map(([k, name]) => h('button', {
    type: 'button', 'aria-pressed': String(current === k), onclick: () => pick(k),
  }, name)));
}

// 여행지: 작은 동그라미 사진과 이름만 한 줄로. 누르면 그 여행지의 보관소와 일정만 보인다.
function drawDests() {
  const now = month();
  segButtons($('dest-modes'), [['hot', '인기'], ['month', `${now}월 추천`]], view.dmode, (k) => { view.dmode = k; drawDests(); $('dest-row').scrollLeft = 0; });
  const list = [...(board?.list ?? []), ...PICKS];
  const ranked = rankDests(list, { mode: view.dmode, where: view.where, month: now });
  // 검색어가 여행지·나라 이름에 맞으면 그 여행지만(예: '일본'이면 일본 여행지). 맞는 곳이 없으면 모두.
  const words = view.query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? ranked.filter((d) => {
    const hay = [d.name, countryOf(d).name, d.note, ...d.also].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  }) : [];
  const dests = found.length ? found : ranked;
  $('dest-row').classList.toggle('all', view.dall);
  $('dest-all').setAttribute('aria-expanded', String(view.dall));
  $('dest-all').textContent = view.dall ? '접기' : `여행지 ${dests.length}곳 모두 보기`;
  $('dest-row').replaceChildren(...dests.map((d) => h('li', {},
    h('a', {
      href: view.dest === d.key ? '#home' : `#d=${d.key}`, className: 'dest-tile',
      'aria-current': view.dest === d.key ? 'true' : 'false', title: d.note,
      onclick: () => { view.sall = false; if (view.dest !== d.key) requestAnimationFrame(() => $('pub-title').scrollIntoView({ behavior: 'smooth', block: 'start' })); },
    },
    h('img', { src: photoOf(d.key) ?? `icons/covers/${coverOf(d.country, d.name)}.svg`, alt: '', loading: 'lazy', width: 72, height: 72 }),
    h('span', { className: 'dest-name' }, d.name)))));
  fitDests();
}

// '여행지 모두 보기'는 한 줄에 다 들어가지 않을 때만(펼친 뒤에는 '접기'로 늘 보인다)
function fitDests() {
  const row = $('dest-row');
  if (!row.offsetParent) return;
  $('dest-all').hidden = !view.dall && row.scrollWidth <= row.clientWidth + 2;
}

// 일정 탭: 내용이 있는 것만 보인다. 공개 일정이 하나도 없으면 바로트립 추천이 먼저.
function tripTabs(all, p) {
  const me = account();
  const skip = new Set([...all.filter((e) => e.uid === me?.uid).map((e) => e.pid), ...(marks?.saved ?? [])]);
  const tabs = [];
  if (all.length) {
    tabs.push(['hot', '인기', (list) => list.sort((a, b) => SORTS.hot.by(a, b, Date.now()))]);
    tabs.push(['recent', '최신', (list) => list.sort(SORTS.recent.by)]);
  }
  if (hasProfile(p)) tabs.push(['match', '나와 비슷한', (list) => forMe([...list, ...filterBoard(PICKS, view)], p, { skip, limit: 50 })]);
  if (me && feedOf(all, following()).length) tabs.push(['feed', '팔로우 소식', (list) => feedOf(list, following())]);
  // 저장한 일정에는 저장한 바로트립 추천 일정도 함께 보인다.
  const savedOf = (list) => [...list, ...filterBoard(PICKS, view)].filter((e) => marks.saved.has(e.pid));
  if (marks?.saved.size && [...all, ...PICKS].some((e) => marks.saved.has(e.pid))) tabs.push(['saved', '저장한 일정', savedOf]);
  tabs.push(['picks', '바로트립 추천', null]);
  return tabs;
}

function drawHome() {
  drawFilters();
  drawDests();
  const all = board?.list ?? [];
  const p = profile();
  const dest = destOf(view.dest);
  drawSpotBox(dest);
  const tabs = tripTabs(all, p);
  // 직접 고르기 전에는 목록을 받은 뒤 맨 앞 탭(인기, 공개 일정이 없으면 바로트립 추천)으로 맞춘다.
  if (!view.tabPicked || !tabs.some(([k]) => k === view.tab)) view.tab = tabs[0][0];
  // 탭이 하나뿐이면(공개 일정이 아직 없을 때) 탭 줄 없이 제목만
  $('trip-tabs').hidden = tabs.length < 2;
  $('trip-tabs').replaceChildren(...tabs.map(([k, name]) => h('button', {
    type: 'button', 'aria-pressed': String(view.tab === k),
    onclick: () => { view.tab = k; view.tabPicked = true; view.shown = PAGE; drawHome(); },
  }, name)));
  const [, , order] = tabs.find(([k]) => k === view.tab);
  const shown = order ? order(filterBoard(all, view)) : filterBoard(PICKS, view);
  $('pub-title').textContent = `${dest ? `${dest.name} ` : ''}${tabs.length < 2 ? '바로트립 추천 일정' : '여행 일정'}`;
  $('dest-clear').hidden = !dest;
  $('pub-cards').replaceChildren(...shown.slice(0, view.shown).map((e) => rowCard(e)));
  $('pub-more').hidden = shown.length <= view.shown;
  const filtered = view.where !== 'all' || view.theme || view.query || dest;
  $('home-status').textContent = !board ? '공개 일정을 불러오는 중입니다.'
    : board.failed ? '공개 일정을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'
      : board.offline ? '인터넷이 연결되지 않아 마지막으로 받은 목록을 보여 줍니다.'
        : shown.length ? ''
          : dest ? `아직 ${dest.name} 일정이 없어요. 다른 탭을 보거나, 다녀왔다면 내 일정을 공개해 주세요.`
            : filtered ? '이 조건에 맞는 일정이 없어요. 다른 테마나 검색어로 찾아보세요.' : '';
  drawPeople(all, dest);
}

// 인기 여행자. 여행지를 고른 동안에는 숨긴다.
function drawPeople(all, dest) {
  const creators = creatorsNow();
  let ranked = rankCreators(all, creators, { recent: view.rank === 'recent' });
  // 이번 달에 공개한 사람이 없으면 전체로 보인다.
  const fallback = view.rank === 'recent' && !ranked.length;
  if (fallback) ranked = rankCreators(all, creators);
  $('creators-box').hidden = Boolean(dest) || !ranked.length;
  segButtons($('rank-modes'), [['recent', '이번 달'], ['all', '전체']], view.rank, (k) => { view.rank = k; drawHome(); });
  $('rank-note').textContent = fallback ? '이번 달에 공개된 일정이 없어 전체 순위를 보여 줘요.' : '';
  $('rank-row').replaceChildren(...ranked.map((c, i) => h('li', {},
    h('a', { href: `#u=${c.uid}`, className: 'creator-tile', title: `좋아요 ${c.likes} · 팔로워 ${c.followers} · 공개 일정 ${c.trips}개` },
      h('span', { className: `rank-no${i < 3 ? ' top' : ''}` }, String(i + 1)),
      avatar(c.uid, { size: 56 }),
      h('b', {}, c.nick),
      h('span', { className: 'creator-meta' }, `좋아요 ${c.likes}`)))));
}

// 여행 홈의 일정 한 줄: 작은 사진, 제목, 여행지·기간, 작성자와 좋아요. 자세한 일정은 눌러서 본다.
function rowCard(e) {
  return h('li', { className: `trip-row${e.curated ? ' curated' : ''}` },
    coverImg(e),
    h('div', { className: 'trip-row-body' },
      h('h3', {}, h('button', { type: 'button', className: 'open', onclick: () => { location.hash = `#p=${e.pid}`; } }, e.title)),
      h('p', { className: 'trip-row-meta' },
        h('span', { className: 'flag', 'aria-hidden': 'true' }, flagOf(e.country)), ` ${placeName(e)} · ${nightsText(e.days)}`),
      h('div', { className: 'trip-row-foot' },
        e.curated ? h('span', { className: 'pub-author' }, h('img', { src: 'icons/bear.png', alt: '', width: 20, height: 21 }), h('span', {}, e.nick))
          : h('a', { href: `#u=${e.uid}`, className: 'pub-author' }, avatar(e.uid, { size: 22 }), h('span', {}, authorName(e, creatorsNow()))),
        markButtons(e))));
}

function coverImg(e) {
  const img = h('img', { src: covers.get(e.pid) ?? svgCover(e), alt: '', loading: 'lazy' });
  if (e.cover && !covers.has(e.pid)) {
    covers.set(e.pid, null);
    loadCover(e.pid).then((url) => {
      covers.set(e.pid, url);
      if (url) for (const el of document.querySelectorAll(`img[data-pid="${e.pid}"]`)) el.src = url;
    }, () => covers.delete(e.pid));
  }
  img.dataset.pid = e.pid;
  return img;
}

// hero: 자세히 보기 사진 오른쪽 위에 얹는 아이콘 단추(숫자만 곁들임)
function markButtons(e, hero = false) {
  const liked = marks?.liked.has(e.pid);
  const saved = marks?.saved.has(e.pid);
  return h('div', { className: `marks${hero ? ' hero' : ''}` },
    h('button', {
      type: 'button', className: `mark like${liked ? ' on' : ''}`, 'aria-pressed': String(Boolean(liked)),
      'aria-label': `좋아요 ${e.likes}`, title: liked ? '좋아요 취소' : '좋아요', onclick: (event) => { event.stopPropagation(); toggle('liked', e); },
    }, String(e.likes)),
    h('button', {
      type: 'button', className: `mark save${saved ? ' on' : ''}`, 'aria-pressed': String(Boolean(saved)),
      'aria-label': `저장 ${e.saves}`, title: saved ? '저장 취소' : '저장', onclick: (event) => { event.stopPropagation(); toggle('saved', e); },
    }, String(e.saves)));
}

function pubCard(e) {
  const days = e.summary.slice(0, 3);
  const open = () => { location.hash = `#p=${e.pid}`; };
  return h('li', { className: `pub-card${e.curated ? ' curated' : ''}` },
    h('div', { className: 'pub-cover' },
      coverImg(e),
      h('span', { className: 'cover-badge ico-pin' }, placeName(e)),
      h('span', { className: 'pub-nights' }, nightsText(e.days))),
    h('div', { className: 'pub-body' },
      h('h3', {},
        h('button', { type: 'button', className: 'open', onclick: open }, e.title),
        h('span', { className: 'flag', title: countryOf(e).name, 'aria-hidden': 'true' }, flagOf(e.country))),
      e.themes.length ? h('p', { className: 'pub-themes' }, e.themes.slice(0, 3).map((t) => `#${THEMES[t].replace(/ /g, '')}`).join(' ')) : null,
      h('ol', { className: 'pub-days' },
        ...days.map((s, i) => h('li', {}, h('b', {}, `${i + 1}일차`), ` ${s}`)),
        e.summary.length > 3 ? h('li', { className: 'more-days' }, `외 ${e.summary.length - 3}일`) : null),
      e.cost ? h('p', { className: 'pub-cost ico-wallet' }, costText(e.cost)) : null,
      h('div', { className: 'pub-foot' },
        e.curated ? h('span', { className: 'pub-author' },
          h('img', { src: 'icons/bear.png', alt: '', width: 68, height: 70 }),
          h('span', {}, e.nick))
          : h('a', { href: `#u=${e.uid}`, className: 'pub-author', title: `${authorName(e, creatorsNow())}님의 여행자 페이지` },
            avatar(e.uid, { size: 28 }),
            h('span', {}, authorName(e, creatorsNow()))),
        markButtons(e))));
}

async function toggle(kind, e) {
  if (!account()) {
    app.toast(kind === 'liked' ? '로그인하면 좋아요를 누를 수 있어요.' : '로그인하면 마음에 드는 일정을 저장해 둘 수 있어요.');
    app.openAccount();
    return;
  }
  if (!marks) {
    try { marks = { ...(await loadMarks()), uid: account().uid }; } catch { app.toast('인터넷 연결을 확인해 주세요.'); return; }
  }
  const set = marks[kind];
  const on = !set.has(e.pid);
  try {
    const count = await setMark(kind, e.pid, on);
    if (on) set.add(e.pid);
    else set.delete(e.pid);
    for (const x of [e, ...(board?.list ?? []), ...PICKS].filter((b) => b === e || b.pid === e.pid)) x[kind === 'liked' ? 'likes' : 'saves'] = count;
    if (kind === 'saved') app.toast(on ? '저장했습니다. 여행 홈의 ‘저장한 일정’ 탭에서 다시 볼 수 있어요.' : '저장을 취소했습니다.');
  } catch (error) {
    app.toast(error.message || '잠시 뒤 다시 눌러 주세요.');
  }
  if (location.hash.startsWith('#p=')) renderPub(e.pid, e);
  else if (location.hash.startsWith('#u=')) drawUser(shownUid);
  else drawHome();
}

/* ---------- 자세히 보기 ---------- */

let shownPid = null;
export async function renderPub(pid, known = null) {
  shownPid = pid;
  const body = $('pub-body');
  const pick = pickOf(pid);
  let entry = known ?? pick ?? board?.list.find((e) => e.pid === pid) ?? null;
  let plan = pick?.plan ?? entry?.plan ?? null;
  if (!plan) {
    if (!entry) body.replaceChildren(h('p', { className: 'hint pub-loading' }, '불러오는 중입니다.'));
    if (!isPid(pid)) return drawMissing();
    try {
      const got = await loadEntry(pid);
      if (shownPid !== pid) return;
      if (!got) return drawMissing();
      entry = { ...got.entry, likes: entry?.likes ?? got.entry.likes, saves: entry?.saves ?? got.entry.saves };
      plan = got.plan;
      entry.plan = plan;
    } catch {
      body.replaceChildren(h('div', { className: 'empty panel' },
        h('h3', {}, '일정을 불러오지 못했습니다'),
        h('p', {}, '인터넷 연결을 확인한 뒤 다시 열어 주세요.'),
        h('div', { className: 'empty-actions' }, h('a', { href: '#home', className: 'quiet' }, '여행 홈으로'))));
      return;
    }
  }
  if (account() && !marks) refresh().then(() => { if (shownPid === pid && marks) drawPub(entry, plan); });
  // 주소로 바로 연 바로트립 추천 일정은 좋아요·저장 수를 받아 다시 그린다.
  if (pick && !picksAt) loadPicks().then(() => { if (shownPid === pid && picksAt) drawPub(entry, plan); });
  drawPub(entry, plan);
}

function drawMissing() {
  $('pub-body').replaceChildren(h('div', { className: 'empty panel' },
    h('h3', {}, '공개가 내려간 일정입니다'),
    h('p', {}, '작성자가 공개를 내렸거나 주소가 잘못되었습니다.'),
    h('div', { className: 'empty-actions' }, h('a', { href: '#home', className: 'quiet' }, '여행 홈으로'))));
}

function drawPub(e, plan) {
  document.title = `${e.title} - 바로트립`;
  const me = account();
  const mine = me && e.uid === me.uid;
  const cost = e.cost;
  $('pub-body').replaceChildren(...[
    h('a', { href: '#home', className: 'back ico-prev' }, '여행 홈'),
    h('div', { className: 'pub-hero' },
      coverImg(e),
      // 좋아요·저장·공유는 사진 오른쪽 위의 아이콘 단추로
      h('div', { className: 'pub-hero-actions' },
        markButtons(e, true),
        h('button', { type: 'button', className: 'hero-btn ico-share', 'aria-label': '공유', title: '공유', onclick: () => sharePub(e) })),
      h('div', { className: 'pub-hero-text' },
        h('p', { className: 'pub-where' }, `${flagOf(e.country)} ${countryOf(e).name.replace(/\(.*\)/, '')} · ${placeName(e)} · ${nightsText(e.days)}`),
        h('h1', { id: 'pub-name', tabIndex: -1 }, e.title),
        h('p', { className: 'pub-by' }, e.curated ? '바로트립이 만든 예시 일정' : `${authorName(e, creatorsNow())} · ${ago(e.at)}`))),
    e.curated ? null : authorBox(e),
    h('div', { className: 'pub-actions' },
      h('button', { type: 'button', className: 'primary ico-down', onclick: () => openImport(e, plan) }, '일정 가져오기'),
      !e.curated && !mine ? h('button', { type: 'button', className: 'text-btn', onclick: () => openReport(e) }, '신고') : null,
      mine ? h('button', { type: 'button', className: 'danger', onclick: () => takeDown(e) }, '공개 내리기') : null),
    e.themes.length || destsOf(e).length ? h('div', { className: 'chips' },
      ...destsOf(e).map((k) => h('a', { href: `#d=${k}`, className: 'chip dest-chip ico-pin' }, `${destOf(k).name} 일정 더 보기`)),
      ...e.themes.map((t) => h('span', { className: 'chip' }, THEMES[t]))) : null,
    e.curated ? h('p', { className: 'hint pub-note' }, `${e.note}. 장소 위치는 대략적이니 가져간 뒤 지도에서 확인해 주세요.`) : null,
    cost ? h('section', { className: 'panel pub-cost-box' },
      h('h2', { className: 'card-title ico-wallet' }, '예상 경비'),
      h('p', { className: 'pub-cost-total' }, costText(cost).replace('예상 경비 ', '')),
      h('ul', { className: 'pub-cost-cats' }, ...Object.entries(cost.byCat).map(([k, n]) => h('li', {},
        h('span', {}, CATS[k]), h('b', {}, `${symbolOf(cost.currency)}${formatNumber(n, Number.isInteger(n) ? 0 : 2)}`)))),
      h('p', { className: 'hint' }, `작성자가 실제로 쓴 돈의 합계입니다(${cost.heads}명 기준, 현지 통화).`)) : null,
    h('ol', { className: 'pub-plan' }, ...plan.map((d, i) => {
      const stops = routeStops(d.items.filter((x) => x.place).map((x) => ({ ...x, route: true })));
      return h('li', { className: 'panel pub-day' },
        h('div', { className: 'pub-day-head' },
          h('h2', {}, h('b', {}, `${i + 1}일차`), d.title ? ` ${d.title}` : ''),
          stops.length > 1 ? h('a', { href: directionsUrl(stops), target: '_blank', rel: 'noopener', className: 'text-btn' }, '경로 보기') : null),
        d.items.length ? h('ul', { className: 'pub-items' }, ...d.items.map((x) => h('li', {},
          h('span', { className: 'pub-time' }, x.time || '미정'),
          h('span', { className: `kind kind-${x.kind}` }, KINDS[x.kind]),
          h('span', { className: 'pub-item-text' },
            h('b', {}, x.title),
            x.place ? h('a', { href: placeUrl(x), target: '_blank', rel: 'noopener' }, x.place) : null)))) : h('p', { className: 'hint' }, '자유 일정'));
    })),
    h('div', { className: 'pub-bottom' },
      h('button', { type: 'button', className: 'primary ico-down', onclick: () => openImport(e, plan) }, '이 일정 내 여행으로 가져오기')),
    similarBox(e),
  ].filter(Boolean));
}

// 자세히 보기의 작성자: 얼굴, 닉네임, 소개, 팔로우
function authorBox(e) {
  const c = creatorOf(e.uid);
  const me = account();
  const mine = me?.uid === e.uid;
  const s = statsOf(board?.list ?? [], e.uid);
  return h('div', { className: 'panel author-box' },
    h('a', { href: `#u=${e.uid}`, className: 'author-link' },
      avatar(e.uid, { size: 52 }),
      h('span', { className: 'author-text' },
        h('b', {}, authorName(e, creatorsNow())),
        h('span', { className: 'creator-meta' }, `공개 일정 ${s.trips}개 · 받은 좋아요 ${s.likes}${c ? ` · 팔로워 ${c.followers}` : ''}`),
        c?.bio ? h('span', { className: 'author-bio' }, c.bio) : null)),
    c && !mine ? followButton(e.uid, () => renderPub(e.pid, e)) : null,
    mine ? h('a', { href: `#u=${e.uid}`, className: 'quiet' }, '내 여행자 페이지') : null);
}

function followButton(uid, after) {
  const on = following().has(uid);
  return h('button', {
    type: 'button', className: on ? 'quiet follow on' : 'primary follow', 'aria-pressed': String(on),
    onclick: async (event) => {
      event.currentTarget.disabled = true;
      await toggleFollow(uid);
      after();
    },
  }, on ? '팔로잉' : '팔로우');
}

/* ---------- 여행자 페이지 ---------- */

let shownUid = null;
export async function renderUser(uid) {
  shownUid = uid;
  if (!board) $('pub-body').replaceChildren(h('p', { className: 'hint pub-loading' }, '불러오는 중입니다.'));
  else drawUser(uid);
  await refresh();
  if (shownUid === uid) drawUser(uid);
}

function drawUser(uid) {
  const c = creatorOf(uid);
  const all = board?.list ?? [];
  const trips = all.filter((e) => e.uid === uid).sort((a, b) => b.at - a.at);
  const me = account();
  const mine = me?.uid === uid;
  if (!c && !trips.length) {
    document.title = '여행자 - 바로트립';
    $('pub-body').replaceChildren(h('div', { className: 'empty panel' },
      h('h3', { id: 'pub-name', tabIndex: -1 }, mine ? '아직 여행자 프로필이 없습니다' : '여행자를 찾을 수 없습니다'),
      h('p', {}, mine ? '프로필을 만들면 일정을 공개할 때 이 페이지로 사람들이 나를 찾아올 수 있어요.' : '프로필을 지웠거나 주소가 잘못되었습니다.'),
      h('div', { className: 'empty-actions' },
        mine ? h('button', { type: 'button', className: 'primary', onclick: () => openProfile() }, '프로필 만들기') : null,
        h('a', { href: '#home', className: 'quiet' }, '여행 홈으로'))));
    return;
  }
  const name = c?.nick ?? trips[0].nick;
  document.title = `${name} - 바로트립 여행자`;
  const s = statsOf(all, uid);
  const rank = c ? rankCreators(all, creatorsNow()).findIndex((x) => x.uid === uid) : -1;
  const stat = (n, label) => h('li', {}, h('b', {}, String(n)), h('span', {}, label));
  $('pub-body').replaceChildren(...[
    h('a', { href: '#home', className: 'back ico-prev' }, '여행 홈'),
    h('section', { className: 'panel creator-head' },
      avatar(uid, { size: 96 }),
      h('div', { className: 'creator-text' },
        rank >= 0 ? h('p', { className: 'rank-badge' }, `인기 여행자 ${rank + 1}위`) : null,
        h('h1', { id: 'pub-name', tabIndex: -1 }, name),
        c?.bio ? h('p', { className: 'creator-bio' }, c.bio) : null,
        c && Object.keys(c.links).length ? h('div', { className: 'creator-links' },
          ...Object.entries(c.links).map(([k, href]) => h('a', {
            href, target: '_blank', rel: 'noopener noreferrer nofollow', className: `chip link-${k}`,
          }, LINKS[k].name))) : null),
      h('ul', { className: 'creator-stats' },
        stat(s.trips, '공개 일정'), stat(s.likes, '받은 좋아요'), stat(s.saves, '저장'),
        stat(c?.followers ?? 0, '팔로워'), stat(s.countries, '다녀온 나라')),
      h('div', { className: 'creator-actions' },
        c && !mine ? followButton(uid, () => drawUser(uid)) : null,
        mine ? h('button', { type: 'button', className: 'primary', onclick: () => openProfile() }, c ? '프로필 고치기' : '프로필 만들기') : null,
        h('button', { type: 'button', className: 'quiet ico-share', onclick: () => shareUser(uid, name) }, '페이지 공유'))),
    h('section', { className: 'home-section', 'aria-labelledby': 'user-trips-title' },
      h('div', { className: 'section-head' }, h('h2', { id: 'user-trips-title', className: 'ico-send' }, `공개한 일정 ${trips.length}개`)),
      trips.length ? h('ul', { className: 'pub-cards' }, ...trips.map((e) => pubCard(e)))
        : h('p', { className: 'hint' }, mine ? '아직 공개한 일정이 없습니다. 일정 화면의 공유 단추에서 공개할 수 있어요.' : '아직 공개한 일정이 없습니다.')),
  ].filter(Boolean));
}

async function shareUser(uid, name) {
  const url = `${location.origin}${location.pathname}#u=${uid}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: `${name} - 바로트립`, text: `${name}님의 여행 일정 모음`, url });
    else { await navigator.clipboard.writeText(url); app.toast('여행자 페이지 링크를 복사했습니다. SNS 소개에 붙여 두세요.'); }
  } catch { /* 취소 */ }
}

function similarBox(e) {
  const list = similarTo(e, [...(board?.list ?? []), ...PICKS]);
  if (!list.length) return null;
  return h('section', { className: 'home-section', 'aria-labelledby': 'similar-title' },
    h('div', { className: 'section-head' }, h('h2', { id: 'similar-title', className: 'ico-idea' }, '비슷한 일정')),
    h('ul', { className: 'pub-cards' }, ...list.map((x) => pubCard(x))));
}

async function sharePub(e) {
  const url = `${location.origin}${location.pathname}#p=${e.pid}`;
  try {
    if (navigator.share) await navigator.share({ title: e.title, text: `${e.title} - 바로트립`, url });
    else { await navigator.clipboard.writeText(url); app.toast('링크를 복사했습니다.'); }
  } catch { /* 취소 */ }
}

function openImport(e, plan) {
  $('import-text').textContent = `“${e.title}” ${nightsText(e.days)} 일정을 내 새 여행으로 복사합니다.`;
  const start = addDays(new Date().toISOString().slice(0, 10), 30);
  app.openDialog('import-dialog', { title: e.title.replace(/^예시:\s*/, ''), start }, {
    onSave({ title, start: from }) {
      app.startTrip(fromPublic(e, plan, { title, start: from }), '가져온 일정을 새 여행으로 만들었습니다. 날짜와 장소를 확인해 주세요.');
    },
  });
}

function openReport(e) {
  if (!account()) { app.toast('로그인한 뒤 신고할 수 있어요.'); app.openAccount(); return; }
  app.openDialog('report-dialog', {}, {
    async onSave({ reason }) {
      try {
        await report(e.pid, reason);
        app.toast('신고를 받았습니다. 확인 뒤 처리하겠습니다.');
      } catch { app.toast('신고하지 못했습니다. 인터넷 연결을 확인해 주세요.'); }
    },
  });
}

async function takeDown(e) {
  if (!confirm('공개를 내릴까요? 여행 홈에서 사라지고 좋아요·저장 수도 지워집니다. 내 여행은 그대로입니다.')) return;
  try {
    await unpublish(e.pid);
    for (const [k, v] of Object.entries(read(PUBLISHED, {}))) if (v === e.pid) setPublished(k, null);
    if (board) board.list = board.list.filter((b) => b.pid !== e.pid);
    app.toast('공개를 내렸습니다.');
    if (location.hash === `#p=${e.pid}`) location.hash = '#home';
    app.onPublishChange?.();
  } catch (error) { app.toast(error.message); }
}

/* ---------- 공개하기 창 ---------- */

// trip: 지금 여행, key: 이 기기에서 여행을 가리키는 값(공유 일정 번호 또는 local), cover: 표지 사진
export async function openPublish(args) {
  const { trip, key, cover } = args;
  const dialog = $('publish-dialog');
  const form = dialog.querySelector('form');
  const me = account();
  if (me && !myProfile()) await refreshCreators(true);
  // 일정은 여행자 프로필(닉네임)로 공개한다. 없으면 먼저 만든다.
  const prof = myProfile();
  const pid = publishedPid(key);
  const entry = pid ? board?.list.find((e) => e.pid === pid) : null;
  $('publish-login').hidden = Boolean(me);
  $('publish-noprofile').hidden = !me || Boolean(prof);
  $('publish-as').hidden = !prof;
  if (prof) {
    $('publish-as-face').replaceChildren(avatar(me.uid, { size: 40 }));
    $('publish-as-name').textContent = prof.nick;
  }
  $('publish-profile-make').onclick = () => { dialog.close(); openProfile({ then: () => openPublish(args) }); };
  $('publish-profile-edit').onclick = () => { dialog.close(); openProfile({ then: () => openPublish(args) }); };
  $('publish-fields').hidden = !prof;
  $('publish-save').hidden = !prof;
  $('publish-remove').hidden = !me || !pid;
  $('publish-save').textContent = pid ? '다시 올리기' : '공개하기';
  $('publish-heading').textContent = pid ? '공개한 일정 고치기' : '일정 공개하기';
  const cost = costOf(trip);
  form.elements.cost.disabled = !cost;
  $('publish-cost-label').textContent = cost
    ? `예상 경비 공개: ${costText({ ...cost }).replace('예상 경비 ', '')} (총액과 분류별 합계만)`
    : '예상 경비 공개(적어 둔 지출이 없습니다)';
  $('publish-cover-row').hidden = !cover;
  $('publish-login').querySelector('button').onclick = () => { dialog.close(); app.openAccount(); };
  const themes = new Set(entry?.themes ?? []);
  for (const box of form.querySelectorAll('input[name=themes]')) box.checked = themes.has(box.value);
  app.openDialog('publish-dialog', {
    cost: Boolean(entry?.cost),
    cover: Boolean(cover && (entry ? entry.cover : true)),
  }, {});
  const error = form.querySelector('.form-error');
  const save = $('publish-save');
  form.onsubmit = async (event) => {
    if (event.submitter?.value !== 'save') return;
    event.preventDefault();
    const nick = myProfile()?.nick.slice(0, MAX_NICK);
    if (!nick) { error.textContent = '여행자 프로필을 먼저 만들어 주세요.'; return; }
    if (!trip.days.some((d) => d.items.some((i) => i.kind !== 'idea'))) { error.textContent = '공개할 일정이 없습니다. 일정을 먼저 넣어 주세요.'; return; }
    const picked = [...form.querySelectorAll('input[name=themes]:checked')].map((b) => b.value);
    const id = pid ?? newPid();
    save.disabled = true;
    save.textContent = '올리는 중…';
    try {
      const copy = toPublic(trip, { uid: account().uid, nick, themes: picked, withCost: form.elements.cost.checked });
      await publish(id, copy, cover && form.elements.cover.checked ? cover : null);
      setPublished(key, id);
      board = null;
      dialog.close();
      app.toast(pid ? '공개한 일정을 새로 올렸습니다.' : '여행 홈에 공개했습니다. 고맙습니다!', null);
      app.onPublishChange?.();
    } catch (err) {
      error.textContent = err.message || '공개하지 못했습니다. 인터넷 연결을 확인해 주세요.';
    } finally {
      save.disabled = false;
      save.textContent = pid ? '다시 올리기' : '공개하기';
    }
  };
  $('publish-remove').onclick = async () => {
    dialog.close();
    await takeDown(entry ?? { pid });
  };
}

// 여행 관리의 '일정 공개하기' 단추 아래 작은 글씨
export const publishNote = (key) => (publishedPid(key) ? '공개 중' : '');
// 이 기기에서 공개한 일정의 번호와, 여행 홈 목록을 받아 두었으면 그 카드(좋아요·저장 수)
export function publishedEntry(key) {
  const pid = publishedPid(key);
  return pid ? { pid, entry: board?.list.find((e) => e.pid === pid) ?? null } : null;
}
