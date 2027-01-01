import { WORLD } from './world.js';

// 여행할 나라: 통화, 시간대, 이름으로 알아볼 도시. 나라를 정하지 않은 예전 일정은 일본으로 본다.
// per는 환율을 몇 단위당 원으로 보일지(엔, 동, 루피아는 100단위)이고, quick은 계산기의 빠른 금액이다.
// 아래 자주 가는 나라(often)는 짧은 돈 이름과 빠른 금액을 손으로 정했고, 나머지 나라는 js/world.js에서 온다.
const C = (code, name, currency, symbol, unit, zone, per, quick, cities) =>
  ({ code, name, currency, symbol, unit, zone, per, quick, cities, often: true });

const OFTEN = [
  C('JP', '일본', 'JPY', '¥', '엔', 'Asia/Tokyo', 100, [1000, 5000, 10000, 50000],
    ['일본', '도쿄', '오사카', '교토', '후쿠오카', '삿포로', '홋카이도', '오키나와', '나하', '나고야', '고베', '요코하마', '하코네', '벳푸', '유후인', '가고시마', '히로시마', '시즈오카', '가나자와', '센다이', '미야코지마', '이시가키']),
  C('VN', '베트남', 'VND', '₫', '동', 'Asia/Ho_Chi_Minh', 100, [50000, 100000, 500000, 1000000],
    ['베트남', '다낭', '호치민', '하노이', '나트랑', '나짱', '푸꾸옥', '호이안', '달랏', '사파', '하롱', '무이네', '퀴논']),
  C('TH', '태국', 'THB', '฿', '바트', 'Asia/Bangkok', 1, [100, 500, 1000, 5000],
    ['태국', '방콕', '푸켓', '치앙마이', '파타야', '끄라비', '코사무이', '후아힌', '치앙라이']),
  C('TW', '대만', 'TWD', 'NT$', '대만 달러', 'Asia/Taipei', 1, [100, 500, 1000, 5000],
    ['대만', '타이베이', '타이페이', '가오슝', '타이중', '타이난', '지우펀', '화롄', '컨딩']),
  C('PH', '필리핀', 'PHP', '₱', '페소', 'Asia/Manila', 1, [100, 500, 1000, 5000],
    ['필리핀', '세부', '보라카이', '마닐라', '보홀', '팔라완', '엘니도', '클락']),
  C('SG', '싱가포르', 'SGD', 'S$', '싱가포르 달러', 'Asia/Singapore', 1, [10, 50, 100, 500], ['싱가포르', '센토사']),
  C('MY', '말레이시아', 'MYR', 'RM', '링깃', 'Asia/Kuala_Lumpur', 1, [10, 50, 100, 500],
    ['말레이시아', '쿠알라룸푸르', '코타키나발루', '페낭', '랑카위', '조호바루']),
  C('ID', '인도네시아', 'IDR', 'Rp', '루피아', 'Asia/Makassar', 100, [50000, 100000, 500000, 1000000],
    ['인도네시아', '발리', '자카르타', '롬복', '우붓', '족자카르타']),
  C('CN', '중국', 'CNY', '¥', '위안', 'Asia/Shanghai', 1, [10, 50, 100, 500],
    ['중국', '상하이', '베이징', '칭다오', '장가계', '장자제', '시안', '하얼빈', '청두', '광저우', '선전', '항저우', '쑤저우', '하이난', '싼야', '연길', '옌지', '대련', '다롄']),
  C('HK', '홍콩', 'HKD', 'HK$', '홍콩 달러', 'Asia/Hong_Kong', 1, [10, 50, 100, 500], ['홍콩']),
  C('MO', '마카오', 'MOP', 'MOP$', '파타카', 'Asia/Macau', 1, [10, 50, 100, 500], ['마카오']),
  C('GU', '괌', 'USD', '$', '달러', 'Pacific/Guam', 1, [10, 50, 100, 500], ['괌']),
  C('MP', '사이판', 'USD', '$', '달러', 'Pacific/Saipan', 1, [10, 50, 100, 500], ['사이판']),
  C('US', '미국', 'USD', '$', '달러', 'America/Los_Angeles', 1, [10, 50, 100, 500],
    ['미국', '하와이', '호놀룰루', '뉴욕', '로스앤젤레스', '샌프란시스코', '라스베이거스', '시애틀', '보스턴', '시카고', '올랜도']),
  C('CA', '캐나다', 'CAD', 'C$', '캐나다 달러', 'America/Toronto', 1, [10, 50, 100, 500],
    ['캐나다', '밴쿠버', '토론토', '몬트리올', '퀘벡', '밴프', '캘거리']),
  C('AU', '호주', 'AUD', 'A$', '호주 달러', 'Australia/Sydney', 1, [10, 50, 100, 500],
    ['호주', '시드니', '멜버른', '브리즈번', '골드코스트', '케언즈', '퍼스']),
  C('GB', '영국', 'GBP', '£', '파운드', 'Europe/London', 1, [10, 50, 100, 500], ['영국', '런던', '에든버러', '맨체스터', '리버풀']),
  C('FR', '프랑스', 'EUR', '€', '유로', 'Europe/Paris', 1, [10, 50, 100, 500], ['프랑스', '파리', '니스', '리옹', '마르세유']),
  C('IT', '이탈리아', 'EUR', '€', '유로', 'Europe/Rome', 1, [10, 50, 100, 500],
    ['이탈리아', '로마', '밀라노', '베네치아', '피렌체', '나폴리', '아말피']),
  C('ES', '스페인', 'EUR', '€', '유로', 'Europe/Madrid', 1, [10, 50, 100, 500], ['스페인', '바르셀로나', '마드리드', '세비야', '그라나다']),
  C('DE', '독일', 'EUR', '€', '유로', 'Europe/Berlin', 1, [10, 50, 100, 500], ['독일', '베를린', '뮌헨', '프랑크푸르트', '함부르크']),
  C('CH', '스위스', 'CHF', 'CHF', '스위스 프랑', 'Europe/Zurich', 1, [10, 50, 100, 500], ['스위스', '취리히', '인터라켄', '루체른', '제네바']),
  C('KR', '국내(한국)', 'KRW', '₩', '원', 'Asia/Seoul', 1, [],
    ['제주', '부산', '서울', '강릉', '경주', '여수', '속초', '전주', '통영', '남해', '거제', '포항', '안동', '양양']),
];

