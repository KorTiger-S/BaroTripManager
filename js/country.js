// 여행할 나라: 통화, 시간대, 이름으로 알아볼 도시. 나라를 정하지 않은 예전 일정은 일본으로 본다.
// per는 환율을 몇 단위당 원으로 보일지(엔, 동, 루피아는 100단위)이고, quick은 계산기의 빠른 금액이다.
const C = (code, name, currency, symbol, unit, zone, per, quick, cities) =>
  ({ code, name, currency, symbol, unit, zone, per, quick, cities });

export const COUNTRIES = [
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

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));
export const DEFAULT_COUNTRY = 'JP';
export const isCountry = (code) => BY_CODE.has(code);
export const countryOf = (trip) => BY_CODE.get(trip?.country) ?? BY_CODE.get(DEFAULT_COUNTRY);
// 원화 나라는 환율 계산기가 필요 없다.
export const needsMoney = (country) => country.currency !== 'KRW';

// 여행 이름에 든 도시나 나라 이름으로 나라를 짐작한다. 못 찾으면 null.
// 긴 이름부터 맞춘다. 다른 낱말 속에 흔히 들어가는 짧은 이름(예: 나라)은 목록에 넣지 않았다.
const NAMES = COUNTRIES.flatMap((c) => c.cities.map((name) => [name, c.code])).sort((a, b) => b[0].length - a[0].length);
export function guessCountry(title) {
  const words = String(title ?? '').toLowerCase();
  return NAMES.find(([name]) => words.includes(name.toLowerCase()))?.[1] ?? null;
}

// 여행 이름에 든 도시 이름. 나라 이름만 있거나 못 찾으면 null.
const COUNTRY_NAMES = new Set(COUNTRIES.map((c) => c.name));
export function guessPlace(title) {
  const words = String(title ?? '').toLowerCase();
  return NAMES.find(([n]) => !COUNTRY_NAMES.has(n) && words.includes(n.toLowerCase()))?.[0] ?? null;
}

// 여행 목록 카드의 표지 그림. 섬·바닷가 도시는 바다, 그 밖에는 나라별 그림.
const BEACH = ['오키나와', '나하', '미야코지마', '이시가키', '다낭', '나트랑', '나짱', '푸꾸옥', '무이네', '퀴논', '푸켓', '끄라비',
  '코사무이', '파타야', '후아힌', '세부', '보라카이', '보홀', '팔라완', '엘니도', '코타키나발루', '랑카위', '페낭', '발리', '롬복',
  '하이난', '싼야', '하와이', '호놀룰루', '골드코스트', '케언즈', '제주', '여수', '통영', '남해', '거제', '양양', '속초', '강릉', '니스', '아말피', '센토사', '컨딩'];
const MOUNTAIN = ['하코네', '벳푸', '유후인', '홋카이도', '삿포로', '사파', '달랏', '장가계', '장자제', '밴프', '캘거리', '인터라켄', '루체른', '지우펀', '화롄'];
const THEME = { JP: 'japan', GU: 'beach', MP: 'beach', PH: 'beach', ID: 'beach', GB: 'europe', FR: 'europe', IT: 'europe', ES: 'europe', DE: 'europe', CH: 'mountain', CA: 'mountain' };
export function coverOf(code, title) {
  const words = String(title ?? '');
  if (['도쿄', '요코하마', '오사카'].some((n) => words.includes(n))) return 'city';
  if (BEACH.some((n) => words.includes(n))) return 'beach';
  if (MOUNTAIN.some((n) => words.includes(n))) return 'mountain';
  return THEME[code] ?? 'city';
}

// 나라 깃발 그림 글자. 예: JP → 🇯🇵
export const flagOf = (code) => String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

// 빠른 금액 단추 글자: 1천, 5만, 100만, 500
export function shortAmount(n) {
  if (n >= 10000 && n % 10000 === 0) return `${n / 10000}만`;
  if (n >= 1000 && n % 1000 === 0) return `${n / 1000}천`;
  return String(n);
}
