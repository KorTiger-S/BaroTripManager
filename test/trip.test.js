import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, decodeTrip, diffDays, encodeTrip, isDate, nextItem, normalizeTrip, nowIn, resizeDays, sameTrip, sortItems, weekday,
} from '../js/trip.js';
import { SEED } from '../js/seed.js';
import { parseForecast } from '../js/weather.js';

const seed = () => normalizeTrip(SEED);

test('기본 일정: 날짜와 요일이 맞고 정렬로 순서가 바뀌지 않는다', () => {
  const trip = seed();
  assert.deepEqual(trip.days.map((_, i) => weekday(addDays(trip.start, i))), ['월', '화', '수']);
  trip.days.forEach((d, i) => assert.deepEqual(d.items.map((x) => x.title), SEED.days[i].items.map((x) => x.title)));
  trip.days.forEach((d, i) => d.items.forEach((x, j) => assert.equal(x.url, SEED.days[i].items[j].url ?? '')));
});

test('공유 링크로 보냈다가 되돌려도 내용이 같다', async () => {
  const trip = seed();
  trip.days[0].items[0].done = true;
  trip.todos[1].done = true;
  const code = await encodeTrip(trip);
  assert.match(code, /^[\w-]+$/);
  assert.ok(sameTrip(trip, await decodeTrip(code)));
});

test('깨진 공유 링크와 잘못된 파일은 거부한다', async () => {
  await assert.rejects(decodeTrip('not-a-trip'));
  for (const bad of [null, [], {}, { start: '2026-13-01', days: [{}] }, { start: '2027-03-01', days: [] }]) {
    assert.throws(() => normalizeTrip(bad));
  }
});

test('외부에서 온 위험한 주소와 알 수 없는 값은 버린다', () => {
  const trip = normalizeTrip({
    start: '2027-03-01',
    days: [null, { items: [null, { title: 'x', url: 'javascript:alert(1)', kind: 'constructor', time: '25:00', id: '"><b>' }] }],
    todos: [null, { text: '  ' }, { text: 'ok' }],
  });
  const item = trip.days[1].items[1];
  assert.equal(item.url, '');
  assert.equal(item.kind, 'free');
  assert.equal(item.time, '');
  assert.match(item.id, /^[\w-]+$/);
  assert.deepEqual(trip.todos.map((t) => t.text), ['ok']);
});

test('시간 없는 항목은 앞 항목을 따라간다', () => {
  const items = [{ time: '17:00', t: 'a' }, { time: '', t: 'b' }, { time: '09:00', t: 'c' }];
  assert.deepEqual(sortItems(items).map((i) => i.t), ['c', 'a', 'b']);
});

test('날짜 수를 바꾸면 앞의 일정은 남는다', () => {
  const { days } = seed();
  assert.equal(resizeDays(days, 7).length, 7);
  assert.equal(resizeDays(days, 7)[2], days[2]);
  assert.equal(resizeDays(days, 2).length, 2);
  assert.equal(resizeDays(days, NaN).length, 1);
});

test('다음 일정과 현지 시각', () => {
  const items = [{ time: '09:00' }, { time: '' }, { time: '12:00', done: true }, { time: '13:00' }];
  assert.equal(nextItem(items, '10:00').time, '13:00');
  assert.equal(nextItem(items, '13:01'), null);
  assert.deepEqual(nowIn('Asia/Tokyo', new Date('2027-03-02T15:05:00Z')), { date: '2027-03-03', time: '00:05' });
  assert.equal(diffDays('2027-02-25', '2027-03-01'), 4);
  assert.equal(isDate('2026-02-30'), false);
});

test('예보를 날짜별로 바꾼다', () => {
  const f = parseForecast({
    time: ['2027-03-01'], weather_code: [61], temperature_2m_max: [23.4], temperature_2m_min: [20.6],
    precipitation_sum: [10], precipitation_probability_max: [80],
  });
  assert.deepEqual(f['2027-03-01'], { label: '비', max: 23.4, min: 20.6, rain: 10, chance: 80 });
});