// 그 밖의 나라에서 한국 사람이 많이 가는 도시. 찾기 칸과 여행 이름으로 나라 짐작하기에 쓴다.
// 다른 낱말 속에 흔히 들어가는 짧은 이름(예: 빈)은 넣지 않았다. 맨 앞이 나라의 다른 이름이면 ALIASES에도 넣는다.
const MORE = {
  TR: ['터키', '이스탄불', '카파도키아', '안탈리아', '파묵칼레'], MN: ['울란바토르', '테를지', '고비사막', '홉스골'],
  CZ: ['프라하', '체스키크룸로프'], AT: ['잘츠부르크', '할슈타트', '인스브루크'], HU: ['부다페스트'],
  HR: ['두브로브니크', '자그레브', '스플리트', '플리트비체'], PT: ['리스본', '포르투', '신트라'], GR: ['아테네', '산토리니', '미코노스'],
  NL: ['암스테르담'], BE: ['브뤼셀', '브뤼헤'], NZ: ['오클랜드', '퀸스타운', '크라이스트처치', '로토루아'], IN: ['델리', '뭄바이', '아그라', '바라나시'],
  NP: ['카트만두', '포카라', '안나푸르나'], KH: ['씨엠립', '시엠레아프', '앙코르와트', '프놈펜'], LA: ['비엔티안', '루앙프라방', '방비엥'],
  AE: ['두바이', '아부다비'], RU: ['블라디보스토크', '모스크바', '상트페테르부르크', '이르쿠츠크', '바이칼'], MX: ['칸쿤', '멕시코시티', '툴룸'],
  PE: ['쿠스코', '마추픽추', '리마'], UZ: ['사마르칸트', '타슈켄트', '부하라'], KZ: ['알마티', '아스타나'], KG: ['비슈케크', '이식쿨'],
  GE: ['트빌리시', '카즈베기'], IS: ['레이캬비크'], NO: ['오슬로', '베르겐', '트롬쇠'], FI: ['헬싱키', '로바니에미'], DK: ['코펜하겐'],
  SE: ['스톡홀름'], PL: ['바르샤바', '크라쿠프'], EG: ['카이로', '룩소르'], MA: ['마라케시', '카사블랑카', '페스'], JO: ['페트라', '암만'],
  LK: ['콜롬보', '시기리야'], MM: ['양곤', '바간'], BN: ['반다르스리브가완'], PW: ['코롤'], FJ: ['난디'], QA: ['도하'], IL: ['예루살렘', '텔아비브'],
  BR: ['리우데자네이루', '상파울루', '이구아수'], AR: ['부에노스아이레스', '파타고니아'], CL: ['산티아고', '이스터섬'], CU: ['아바나'],
  ZA: ['케이프타운', '요하네스버그'], KE: ['나이로비', '마사이마라'], TZ: ['잔지바르', '킬리만자로', '세렝게티'], IE: ['더블린'], SI: ['블레드', '류블랴나'],
  MT: ['발레타'], EE: ['탈린'], MV: ['말레'], SA: ['리야드'], BT: ['팀푸', '파로'], TM: ['아시가바트'],
};
const ALIASES = new Set(['터키']);
// 나라 이름이 흔한 낱말과 같거나 그 속에 자주 들어가는 곳은 여행 이름으로 짐작하지 않는다(찾기 칸에서는 찾힌다).
const NO_GUESS = new Set(['오만', '이란', '수단', '가나', '말리', '기니', '차드', '조지아', '토고']);

