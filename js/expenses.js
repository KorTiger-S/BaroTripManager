// 여행 경비와 정산. 지출은 일정과 함께 저장되어 일행에게 바로 보인다.
// 돈은 적은 통화 그대로 두고, 적을 때의 환율(1단위당 원)을 함께 둔다. 그래야 기기마다 받은 환율이 달라도
// 모두에게 같은 합계와 정산이 나온다.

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
      amount: Number.isFinite(e?.amount) && e.amount >= 0 ? Math.min(e.amount, 1e12) : NaN,
      cur: typeof e?.cur === 'string' && /^[A-Z]{3}$/.test(e.cur) ? e.cur : 'KRW',
      rate: Number.isFinite(e?.rate) && e.rate > 0 ? e.rate : 1,
      payer: typeof e?.payer === 'string' ? e.payer : '',
      split: [...new Set((Array.isArray(e?.split) ? e.split : []).filter((id) => typeof id === 'string'))],
      cat: Object.hasOwn(CATS, e?.cat) ? e.cat : 'etc',
    }))
    .filter((e) => e.title && Number.isFinite(e.amount))
    .slice(0, MAX_EXPENSES);
}

export const wonOf = (e) => Math.round(e.amount * (e.cur === 'KRW' ? 1 : e.rate));

// 나눌 사람: 목록에 있는 사람만. 아무도 없으면 모두가 나눈다.
function sharers(e, ids) {
  const picked = e.split.filter((id) => ids.has(id));
  return picked.length ? picked : [...ids];
}

// { total, byCat, people: [{ id, name, paid, share, balance }], transfers: [{ from, to, amount }], unknown }
// balance가 +면 받을 돈, -면 낼 돈(원). 낸 사람이 목록에 없는 지출(unknown 원)은 합계에만 넣고 정산에서는 뺀다.
export function settle(people, expenses) {
  const ids = new Set(people.map((p) => p.id));
  const paid = new Map(people.map((p) => [p.id, 0]));
  const share = new Map(people.map((p) => [p.id, 0]));
  const byCat = {};
  let total = 0;
  let unknown = 0;
  for (const e of expenses) {
    const won = wonOf(e);
    total += won;
    byCat[e.cat] = (byCat[e.cat] ?? 0) + won;
    if (!paid.has(e.payer)) {
      unknown += won;
      continue;
    }
    paid.set(e.payer, paid.get(e.payer) + won);
    const who = sharers(e, ids);
    // 나누어떨어지지 않는 원은 앞사람부터 1원씩 더 낸다. 그래야 합이 정확히 맞는다.
    const each = Math.floor(won / who.length);
    let rest = won - each * who.length;
    for (const id of who) {
      share.set(id, share.get(id) + each + (rest > 0 ? 1 : 0));
      rest -= 1;
    }
  }
  const rows = people.map((p) => ({ id: p.id, name: p.name, paid: paid.get(p.id), share: share.get(p.id) }));
  for (const r of rows) r.balance = r.paid - r.share;
  return { total, byCat, people: rows, transfers: transfers(rows), unknown };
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
