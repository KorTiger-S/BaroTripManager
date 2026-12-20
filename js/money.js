// 엔화를 원화로 바꿔 보는 계산기. 환율은 키가 필요 없는 공개 API에서 받고, 연결이 안 되면 마지막 값을 쓴다.
const KEY = 'baro-trip:rate';
const FRESH_MS = 6 * 60 * 60 * 1000;

// 앞의 곳이 안 되면 다음 곳에서 받는다. 둘 다 1엔당 원을 돌려준다.
export const SOURCES = [
  {
    url: 'https://api.frankfurter.dev/v1/latest?base=JPY&symbols=KRW',
    read: (json) => ({ rate: json.rates?.KRW, date: json.date }),
  },
  {
    url: 'https://open.er-api.com/v6/latest/JPY',
    read: (json) => json.result === 'success' && Number.isFinite(json.time_last_update_unix) ? {
      rate: json.rates?.KRW,
      date: new Date(json.time_last_update_unix * 1000).toISOString().slice(0, 10),
    } : {},
  },
];

// '12,000', '１２０００', '1.2만' 같은 입력을 숫자로. 읽을 수 없으면 NaN.
export function parseAmount(text) {
  let s = String(text ?? '')
    .replace(/[０-９．，]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\s,¥￥円엔]/g, '');
  let unit = 1;
  if (s.endsWith('만')) { unit = 10000; s = s.slice(0, -1); }
  else if (s.endsWith('천')) { unit = 1000; s = s.slice(0, -1); }
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return NaN;
  return Number(s) * unit;
}

// 1엔당 원으로 계산해 원 단위로 반올림한다.
export const toWon = (yen, rate) => Math.round(yen * rate);

export const formatNumber = (n, digits = 0) =>
  n.toLocaleString('ko-KR', { maximumFractionDigits: digits, minimumFractionDigits: digits });

export function readRate(source, json) {
  const { rate, date } = source.read(json ?? {});
  return Number.isFinite(rate) && rate > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? { rate, date } : null;
}

function saved() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY));
    return Number.isFinite(value?.rate) ? value : null;
  } catch {
    return null;
  }
}

// { rate, date, at } 또는 null. 받아 둔 지 오래되지 않았으면 그대로 쓴다.
export async function loadRate() {
  const cached = saved();
  if (cached && Date.now() - cached.at < FRESH_MS) return cached;
  for (const source of SOURCES) {
    try {
      const res = await fetch(source.url);
      if (!res.ok) continue;
      const got = readRate(source, await res.json());
      if (!got) continue;
      const fresh = { ...got, at: Date.now() };
      try { localStorage.setItem(KEY, JSON.stringify(fresh)); } catch { /* 저장 못 해도 이번에는 쓴다 */ }
      return fresh;
    } catch { /* 다음 곳에서 받아 본다 */ }
  }
  return cached;
}

// 직접 고친 환율(100엔당 원). 없으면 null.
const MINE = 'baro-trip:rate-mine';
export function myRate() {
  try {
    const value = Number(localStorage.getItem(MINE));
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}
export function setMyRate(per100) {
  try {
    if (per100) localStorage.setItem(MINE, String(per100));
    else localStorage.removeItem(MINE);
  } catch { /* 기억하지 못할 뿐 이번 계산에는 쓴다 */ }
}

export const cachedRate = saved;