const often = new Set(OFTEN.map((c) => c.code));
const REST = WORLD.filter(([code]) => !often.has(code))
  .map(([code, name, currency, symbol, unit, zone, per]) =>
    ({ code, name, currency, symbol, unit, zone, per, quick: null, cities: [name, ...(MORE[code] ?? [])], often: false }))
  .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
// 자주 가는 나라가 먼저, 그다음 가나다순
export const COUNTRIES = [...OFTEN, ...REST];

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));
export const DEFAULT_COUNTRY = 'JP';
export const isCountry = (code) => BY_CODE.has(code);
export const countryOf = (trip) => BY_CODE.get(trip?.country) ?? BY_CODE.get(DEFAULT_COUNTRY);
// 원화 나라는 환율 계산기가 필요 없다.
export const needsMoney = (country) => country.currency !== 'KRW';

// 여행 이름에 든 도시나 나라 이름으로 나라를 짐작한다. 못 찾으면 null.
// 긴 이름부터 맞춘다. 다른 낱말 속에 흔히 들어가는 짧은 이름(예: 나라)은 목록에 넣지 않았다.
const NAMES = COUNTRIES.flatMap((c) => c.cities
  .filter((name) => c.often || !(NO_GUESS.has(name) || (name === c.name && name.length < 2)))
  .map((name) => [name, c.code])).sort((a, b) => b[0].length - a[0].length);
export function guessCountry(title) {
  const words = String(title ?? '').toLowerCase();
  return NAMES.find(([name]) => words.includes(name.toLowerCase()))?.[1] ?? null;
}

// 여행 이름에 든 도시 이름. 나라 이름만 있거나 못 찾으면 null.
const COUNTRY_NAMES = new Set([...COUNTRIES.map((c) => c.name), ...ALIASES]);
export function guessPlace(title) {
  const words = String(title ?? '').toLowerCase();
  return NAMES.find(([n]) => !COUNTRY_NAMES.has(n) && words.includes(n.toLowerCase()))?.[0] ?? null;
}

