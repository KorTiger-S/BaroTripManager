// 여행하는 나라의 돈을 원화로 바꿔 보는 계산기. 환율은 키가 필요 없는 공개 API에서 받고, 연결이 안 되면 마지막 값을 쓴다.
const KEY = 'baro-trip:rate';
const FRESH_MS = 6 * 60 * 60 * 1000;

// 앞의 곳이 안 되면 다음 곳에서 받는다. 둘 다 1단위당 원을 돌려준다.
// frankfurter(유럽중앙은행 기준)에 없는 통화(동, 대만 달러, 파타카 등)는 두 번째 곳에서 받는다.
export const SOURCES = [
  {
    url: (cur) => `https://api.frankfurter.dev/v1/latest?base=${cur}&symbols=KRW`,
    read: (json) => ({ rate: json.rates?.KRW, date: json.date }),
  },
  {
    url: (cur) => `https://open.er-api.com/v6/latest/${cur}`,
    read: (json) => json.result === 'success' && Number.isFinite(json.time_last_update_unix) ? {
      rate: json.rates?.KRW,
      date: new Date(json.time_last_update_unix * 1000).toISOString().slice(0, 10),
    } : {},
  },
];

// '12,000', '１２０００', '1.2만', '₫50,000동' 같은 입력을 숫자로. 앞뒤의 통화 기호와 이름은 무시한다. 읽을 수 없으면 NaN.
export function parseAmount(text) {
  let s = String(text ?? '')
    .replace(/[０-９．，－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\s,]/g, '');
  if (s.includes('-')) return NaN;
  s = s.replace(/^[^\d.]+/, '').replace(/[^\d.만천]+$/, '');
  let unit = 1;
  if (s.endsWith('만')) { unit = 10000; s = s.slice(0, -1); }
  else if (s.endsWith('천')) { unit = 1000; s = s.slice(0, -1); }
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return NaN;
  return Number(s) * unit;
}

// 1단위당 원으로 계산해 원 단위로 반올림한다.
export const toWon = (amount, rate) => Math.round(amount * rate);

export const formatNumber = (n, digits = 0) =>
  n.toLocaleString('ko-KR', { maximumFractionDigits: digits, minimumFractionDigits: digits });

export function readRate(source, json) {
  const { rate, date } = source.read(json ?? {});
  return Number.isFinite(rate) && rate > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? { rate, date } : null;
}

// 엔화는 예전부터 쓰던 저장 이름을 그대로 써서, 받아 둔 환율과 직접 적은 환율이 이어진다.
const keyOf = (base, cur) => (cur === 'JPY' ? base : `${base}:${cur}`);

function saved(cur = 'JPY') {
  try {
    const value = JSON.parse(localStorage.getItem(keyOf(KEY, cur)));
    return Number.isFinite(value?.rate) ? value : null;
  } catch {
    return null;
  }
}

// { rate, date, at } 또는 null. 받아 둔 지 오래되지 않았으면 그대로 쓴다.
export async function loadRate(cur = 'JPY') {
  const cached = saved(cur);
  if (cached && Date.now() - cached.at < FRESH_MS) return cached;
  for (const source of SOURCES) {
    try {
      const res = await fetch(source.url(cur));
      if (!res.ok) continue;
      const got = readRate(source, await res.json());
      if (!got) continue;
      const fresh = { ...got, at: Date.now() };
      try { localStorage.setItem(keyOf(KEY, cur), JSON.stringify(fresh)); } catch { /* 저장 못 해도 이번에는 쓴다 */ }
      return fresh;
    } catch { /* 다음 곳에서 받아 본다 */ }
  }
  return cached;
}

// 직접 고친 환율(나라마다 정한 단위당 원, 엔화는 100엔당). 없으면 null.
const MINE = 'baro-trip:rate-mine';
export function myRate(cur = 'JPY') {
  try {
    const value = Number(localStorage.getItem(keyOf(MINE, cur)));
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}
export function setMyRate(perUnit, cur = 'JPY') {
  try {
    if (perUnit) localStorage.setItem(keyOf(MINE, cur), String(perUnit));
    else localStorage.removeItem(keyOf(MINE, cur));
  } catch { /* 기억하지 못할 뿐 이번 계산에는 쓴다 */ }
}

export const cachedRate = saved;
