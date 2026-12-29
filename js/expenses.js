// 여행 경비와 정산. 지출은 일정과 함께 저장되어 일행에게 바로 보인다.
// 환율은 따지지 않고 여행하는 나라의 돈(현지 통화)으로 적고 그대로 나눈다. 기록은 로그인한 멤버만 한다.

export const CATS = { food: '식비', move: '교통', stay: '숙소', see: '관광', shop: '쇼핑', etc: '기타' };
export const MAX_PEOPLE = 20;
const MAX_EXPENSES = 500;

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const keepId = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : crypto.randomUUID());
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function normalizePeople(raw) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : [])
    .map((p) => ({ id: keepId(p?.id), name: text(p?.name, 20) }))
    .filter((p) => p.name && !seen.has(p.id) && seen.add(p.id))
    .slice(0, MAX_PEOPLE);
}

// 낸 사람이나 나눌 사람이 목록에서 빠진 지출도 버리지 않는다(정산에서는 남은 사람끼리 나눈다).
export function normalizeExpenses(raw) {
  return (Array.isArray(raw) ? raw : [])
    .map((e) => ({
      id: keepId(e?.id),
      date: isDate(e?.date) ? e.date : '',
      title: text(e?.title, 80),
      amount: Number.isFinite(e?.amount) && e.amount >= 0 ? Math.round(Math.min(e.amount, 1e12) * 100) / 100 : NaN,
      payer: typeof e?.payer === 'string' ? e.payer : '',
      split: [...new Set((Array.isArray(e?.split) ? e.split : []).filter((id) => typeof id === 'string'))],
      cat: Object.hasOwn(CATS, e?.cat) ? e.cat : 'etc',
    }))
    .filter((e) => e.title && Number.isFinite(e.amount))
    .slice(0, MAX_EXPENSES);
}

// 보통 소수 없이 쓰는 돈. 나머지는 소수 둘째 자리(센트 등)까지 나눈다.
const WHOLE = new Set(['KRW', 'JPY', 'VND', 'IDR', 'TWD']);
export const digitsOf = (currency) => (WHOLE.has(currency) ? 0 : 2);

// 나눌 사람: 목록에 있는 사람만. 아무도 없으면 모두가 나눈다.
function sharers(e, ids) {
  const picked = e.split.filter((id) => ids.has(id));
  return picked.length ? picked : [...ids];
}

// { total, byCat, people: [{ id, name, paid, share, balance }], transfers: [{ from, to, amount }], unknown }
// 금액은 현지 통화. 셈은 가장 작은 단위(원·엔, 센트)의 정수로 해서 합이 정확히 맞는다.
// balance가 +면 받을 돈, -면 낼 돈. 낸 사람이 목록에 없는 지출(unknown)은 합계에만 넣고 정산에서는 뺀다.
export function settle(people, expenses, digits = 0) {
  const scale = 10 ** digits;
  const units = (n) => Math.round(n * scale);
  const back = (n) => n / scale;
  const ids = new Set(people.map((p) => p.id));
  const paid = new Map(people.map((p) => [p.id, 0]));
  const share = new Map(people.map((p) => [p.id, 0]));
  const byCat = {};
  let total = 0;
  let unknown = 0;
  for (const e of expenses) {
    const amount = units(e.amount);
    total += amount;
    byCat[e.cat] = (byCat[e.cat] ?? 0) + amount;
    if (!paid.has(e.payer)) {
      unknown += amount;
      continue;
    }
    paid.set(e.payer, paid.get(e.payer) + amount);
    const who = sharers(e, ids);
    // 나누어떨어지지 않는 나머지는 앞사람부터 한 단위씩 더 낸다.
    const each = Math.floor(amount / who.length);
    let rest = amount - each * who.length;
    for (const id of who) {
      share.set(id, share.get(id) + each + (rest > 0 ? 1 : 0));
      rest -= 1;
    }
  }
  const rows = people.map((p) => ({ id: p.id, name: p.name, paid: paid.get(p.id), share: share.get(p.id) }));
  for (const r of rows) r.balance = r.paid - r.share;
  const moves = transfers(rows).map((t) => ({ ...t, amount: back(t.amount) }));
  for (const r of rows) { r.paid = back(r.paid); r.share = back(r.share); r.balance = back(r.balance); }
  for (const k of Object.keys(byCat)) byCat[k] = back(byCat[k]);
  return { total: back(total), byCat, people: rows, transfers: moves, unknown: back(unknown) };
}

// 받을 사람과 낼 사람을 큰 금액부터 짝지어 송금 횟수를 줄인다.
export function transfers(rows) {
  const give = rows.filter((r) => r.balance < 0).map((r) => ({ id: r.id, left: -r.balance })).sort((a, b) => b.left - a.left);
  const take = rows.filter((r) => r.balance > 0).map((r) => ({ id: r.id, left: r.balance })).sort((a, b) => b.left - a.left);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < give.length && j < take.length) {
    const amount = Math.min(give[i].left, take[j].left);
    if (amount > 0) out.push({ from: give[i].id, to: take[j].id, amount });
    give[i].left -= amount;
    take[j].left -= amount;
    if (!give[i].left) i += 1;
    if (!take[j].left) j += 1;
  }
  return out;
}