// 여행 목록 카드의 표지 그림. 섬·바닷가 도시는 바다, 그 밖에는 나라별 그림.
const BEACH = ['오키나와', '나하', '미야코지마', '이시가키', '다낭', '나트랑', '나짱', '푸꾸옥', '무이네', '퀴논', '푸켓', '끄라비',
  '코사무이', '파타야', '후아힌', '세부', '보라카이', '보홀', '팔라완', '엘니도', '코타키나발루', '랑카위', '페낭', '발리', '롬복',
  '하이난', '싼야', '하와이', '호놀룰루', '골드코스트', '케언즈', '제주', '여수', '통영', '남해', '거제', '양양', '속초', '강릉', '니스', '아말피', '센토사', '컨딩'];
const MOUNTAIN = ['하코네', '벳푸', '유후인', '홋카이도', '삿포로', '사파', '달랏', '장가계', '장자제', '밴프', '캘거리', '인터라켄', '루체른', '지우펀', '화롄'];
const THEME = { JP: 'japan', GU: 'beach', MP: 'beach', PH: 'beach', ID: 'beach', GB: 'europe', FR: 'europe', IT: 'europe', ES: 'europe', DE: 'europe', CH: 'mountain', CA: 'mountain',
  MV: 'beach', FJ: 'beach', PW: 'beach', MU: 'beach', SC: 'beach', PF: 'beach', NP: 'mountain', MN: 'mountain', NZ: 'mountain', IS: 'mountain', NO: 'mountain' };
export function coverOf(code, title) {
  const words = String(title ?? '');
  if (['도쿄', '요코하마', '오사카'].some((n) => words.includes(n))) return 'city';
  if (BEACH.some((n) => words.includes(n))) return 'beach';
  if (MOUNTAIN.some((n) => words.includes(n))) return 'mountain';
  return THEME[code] ?? (BY_CODE.get(code)?.zone.startsWith('Europe/') ? 'europe' : 'city');
}

// 나라 깃발 그림 글자. 예: JP → 🇯🇵
export const flagOf = (code) => String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

// 빠른 금액 단추 글자: 1천, 5만, 100만, 500
export function shortAmount(n) {
  if (n >= 10000 && n % 10000 === 0) return `${n / 10000}만`;
  if (n >= 1000 && n % 1000 === 0) return `${n / 1000}천`;
  return String(n);
}

// 시간대가 여럿인 나라: 여행 이름이나 날씨 장소에 도시가 있으면 그곳 시간, 날씨 장소의 경도로도 가까운 시간대를 고른다.
// [시간대, 표준시(시), 도시 이름...]. 첫째가 기본은 아니다(기본은 나라의 zone).
const ZONES = {
  US: [['America/Los_Angeles', -8, '로스앤젤레스', '엘에이', '샌프란시스코', '라스베이거스', '시애틀', '샌디에이고', '포틀랜드', '요세미티'],
    ['America/Denver', -7, '덴버', '옐로스톤', '솔트레이크'], ['America/Phoenix', -7, '피닉스', '그랜드캐니언', '세도나'],
    ['America/Chicago', -6, '시카고', '댈러스', '휴스턴', '뉴올리언스', '오스틴', '내슈빌'],
    ['America/New_York', -5, '뉴욕', '보스턴', '워싱턴', '올랜도', '마이애미', '필라델피아', '애틀랜타', '디트로이트'],
    ['America/Anchorage', -9, '알래스카', '앵커리지'], ['Pacific/Honolulu', -10, '하와이', '호놀룰루', '와이키키', '마우이']],
  CA: [['America/Vancouver', -8, '밴쿠버', '빅토리아', '휘슬러'], ['America/Edmonton', -7, '캘거리', '밴프', '에드먼턴', '재스퍼', '옐로나이프'],
    ['America/Winnipeg', -6, '위니펙'], ['America/Toronto', -5, '토론토', '몬트리올', '퀘벡', '오타와', '나이아가라'], ['America/Halifax', -4, '핼리팩스']],
  AU: [['Australia/Perth', 8, '퍼스'], ['Australia/Darwin', 9.5, '다윈', '울루루'], ['Australia/Adelaide', 9.5, '애들레이드'],
    ['Australia/Sydney', 10, '시드니', '캔버라'], ['Australia/Brisbane', 10, '브리즈번', '골드코스트', '케언즈', '해밀턴섬'],
    ['Australia/Melbourne', 10, '멜버른'], ['Australia/Hobart', 10, '태즈메이니아', '호바트']],
  ID: [['Asia/Jakarta', 7, '자카르타', '족자카르타', '반둥', '바탐', '빈탄'], ['Asia/Makassar', 8, '발리', '롬복', '우붓', '코모도'], ['Asia/Jayapura', 9, '파푸아']],
  RU: [['Europe/Moscow', 3, '모스크바', '상트페테르부르크'], ['Asia/Irkutsk', 8, '이르쿠츠크', '바이칼'], ['Asia/Vladivostok', 10, '블라디보스토크'],
    ['Europe/Kaliningrad', 2, '칼리닌그라드'], ['Asia/Yekaterinburg', 5, '예카테린부르크'], ['Asia/Novosibirsk', 7, '노보시비르스크'], ['Asia/Kamchatka', 12, '캄차카']],
  MX: [['America/Mexico_City', -6, '멕시코시티', '과나후아토'], ['America/Cancun', -5, '칸쿤', '툴룸', '플라야델카르멘'], ['America/Tijuana', -8, '티후아나']],
  BR: [['America/Sao_Paulo', -3, '리우데자네이루', '상파울루', '이구아수'], ['America/Manaus', -4, '마나우스', '아마존']],
  ES: [['Europe/Madrid', 1, '마드리드'], ['Atlantic/Canary', 0, '카나리아', '테네리페']],
  PT: [['Europe/Lisbon', 0, '리스본'], ['Atlantic/Azores', -1, '아조레스']],
  EC: [['America/Guayaquil', -5, '키토'], ['Pacific/Galapagos', -6, '갈라파고스']],
  CL: [['America/Santiago', -4, '산티아고'], ['Pacific/Easter', -6, '이스터섬']],
};

