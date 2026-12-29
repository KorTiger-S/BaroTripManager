import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrange, cleanList, countdown, newRoomId, summary } from '../js/library.js';
import { ROOM_ID } from '../js/sync.js';

const id = (n) => `room${String(n).padStart(20, '0')}`;
const entry = (n, start, days = 3, at = n) => ({ id: id(n), title: `여행 ${n}`, start, days, at });

test('목록: 이상한 항목과 겹치는 항목은 버린다', () => {
  const list = cleanList([
    entry(1, '2027-03-01'),
    entry(1, '2027-04-01'),
    { ...entry(2, '2027-03-01'), id: 'short' },
    { ...entry(3, '2027-02-30') },
    { ...entry(4, '2027-03-01'), days: 0 },
    { ...entry(5, '2027-03-01'), title: 5 },
    null,
    { ...entry(6, '2027-05-01'), extra: 'x' },
  ]);
  assert.deepEqual(list.map((t) => t.id), [id(1), id(6)]);
  assert.equal(list[0].start, '2027-03-01');
  assert.equal('extra' in list[1], false);
  assert.equal(list[1].country, null);
  const [kept] = cleanList([{ ...entry(7, '2027-05-01'), country: 'GU', place: '투몬', todo: [2, 6] }]);
  assert.deepEqual([kept.country, kept.place, kept.todo], ['GU', '투몬', [2, 6]]);
  assert.equal(cleanList([{ ...entry(8, '2027-05-01'), country: 'gu1', todo: [1] }])[0].todo, null);
  assert.deepEqual(cleanList('x'), []);
});

test('목록 순서: 다가오는 여행은 가까운 날짜부터, 다녀온 여행은 최근 것부터', () => {
  const { coming, past } = arrange([
    entry(1, '2026-10-01'),
    entry(2, '2027-05-01'),
    entry(3, '2026-12-27', 3),
    entry(4, '2027-03-01'),
    entry(5, '2026-12-01'),
  ], '2026-12-28');
  assert.deepEqual(coming.map((t) => t.id), [id(3), id(4), id(2)]);
  assert.deepEqual(past.map((t) => t.id), [id(5), id(1)]);
});

test('남은 날 표시', () => {
  assert.equal(countdown('2027-01-01', 3, '2026-12-28'), 'D-4');
  assert.equal(countdown('2026-12-27', 3, '2026-12-28'), '2일차');
  assert.equal(countdown('2026-12-20', 3, '2026-12-28'), '다녀옴');
});

test('새 공유 일정 번호는 링크 형식에 맞고 매번 다르다', () => {
  const a = newRoomId();
  assert.match(a, ROOM_ID);
  assert.equal(a.length, 24);
  assert.notEqual(a, newRoomId());
  assert.deepEqual(summary(a, { title: 'T', start: '2027-01-01', days: [{}, {}], todos: [{ done: true }, { done: false }], country: 'JP', spot: { name: '나하' } }, 5),
    { id: a, title: 'T', start: '2027-01-01', days: 2, at: 5, country: 'JP', place: '나하', todo: [1, 2] });
  assert.deepEqual(summary(a, { title: 'T', start: '2027-01-01', days: [{}], todos: [], country: null, spot: null }, 5).todo, [0, 0]);
});

test('계정 목록 합치기: 새로 연 것은 올리고, 다른 기기에서 뺀 것은 뺀다', async () => {
  const { mergeLists } = await import('../js/library.js');
  const e = (n, at) => ({ id: id(n), title: `여행 ${n}`, start: '2027-03-01', days: 3, at });
  const local = [e(1, 50), e(2, 10), e(3, 5)];
  const cloud = [e(1, 40), e(2, 20), e(4, 30)];
  // 처음 로그인(맞춘 적 없음): 모두 합친다
  let r = mergeLists(local, cloud, []);
  assert.deepEqual(r.list.map((t) => t.id), [id(1), id(4), id(2), id(3)]);
  assert.deepEqual(r.upload.map((t) => t.id), [id(1), id(3)]); // 1은 이 기기 쪽이 더 최근, 3은 새것
  assert.equal(r.list.find((t) => t.id === id(2)).at, 20);
  // 3은 예전에 맞췄는데 계정에 없다 → 다른 기기에서 뺀 것
  r = mergeLists(local, cloud, [id(1), id(2), id(3)]);
  assert.deepEqual(r.list.map((t) => t.id).sort(), [id(1), id(2), id(4)].sort());
  assert.deepEqual(r.upload.map((t) => t.id), [id(1)]);
  assert.deepEqual(mergeLists([], [], []).list, []);
});
