import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED } from '../js/seed.js';
import { normalizeTrip } from '../js/trip.js';
import { daySummary, filterBoard, fromPublic, hotScore, normalizeBoard, normalizePlan, toPublic } from '../js/publish.js';

const trip = normalizeTrip({
  ...SEED,
  country: 'JP',
  people: [{ id: 'a', name: '민지' }, { id: 'b', name: '서준' }],
  expenses: [
    { id: 'e1', title: '라멘', amount: 3200, payer: 'a', split: ['a', 'b'], cat: 'food' },
    { id: 'e2', title: '렌터카', amount: 20000, payer: 'b', split: ['a', 'b'], cat: 'move' },
  ],
  todos: [{ text: '여권 챙기기' }],
});

test('공개 사본에는 메모·링크·할 일·사람 이름·지출 내역이 없다', () => {
  const { info, plan } = toPublic(trip, { uid: 'u1', nick: '곰돌이', themes: ['car', 'nope'], withCost: true, now: 5 });
  const all = JSON.stringify({ info, plan });
  for (const secret of ['ETC 카드', 'churaumi.okinawa', '여권 챙기기', '민지', '서준', '라멘', '둘러보기용 예시']) {
    assert.ok(!all.includes(secret), secret);
  }
  assert.deepEqual(info.themes, { car: true });
  assert.deepEqual(info.cost, { currency: 'JPY', total: 23200, byCat: { food: 3200, move: 20000 }, heads: 2 });
  assert.equal(info.days, 3);
  assert.equal(info.city, '나하');
  assert.equal(info.month, '2027-03');
  assert.equal(plan[0].items[0].title, '인천공항 출발');
  assert.ok(!('note' in plan[0].items[2]));
});

test('경비는 고를 때만 공개한다', () => {
  assert.ok(!('cost' in toPublic(trip, { uid: 'u1', nick: 'x' }).info));
});

test('하루 요약', () => {
  assert.equal(daySummary(trip.days[1]), '북부와 중부: 츄라우미 수족관 · 돌고래쇼 · 점심 식사 외 1곳');
  assert.equal(daySummary({ title: '', items: [] }), '자유 일정');
});

test('공개 일정을 내 새 여행으로 가져온다', () => {
  const { info, plan } = toPublic(trip, { uid: 'u1', nick: '곰', now: 1 });
  const [entry] = normalizeBoard({ ['p'.repeat(24)]: { info, likes: 3 } });
  const mine = normalizeTrip(fromPublic(entry, normalizePlan(plan), { title: '', start: '2027-05-01' }));
  assert.equal(mine.title, trip.title);
  assert.equal(mine.start, '2027-05-01');
  assert.equal(mine.days.length, 3);
  assert.equal(mine.days[0].items.length, trip.days[0].items.length);
  assert.equal(mine.todos.length, 0);
  assert.equal(mine.expenses.length, 0);
  assert.equal(entry.likes, 3);
});

test('이상한 값은 걸러 낸다', () => {
  const list = normalizeBoard({ short: { info: { title: 'x' } }, ['q'.repeat(24)]: { info: { title: 'ok', country: 'ZZ', days: 999, themes: { food: true, bad: true } } } });
  assert.equal(list.length, 1);
  assert.equal(list[0].country, 'JP');
  assert.equal(list[0].days, 60);
  assert.deepEqual(list[0].themes, ['food']);
});

test('거르기와 인기 점수', () => {
  const base = { summary: [], themes: [], likes: 0, saves: 0, at: 0, city: '', title: '' };
  const list = [{ ...base, title: '제주 맛집', country: 'KR', themes: ['food'] }, { ...base, title: '오사카', country: 'JP', city: '오사카' }];
  assert.equal(filterBoard(list, { where: 'home' }).length, 1);
  assert.equal(filterBoard(list, { theme: 'food' })[0].title, '제주 맛집');
  assert.equal(filterBoard(list, { query: '일본' })[0].title, '오사카');
  const day = 86400000;
  assert.ok(hotScore({ likes: 5, saves: 0, at: 10 * day }, 10 * day) > hotScore({ likes: 5, saves: 0, at: 0 }, 10 * day));
});