// 이 여행의 시간대. 나라를 정하지 않았으면 일본으로 본다.
export function zoneOf(trip) {
  const country = countryOf(trip);
  const list = ZONES[country.code];
  if (!list) return country.zone;
  const words = `${trip?.title ?? ''} ${trip?.spot?.name ?? ''}`.toLowerCase();
  const named = list.find(([, , ...names]) => names.some((n) => words.includes(n.toLowerCase())));
  if (named) return named[0];
  const lon = trip?.spot?.lon;
  if (!Number.isFinite(lon)) return country.zone;
  // 경도 15도가 1시간. 같은 거리면 앞의 것.
  return list.reduce((best, z) => (Math.abs(z[1] - lon / 15) < Math.abs(best[1] - lon / 15) ? z : best))[0];
}

// 빠른 금액을 손으로 정하지 않은 나라: 대략 1만·5만·10만·50만 원이 되는, 1·2·5로 시작하는 금액.
// rate는 1단위당 원. 환율을 아직 모르면 100단위 돈은 천 단위, 나머지는 십 단위로 보인다.
export function quickAmounts(country, rate) {
  if (country.quick) return country.quick;
  if (!needsMoney(country)) return [];
  if (!(rate > 0)) return country.per === 100 ? [1000, 5000, 10000, 50000] : [10, 50, 100, 500];
  const nice = (x) => {
    const p = 10 ** Math.floor(Math.log10(x));
    return [1, 2, 5, 10].map((m) => m * p).reduce((a, b) => (Math.abs(Math.log(b / x)) < Math.abs(Math.log(a / x)) ? b : a));
  };
  // 앞의 금액과 같아지면 다음 1·2·5 금액으로 올려 늘 네 개가 되게 한다.
  const up = (n) => { const p = 10 ** Math.floor(Math.log10(n)); const m = n / p; return (m < 2 ? 2 : m < 5 ? 5 : 10) * p; };
  const out = [];
  for (const won of [10000, 50000, 100000, 500000]) {
    let n = Math.max(1, nice(won / rate));
    while (out.length && n <= out.at(-1)) n = up(n);
    out.push(n);
  }
  return out;
}
