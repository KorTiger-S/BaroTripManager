import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeItem, normalizeTrip, sortItems } from '../js/trip.js';
import { applyPatch, describeChange, diffTree, fromTree, invertPatch, toTree } from '../js/tree.js';
import { SEED } from '../js/seed.js';

const seed = () => normalizeTrip(SEED);
const edit = (trip, fn) => { const next = structuredClone(trip); fn(next); return next; };
const item = (time, title, kind) => normalizeItem({ time, title, kind });

test('트리로 바꿨다가 되돌려도 같은 일정이다', () => {
  const trip = seed();
  assert.deepEqual(fromTree(toTree(trip)), trip);
  assert.deepEqual(fromTree(JSON.parse(JSON.stringify(toTree(trip)))), trip);
});

test('한 칸을 고치면 그 칸만 보낸다', () => {
  const trip = seed();
  const tree = toTree(trip);
  const patch = diffTree(tree, toTree(edit(trip, (t) => { t.days[0].items[1].note = '새 메모'; }), tree));
  assert.deepEqual(patch, { [`days/${trip.days[0].id}/items/${trip.days[0].items[1].id}/note`]: '새 메모' });
  assert.deepEqual(diffTree(tree, toTree(trip, tree)), {});
});

test('중간에 추가하거나 순서를 바꿔도 다른 항목은 건드리지 않는다', () => {
  const trip = seed();
  const tree = toTree(trip);
  const added = edit(trip, (t) => { t.days[0].items = sortItems([...t.days[0].items, item('16:00', '간식')]); });
  assert.equal(Object.keys(diffTree(tree, toTree(added, tree))).length, 1);
  const moved = edit(trip, (t) => { t.days[0].items[3].time = '12:00'; t.days[0].items = sortItems(t.days[0].items); });
  const after = toTree(moved, tree);
  assert.deepEqual(fromTree(applyPatch(tree, diffTree(tree, after))), moved);
});

test('패치와 되돌리기', () => {
  const trip = seed();
  const tree = toTree(trip);
  const next = edit(trip, (t) => { t.days[1].items.splice(0, 2); t.todos = []; t.spot = null; t.title = '바뀜'; t.days.pop(); });
  const patch = diffTree(tree, toTree(next, tree));
  const after = applyPatch(tree, patch);
  assert.deepEqual(fromTree(after), next);
  assert.deepEqual(fromTree(applyPatch(after, invertPatch(tree, patch))), trip);
});

test('두 사람이 동시에 고쳐도 서로 다른 수정은 모두 남고, 순서와 상관없이 같은 결과가 된다', () => {
  const trip = seed();
  const tree = toTree(trip);
  const [a, b] = [
    edit(trip, (t) => { t.days[0].items[1].note = 'A 메모'; t.days[0].items = sortItems([...t.days[0].items, item('16:00', 'A 추가')]); }),
    edit(trip, (t) => { t.days[0].items[1].time = '14:20'; t.days[0].items = sortItems([...t.days[0].items, item('16:00', 'B 추가')]); }),
  ].map((t) => diffTree(tree, toTree(t, tree)));
  const ab = fromTree(applyPatch(applyPatch(tree, a), b));
  assert.deepEqual(ab, fromTree(applyPatch(applyPatch(tree, b), a)));
  const airport = ab.days[0].items.find((i) => i.title === '나하공항 도착');
  assert.deepEqual([airport.note, airport.time], ['A 메모', '14:20']);
  assert.equal(ab.days[0].items.filter((i) => / 추가$/.test(i.title)).length, 2);
});

test('한 사람이 지운 항목을 다른 사람이 고쳐도 빈 일정이 생기지 않는다', () => {
  const trip = seed();
  const tree = toTree(trip);
  const gone = diffTree(tree, toTree(edit(trip, (t) => { t.days[0].items.splice(1, 1); }), tree));
  const note = diffTree(tree, toTree(edit(trip, (t) => { t.days[0].items[1].note = '늦은 수정'; }), tree));
  const result = fromTree(applyPatch(applyPatch(tree, gone), note));
  assert.equal(result.days[0].items.length, trip.days[0].items.length - 1);
  const dayGone = diffTree(tree, toTree(edit(trip, (t) => { t.days.pop(); }), tree));
  const inDay = diffTree(tree, toTree(edit(trip, (t) => { t.days[2].items[0].note = 'x'; }), tree));
  assert.equal(fromTree(applyPatch(applyPatch(tree, dayGone), inDay)).days.length, 2);
});

test('위험한 경로는 무시한다', () => {
  applyPatch({}, { '__proto__/polluted': 1, 'a/constructor/prototype/polluted': 1 });
  assert.equal({}.polluted, undefined);
});

test('변경 설명', () => {
  const trip = seed();
  const of = (fn) => describeChange(trip, edit(trip, fn));
  assert.equal(of((t) => { t.days[0].items[1].done = true; }), '완료: 나하공항 도착');
  assert.equal(of((t) => { t.days[0].items[1].note = 'x'; }), '1일차 일정 수정: 나하공항 도착');
  assert.equal(of((t) => { t.days[1].items.push(item('20:00', '야식')); }), '2일차 일정 추가: 야식');
  assert.equal(of((t) => { t.days[1].items.push(item('', '슈리성', 'idea')); }), '2일차 할 만한 것 추가: 슈리성');
  assert.equal(of((t) => { t.todos.shift(); }), '할 일 삭제: 국제운전면허증 준비');
  assert.match(of((t) => { t.days[0].items = []; }), /^1일차 일정 삭제: .+ 외 3건$/);
});

test('고른 위치가 없는 일정은 좌표 칸을 만들지 않고, 지우면 칸도 지운다', () => {
  const trip = normalizeTrip(SEED);
  const tree = toTree(trip);
  assert.ok(!JSON.stringify(tree).includes('coords'));
  const next = structuredClone(trip);
  next.days[0].items[0].coords = '26.200000,127.600000';
  const patch = diffTree(tree, toTree(next, tree));
  assert.deepEqual(Object.values(patch), ['26.200000,127.600000']);
  const moved = applyPatch(tree, patch);
  assert.equal(fromTree(moved).days[0].items[0].coords, '26.200000,127.600000');
  assert.deepEqual(Object.values(diffTree(moved, toTree(trip, moved))), [null]);
});

test('참고 그림 번호는 있을 때만 저장하고, 다른 칸을 고쳐도 남는다', () => {
  const trip = normalizeTrip(SEED);
  const tree = toTree(trip);
  assert.ok(!JSON.stringify(tree).includes('image'));
  const { id } = trip.days[0].items[0];
  const pinned = applyPatch(tree, { [`days/${trip.days[0].id}/items/${id}/image`]: 'map-1' });
  const shown = fromTree(pinned);
  assert.equal(shown.days[0].items[0].image, 'map-1');
  shown.days[0].items[0].note = '새 메모';
  assert.deepEqual(Object.values(diffTree(pinned, toTree(shown, pinned))), ['새 메모']);
  assert.equal(normalizeItem({ title: 'a', image: '../log' }).image, '');
});
