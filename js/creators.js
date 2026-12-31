// 여행자 프로필: 닉네임 검사, SNS 링크 정리, 서버에서 받은 프로필 정리, 인기 여행자 순위와 팔로우 소식.
// 닉네임은 겹칠 수 없다. 대소문자만 다른 것도 같은 닉네임으로 보며(nicks/소문자), 서버 규칙이 한 번 더 지킨다.

export const MAX_BIO = 150;
// 사진 대신 고르는 기본 곰 캐릭터(icons/bears/0~6.webp, 배경색은 css/style.css의 .bear-0 ~ .bear-6).
// 서버 규칙은 0~15를 받으므로 캐릭터를 더 그려 넣어도 규칙은 그대로 둔다.
export const BEAR_NAMES = ['신나게 걷는 곰', '만세 하는 곰', '지도 보는 곰', '커피 마시는 곰', '사진 찍는 곰', '비행기 탄 곰', '푹 쉬는 곰'];
export const BEARS = BEAR_NAMES.length;
export const bearSrc = (i) => `icons/bears/${Number.isInteger(i) && i >= 0 && i < BEARS ? i : 0}.webp`;
// 프로필이 없는 작성자도 사람마다 같은 곰이 나오게 계정 번호로 고른다.
export function defaultBear(uid = '') {
  let n = 0;
  for (const ch of String(uid)) n = (n * 31 + ch.codePointAt(0)) >>> 0;
  return n % BEARS;
}
const NICK = /^[0-9A-Za-z_가-힣]{2,20}$/;
const RESERVED = /^(barotrip|admin|바로트립|운영자|관리자)/;

export const nickKey = (nick) => String(nick ?? '').trim().toLowerCase();

// 문제가 없으면 빈 글자
export function nickProblem(nick) {
  const n = String(nick ?? '').trim();
  if (n.length < 2) return '닉네임은 두 글자 이상 적어 주세요.';
  if (n.length > 20) return '닉네임은 20글자까지 쓸 수 있습니다.';
  if (!NICK.test(n)) return '닉네임에는 한글, 영문, 숫자, 밑줄(_)만 쓸 수 있습니다. 띄어쓰기도 안 됩니다.';
  if (RESERVED.test(nickKey(n))) return '이 닉네임은 쓸 수 없습니다.';
  return '';
}

export const LINKS = {
  insta: { name: '인스타그램', hint: '@아이디 또는 주소', host: 'instagram.com' },
  youtube: { name: '유튜브', hint: '@채널 또는 주소', host: 'youtube.com' },
  blog: { name: '블로그', hint: '주소', host: '' },
  web: { name: '홈페이지', hint: '주소', host: '' },
};

// 사람이 적은 링크를 https 주소로. 쓸 수 없으면 ''
export function normalizeLink(kind, input) {
  let s = String(input ?? '').trim();
  if (!s || !Object.hasOwn(LINKS, kind)) return '';
  const { host } = LINKS[kind];
  // 인스타그램·유튜브는 @아이디만 적어도 된다.
  if (host && /^@?[\w.가-힣-]{1,60}$/.test(s) && !s.includes('.com')) {
    s = kind === 'youtube' ? `https://www.youtube.com/@${s.replace(/^@/, '')}` : `https://www.instagram.com/${s.replace(/^@/, '')}`;
  }
  if (/^http:\/\//i.test(s)) s = s.replace(/^http:/i, 'https:');
  if (!/^https:\/\//i.test(s)) s = `https://${s}`;
  let url;
  try { url = new URL(s); } catch { return ''; }
  if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return '';
  if (host && !(url.hostname === host || url.hostname.endsWith(`.${host}`) || (kind === 'youtube' && url.hostname === 'youtu.be'))) return '';
  const href = url.href;
  return href.length <= 200 ? href : '';
}

const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// 서버의 creators → Map(uid → 프로필). 프로필이 없는 항목(팔로워 수만 남은 것)은 뺀다.
export function normalizeCreators(raw) {
  const out = new Map();
  for (const [uid, v] of Object.entries(raw ?? {})) {
    const p = v?.profile;
    if (!p || typeof p.nick !== 'string' || nickProblem(p.nick)) continue;
    const links = {};
    for (const kind of Object.keys(LINKS)) {
      const href = normalizeLink(kind, p.links?.[kind]);
      if (href) links[kind] = href;
    }
    out.set(uid, {
      uid,
      nick: p.nick.trim(),
      bio: text(p.bio, MAX_BIO),
      bear: Number.isInteger(p.bear) && p.bear >= 0 && p.bear < BEARS ? p.bear : 0,
      photo: p.photo === true,
      links,
      at: Number(p.at) || 0,
      followers: Math.max(0, Math.trunc(Number(v.followers) || 0)),
    });
  }
  return out;
}

// 한 여행자가 공개한 일정 수와 받은 좋아요·저장
export function statsOf(list, uid) {
  const mine = list.filter((e) => e.uid === uid);
  return {
    trips: mine.length,
    likes: mine.reduce((n, e) => n + e.likes, 0),
    saves: mine.reduce((n, e) => n + e.saves, 0),
    countries: new Set(mine.map((e) => e.country)).size,
  };
}

const DAY = 86400000;
// 인기 여행자: 좋아요 1, 저장 2, 팔로워 3점. recent면 최근 30일에 공개한 일정만 센다.
// 프로필이 있고 공개 일정이 있는 사람만.
export function rankCreators(list, creators, { recent = false, now = Date.now(), limit = 10 } = {}) {
  const by = new Map();
  for (const e of list) {
    if (!creators.has(e.uid) || (recent && now - e.at > 30 * DAY)) continue;
    const s = by.get(e.uid) ?? { likes: 0, saves: 0, trips: 0, last: 0 };
    s.likes += e.likes; s.saves += e.saves; s.trips += 1; s.last = Math.max(s.last, e.at);
    by.set(e.uid, s);
  }
  return [...by].map(([uid, s]) => {
    const c = creators.get(uid);
    return { ...c, ...s, score: s.likes + 2 * s.saves + 3 * c.followers };
  }).sort((a, b) => b.score - a.score || b.last - a.last).slice(0, limit);
}

// 팔로우한 여행자의 공개 일정, 새것부터
export const feedOf = (list, follows) => list.filter((e) => follows.has(e.uid)).sort((a, b) => b.at - a.at);

// 카드와 페이지에 보일 이름: 프로필 닉네임이 있으면 그것(공개 뒤 닉네임을 바꿔도 따라간다)
export const authorName = (e, creators) => creators.get(e.uid)?.nick ?? e.nick;
