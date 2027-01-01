// 여행지 둘러보기와 비슷한 일정 고르기. 화면과 무관해 node 테스트에서도 쓴다.
// 여행지는 바로트립이 정한 목록이고, 공개 일정이 어느 여행지를 다녀왔는지는 도시·제목·일정 요약의 이름으로 맞춘다.
import { countryOf } from './country.js';

// key: 주소(#d=)에 쓰는 이름, also: 일정에서 찾을 이름(첫째가 대표), months: 가기 좋은 달, note: 한 줄 소개
// 서울과 제주는 사계절 언제 가도 좋아 매달 추천에 넣는다.
const D = (key, name, country, also, months, note) => ({ key, name, country, also, months, note });

// 대략 많이 찾는 순서로 둔다. 공개 일정이 없을 때 '인기 여행지'는 이 순서를 따른다.
export const DESTS = [
  D('osaka', '오사카', 'JP', ['오사카', '난바', '도톤보리', '우메다', '유니버설'], [3, 4, 5, 10, 11, 12], '먹방·쇼핑'),
  D('tokyo', '도쿄', 'JP', ['도쿄', '시부야', '신주쿠', '아사쿠사', '긴자', '디즈니'], [3, 4, 5, 10, 11, 12], '도시·쇼핑'),
  D('fukuoka', '후쿠오카', 'JP', ['후쿠오카', '하카타', '유후인', '벳푸'], [1, 2, 3, 10, 11, 12], '가까운 온천·먹방'),
  D('danang', '다낭', 'VN', ['다낭', '호이안', '바나힐'], [3, 4, 5, 6, 7, 8], '바다·가족 여행'),
  D('jeju', '제주', 'KR', ['제주', '서귀포', '애월', '성산', '우도', '협재'], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], '바다·오름·렌터카·겨울 동백'),
  D('busan', '부산', 'KR', ['부산', '해운대', '광안리', '기장', '감천'], [1, 2, 5, 6, 7, 9, 10, 11, 12], '바다·먹거리·겨울 빛축제'),
  D('taipei', '타이베이', 'TW', ['타이베이', '타이페이', '지우펀', '단수이', '스펀', '예류'], [3, 4, 10, 11, 12], '야시장·가까운 해외'),
  D('bangkok', '방콕', 'TH', ['방콕', '파타야', '아유타야'], [11, 12, 1, 2], '야시장·마사지'),
  D('okinawa', '오키나와', 'JP', ['오키나와', '나하', '이시가키', '미야코지마', '츄라우미'], [4, 5, 6, 7, 9, 10], '바다·렌터카'),
  D('nhatrang', '나트랑', 'VN', ['나트랑', '나짱', '달랏'], [1, 2, 3, 4, 5, 6, 7, 8], '휴양·리조트'),
  D('sapporo', '삿포로', 'JP', ['삿포로', '홋카이도', '오타루', '비에이', '후라노'], [1, 2, 7, 8], '눈 축제·여름 꽃밭'),
  D('kyoto', '교토', 'JP', ['교토', '아라시야마', '기요미즈', '후시미'], [3, 4, 11], '벚꽃·단풍·사찰'),
  D('cebu', '세부', 'PH', ['세부', '보홀', '막탄'], [12, 1, 2, 3, 4, 5], '바다·스노클링'),
  D('guam', '괌', 'GU', ['괌', '투몬'], [12, 1, 2, 3, 4, 5], '아이와 휴양·쇼핑'),
  D('hongkong', '홍콩', 'HK', ['홍콩', '침사추이', '센트럴'], [10, 11, 12, 1, 2, 3], '야경·딤섬'),
  D('singapore', '싱가포르', 'SG', ['싱가포르', '센토사', '마리나'], [2, 3, 4, 7, 8], '도시·가족 여행'),
  D('phuquoc', '푸꾸옥', 'VN', ['푸꾸옥'], [11, 12, 1, 2, 3, 4], '섬 휴양'),
  D('chiangmai', '치앙마이', 'TH', ['치앙마이', '치앙라이'], [11, 12, 1, 2], '카페·한 달 살기'),
  D('phuket', '푸켓', 'TH', ['푸켓', '끄라비', '피피'], [11, 12, 1, 2, 3, 4], '바다·휴양'),
  D('bali', '발리', 'ID', ['발리', '우붓', '꾸따', '스미냑'], [5, 6, 7, 8, 9], '휴양·서핑'),
  D('hanoi', '하노이', 'VN', ['하노이', '하롱', '사파', '닌빈'], [3, 4, 10, 11], '하롱베이·쌀국수'),
  D('gangneung', '강릉·속초', 'KR', ['강릉', '속초', '양양', '주문진'], [1, 2, 7, 8, 10], '동해 바다·카페'),
  D('gyeongju', '경주', 'KR', ['경주', '불국사', '황리단길'], [3, 4, 10, 11], '역사·벚꽃'),
  D('yeosu', '여수', 'KR', ['여수', '순천'], [3, 4, 5, 10], '밤바다·남도 음식'),
  D('jeonju', '전주', 'KR', ['전주', '한옥마을'], [4, 5, 10, 11], '한옥·먹거리'),
  D('seoul', '서울', 'KR', ['서울', '명동', '홍대', '성수', '경복궁'], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], '도시·전시·쇼핑'),
  D('saipan', '사이판', 'MP', ['사이판'], [12, 1, 2, 3, 4, 5], '가족 휴양'),
  D('boracay', '보라카이', 'PH', ['보라카이'], [12, 1, 2, 3, 4, 5], '하얀 모래 해변'),
  D('kotakinabalu', '코타키나발루', 'MY', ['코타키나발루'], [2, 3, 4, 5, 6, 7, 8], '노을·휴양'),
  D('hawaii', '하와이', 'US', ['하와이', '호놀룰루', '와이키키', '마우이'], [4, 5, 6, 9, 10], '신혼·휴양'),
  D('paris', '파리', 'FR', ['파리', '에펠', '루브르'], [5, 6, 9, 10], '미술관·낭만'),
  D('rome', '로마', 'IT', ['로마', '바티칸', '피렌체', '베네치아'], [4, 5, 6, 9, 10], '유적·미식'),
  D('barcelona', '바르셀로나', 'ES', ['바르셀로나', '가우디'], [5, 6, 9, 10], '건축·바다'),
  D('london', '런던', 'GB', ['런던'], [5, 6, 7, 8, 9], '박물관·뮤지컬'),
  D('swiss', '스위스', 'CH', ['스위스', '인터라켄', '루체른', '취리히', '융프라우', '체르마트'], [6, 7, 8, 9], '알프스·기차'),
  D('sydney', '시드니', 'AU', ['시드니', '블루마운틴'], [11, 12, 1, 2, 3], '오페라하우스·해변'),
];
const BY_KEY = new Map(DESTS.map((d) => [d.key, d]));
export const destOf = (key) => BY_KEY.get(key) ?? null;

