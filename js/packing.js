// 준비물 체크리스트. 짐은 사람마다 따로 싸므로 일정과 달리 이 기기에만 저장한다(여행마다 따로).
export const GROUPS = ['서류', '돈·카드', '전자기기', '옷', '세면·위생', '상비약', '기타'];
const KEY = 'baro-trip:packing:';

const uid = () => crypto.randomUUID();

// 기본 준비물. home: 국내 여행(한국)인지, beach: 바닷가 여행인지, money: 현지 돈 단위(예: 엔)
export function defaultPacking({ home = false, beach = false, money = '현지 돈', days = 3 } = {}) {
  const nights = Math.max(1, days - 1);
  const list = [
    ['서류', '여권 (남은 기간 6개월 이상)', !home],
    ['서류', '여권 사본·여권 사진', !home],
    ['서류', '신분증', home],
    ['서류', '항공권·e티켓', true],
    ['서류', '숙소 예약 확인서', true],
    ['서류', '여행자 보험 증서', !home],
    ['서류', '국제운전면허증 (렌트카 탈 때)', !home],
    ['서류', '운전면허증 (렌트카 탈 때)', home],
    ['돈·카드', `현금 (${money})`, !home],
    ['돈·카드', '해외 결제되는 카드', !home],
    ['돈·카드', '신용카드·체크카드', home],
    ['돈·카드', '동전 지갑', !home],
    ['전자기기', '휴대폰 충전기', true],
    ['전자기기', '보조배터리 (기내 반입)', true],
    ['전자기기', '멀티 어댑터(돼지코)', !home],
    ['전자기기', '유심·eSIM·로밍', !home],
    ['전자기기', '이어폰', true],
    ['전자기기', '카메라', true],
    ['옷', `갈아입을 옷 (${nights}일분)`, true],
    ['옷', '속옷·양말', true],
    ['옷', '잠옷', true],
    ['옷', '겉옷 (비행기·밤 추위)', true],
    ['옷', '편한 신발', true],
    ['옷', '수영복', beach],
    ['옷', '선글라스·모자', beach],
    ['세면·위생', '칫솔·치약', true],
    ['세면·위생', '세면도구 (샴푸·폼클렌징)', true],
    ['세면·위생', '화장품·스킨케어', true],
    ['세면·위생', '선크림', true],
    ['세면·위생', '물티슈·휴지', true],
    ['상비약', '소화제·진통제·감기약', true],
    ['상비약', '밴드·연고', true],
    ['상비약', '멀미약', true],
    ['상비약', '평소 먹는 약', true],
    ['기타', '우산', true],
    ['기타', '지퍼백·비닐봉지', true],
    ['기타', '보조가방', true],
    ['기타', '목베개 (비행기)', !home],
    ['기타', '볼펜 (입국 신고서)', !home],
  ];
  return list.filter(([, , on]) => on).map(([group, text]) => ({ id: uid(), group, text, done: false }));
}

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// 기본 준비물을 지금 목록에 더한다. 이미 있는 이름은 건너뛴다. { list, added }
export function mergeDefaults(list, defaults) {
  const fresh = defaults.filter((d) => !list.some((i) => same(i.text, d.text)));
  return { list: [...list, ...fresh], added: fresh.length };
}

export function cleanPacking(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((i) => i && typeof i.text === 'string' && i.text.trim() && typeof i.id === 'string')
    .map((i) => ({ id: i.id, text: i.text.trim().slice(0, 80), group: GROUPS.includes(i.group) ? i.group : '기타', done: Boolean(i.done) }))
    .slice(0, 300);
}

export function readPacking(id) {
  try { return cleanPacking(JSON.parse(localStorage.getItem(KEY + id))); } catch { return []; }
}

export function writePacking(id, list) {
  try {
    if (list.length) localStorage.setItem(KEY + id, JSON.stringify(list));
    else localStorage.removeItem(KEY + id);
    return true;
  } catch {
    return false;
  }
}
