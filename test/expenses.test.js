import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digitsOf, normalizeExpenses, normalizePeople, settle } from '../js/expenses.js';

const people = normalizePeople([{ id: 'a', name: '철수' }, { id: 'b', name: '영희' }, { id: 'c', name: '민수' }]);
const ex = (o) => normalizeExpenses([{ id: o.id ?? 'x', title: '지출', amount: 0, payer: 'a', split: [], cat: 'food', ...o }])[0];

test('현지 통화 그대로 똑같이 나누고 가장 적게 보낸다', () => {
  const r = settle(people, [ex({ id: '1', amount: 3000, payer: 'a' }), ex({ id: '2', amount: 600, payer: 'b', split: ['a', 'b'] })]);
  assert.equal(r.total, 3600);
  assert.deepEqual(r.people.map((p) => [p.name, p.paid, p.share, p.balance]), [
    ['철수', 3000, 1300, 1700], ['영희', 600, 1300, -700], ['민수', 0, 1000, -1000],
  ]);
  assert.deepEqual(r.transfers, [{ from: 'c', to: 'a', amount: 1000 }, { from: 'b', to: 'a', amount: 700 }]);
});

test('나누어떨어지지 않아도 합이 맞는다', () => {
  const r = settle(people, [ex({ amount: 10000, payer: 'a' })]);
  assert.equal(r.people.reduce((s, p) => s + p.share, 0), 10000);
  assert.equal(r.people.reduce((s, p) => s + p.balance, 0), 0);
  assert.equal(r.transfers.reduce((s, t) => s + t.amount, 0), 6666);
});

test('센트가 있는 돈은 소수 둘째 자리까지 나눈다', () => {
  assert.equal(digitsOf('USD'), 2);
  assert.equal(digitsOf('JPY'), 0);
  const r = settle(people, [ex({ amount: 10, payer: 'a' })], 2);
  assert.deepEqual(r.people.map((p) => p.share), [3.34, 3.33, 3.33]);
  assert.deepEqual(r.transfers, [{ from: 'b', to: 'a', amount: 3.33 }, { from: 'c', to: 'a', amount: 3.33 }]);
  assert.equal(normalizeExpenses([{ title: 'x', amount: 1.239 }])[0].amount, 1.24);
});

test('목록에서 빠진 사람', () => {
  // 나눌 사람이 빠지면 남은 사람끼리, 낸 사람이 빠지면 정산에서 뺀다.
  const r = settle(people, [ex({ id: '1', amount: 9000, payer: 'a', split: ['a', 'gone'] }), ex({ id: '2', amount: 5000, payer: 'gone' })]);
  assert.equal(r.people[0].share, 9000);
  assert.equal(r.unknown, 5000);
  assert.equal(r.total, 14000);
  assert.deepEqual(r.transfers, []);
});

test('카테고리별 합계와 잘못된 값 거르기', () => {
  const list = normalizeExpenses([
    { title: '라멘', amount: 1000, cat: 'food' }, { title: '', amount: 1 }, { title: '이상한 금액', amount: -5 },
    { title: '버스', amount: 2000, cat: 'nope', rate: 9 },
  ]);
  assert.deepEqual(list.map((e) => [e.title, e.cat, 'rate' in e]), [['라멘', 'food', false], ['버스', 'etc', false]]);
  assert.deepEqual(settle([], list).byCat, { food: 1000, etc: 2000 });
  assert.deepEqual(normalizePeople([{ name: '  ' }, { id: 'a', name: '가' }, { id: 'a', name: '중복' }]).map((p) => p.name), ['가']);
});

test('일정 트리로 바꿨다가 되돌려도 경비가 그대로다', async () => {
  const { normalizeTrip } = await import('../js/trip.js');
  const { toTree, fromTree, describeChange } = await import('../js/tree.js');
  const trip = normalizeTrip({
    start: '2027-03-01', days: [{}], todos: [],
    people: [{ id: 'a', name: '철수' }, { id: 'b', name: '영희' }],
    expenses: [{ id: 'e1', date: '2027-03-01', title: '라멘', amount: 3200, payer: 'a', split: ['a', 'b'], cat: 'food' }],
  });
  const tree = toTree(trip);
  assert.deepEqual(tree.expenses.e1.split, { a: true, b: true });
  const back = fromTree(JSON.parse(JSON.stringify(tree)));
  assert.deepEqual(back.expenses, trip.expenses);
  assert.deepEqual(back.people, trip.people);
  const next = structuredClone(trip);
  next.expenses.push({ ...next.expenses[0], id: 'e2', title: '택시' });
  assert.equal(describeChange(trip, next), '경비 추가: 택시');
});