export const SEASONS = {
  spring: { name: '봄', months: [3, 4, 5] },
  summer: { name: '여름', months: [6, 7, 8] },
  autumn: { name: '가을', months: [9, 10, 11] },
  winter: { name: '겨울', months: [12, 1, 2] },
};
export const seasonOf = (month) => Object.keys(SEASONS).find((k) => SEASONS[k].months.includes(month));

const hay = (e) => `${e.city ?? ''} ${e.title ?? ''} ${(e.summary ?? []).join(' ')}`.toLowerCase();

// 이 일정이 다녀온 여행지들(나라가 같고 이름이 일정에 나오는 곳)
export function destsOf(e) {
  const words = hay(e);
  return DESTS.filter((d) => d.country === e.country && d.also.some((n) => words.includes(n.toLowerCase()))).map((d) => d.key);
}
export const visits = (e, key) => destsOf(e).includes(key);

// 내 여행 목록의 요약(제목, 나라, 날씨 장소)에서 여행지
export function destsOfTrip(t) {
  return destsOf({ country: t.country ?? countryOf(t).code, city: t.place ?? '', title: t.title ?? '', summary: [] });
}

// 여행지 줄: mode는 hot(인기), month(이번 달), 계절 키(spring 등). where는 all/home/abroad.
// list는 공개 일정과 바로 추천을 합친 것. 각 여행지에 count(다녀온 일정 수)를 붙여 돌려준다.
export function rankDests(list, { mode = 'hot', where = 'all', month = new Date().getMonth() + 1 } = {}) {
  const score = new Map(DESTS.map((d) => [d.key, { count: 0, heat: 0, inMonth: 0 }]));
  for (const e of list) {
    const m = Number(e.month?.slice(5, 7));
    for (const key of destsOf(e)) {
      const s = score.get(key);
      s.count += 1;
      if (!e.curated) s.heat += 1 + (e.likes ?? 0) + 2 * (e.saves ?? 0);
      if (!e.curated && m === month) s.inMonth += 1;
    }
  }
  const order = new Map(DESTS.map((d, i) => [d.key, i]));
  const wanted = mode === 'hot' ? null : mode === 'month' ? [month] : SEASONS[mode]?.months ?? null;
  return DESTS
    .filter((d) => (where === 'home' ? d.country === 'KR' : where === 'abroad' ? d.country !== 'KR' : true))
    .filter((d) => !wanted || (mode === 'month' ? d.months.includes(month) : wanted.filter((x) => d.months.includes(x)).length >= 2))
    .map((d) => ({ ...d, ...score.get(d.key) }))
    .sort((a, b) => (mode === 'month' ? b.inMonth - a.inMonth : 0) || b.heat - a.heat || order.get(a.key) - order.get(b.key));
}

// 내 관심: 내 여행 목록(나라, 여행지)과 좋아요·저장한 일정(나라, 여행지, 테마)에 무게를 준다.
export function profileOf({ trips = [], marked = [] } = {}) {
  const p = { countries: {}, dests: {}, themes: {} };
  const add = (bag, key, n) => { bag[key] = (bag[key] ?? 0) + n; };
  for (const t of trips) {
    if (t.country) add(p.countries, t.country, 2);
    for (const k of destsOfTrip(t)) add(p.dests, k, 3);
  }
  for (const e of marked) {
    add(p.countries, e.country, 1);
    for (const k of destsOf(e)) add(p.dests, k, 2);
    for (const t of e.themes ?? []) add(p.themes, t, 1);
  }
  return p;
}
export const hasProfile = (p) => Object.keys(p.countries).length + Object.keys(p.dests).length + Object.keys(p.themes).length > 0;

// 관심 점수: 같은 여행지가 가장 무겁고, 그다음 같은 나라, 겹치는 테마
export function matchScore(e, p) {
  const dests = destsOf(e);
  return dests.reduce((n, k) => n + (p.dests[k] ?? 0) * 2, 0)
    + (p.countries[e.country] ?? 0)
    + (e.themes ?? []).reduce((n, t) => n + (p.themes[t] ?? 0), 0);
}

// 내 관심과 비슷한 일정: 점수가 있는 것만, 높은 순
export function forMe(list, p, { limit = 6, skip = new Set() } = {}) {
  return list.filter((e) => !skip.has(e.pid))
    .map((e) => ({ e, n: matchScore(e, p) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || (b.e.likes ?? 0) - (a.e.likes ?? 0) || (b.e.at ?? 0) - (a.e.at ?? 0))
    .slice(0, limit)
    .map((x) => x.e);
}

// 이 일정과 비슷한 일정: 같은 여행지, 같은 나라, 겹치는 테마, 비슷한 일수
export function similarTo(entry, list, limit = 4) {
  const mine = new Set(destsOf(entry));
  const themes = new Set(entry.themes ?? []);
  return list.filter((e) => e.pid !== entry.pid)
    .map((e) => {
      const shared = destsOf(e).filter((k) => mine.has(k)).length;
      const n = shared * 4 + (e.country === entry.country ? 2 : 0)
        + (e.themes ?? []).filter((t) => themes.has(t)).length + (Math.abs(e.days - entry.days) <= 1 ? 1 : 0);
      return { e, n };
    })
    .filter((x) => x.n >= 3)
    .sort((a, b) => b.n - a.n || (b.e.likes ?? 0) - (a.e.likes ?? 0))
    .slice(0, limit)
    .map((x) => x.e);
}
