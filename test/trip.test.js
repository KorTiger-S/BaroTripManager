import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, decodeTrip, diffDays, directionsUrl, encodeTrip, isDate, mapEmbedUrl, nextItem, normalizeTrip, nowIn, resizeDays,
  routeStops, sameTrip, sortItems, weekday,
} from '../js/trip.js';
import { PLACES, SEED, upgradeSaved } from '../js/seed.js';
import { eventStops, fitView, groupPins, numberText, parseCoords, project, unproject } from '../js/geo.js';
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

test('하루 경로: 비행기와 도보 구간은 빼고 이어진 같은 장소는 합친다', () => {
  const stops = seed().days.map((d) => routeStops(d.items));
  assert.deepEqual(stops[0], ['那覇空港 国際線ターミナル', 'マリオレンタカー 那覇空港店', '那覇 国際通り']);
  assert.deepEqual(stops[1], ['沖縄美ら海水族館', '美浜アメリカンビレッジ']);
  assert.deepEqual(routeStops([{ place: 'a', route: true }, { place: 'b', route: false }, { place: 'a', route: true }]), ['a']);
});

test('지도 주소', () => {
  const embed = new URL(mapEmbedUrl(['A&B', 'C', 'D'], 9)).searchParams;
  assert.deepEqual([embed.get('saddr'), embed.get('daddr'), embed.get('z')], ['A&B', 'C to:D', '9']);
  assert.equal(new URL(mapEmbedUrl(['A'], 0)).searchParams.get('q'), 'A');
  const dir = new URL(directionsUrl(['A', 'B', 'C', 'D'])).searchParams;
  assert.deepEqual([dir.get('origin'), dir.get('waypoints'), dir.get('destination')], ['A', 'B|C', 'D']);
});

test('예전에 저장한 일정에 장소와 경로를 한 번만 채운다', () => {
  const old = structuredClone(SEED);
  for (const d of old.days) {
    delete d.zoom;
    for (const i of d.items) { delete i.route; if (i.title.startsWith('렌트카')) delete i.place; }
  }
  old.days[0].items.push({ title: '내가 넣은 곳', place: 'X' });
  const trip = normalizeTrip(upgradeSaved(old));
  assert.deepEqual(routeStops(trip.days[0].items), ['那覇空港 国際線ターミナル', 'マリオレンタカー 那覇空港店', '那覇 国際通り', 'X']);
  assert.equal(trip.days[1].zoom, 9);
  trip.days[0].items[2].place = '';
  assert.equal(normalizeTrip(upgradeSaved(structuredClone(trip))).days[0].items[2].place, '');
});

test('시간별 번호: 나하공항부터 1번이고 먼 인천공항은 뺀다', () => {
  const stops = seed().days.map((d) => eventStops(d.items, (p) => PLACES[p]));
  assert.deepEqual(stops[0].map((s) => [s.n, s.item.title]), [[1, '나하공항 도착'], [2, '렌트카 픽업'], [3, '저녁 식사']]);
  assert.ok(stops.flat().every((s) => s.at), '예시 일정의 장소는 모두 좌표가 있어야 한다');
  assert.deepEqual(eventStops([{ place: 'a' }, { place: '' }, { place: 'b' }], () => undefined).map((s) => s.n), [1, 2]);
});

test('지도 투영과 화면 맞춤', () => {
  const back = unproject(project([26.2, 127.6], 13), 13);
  assert.ok(Math.abs(back[0] - 26.2) < 1e-9 && Math.abs(back[1] - 127.6) < 1e-9);
  const pad = { top: 70, right: 36, bottom: 56, left: 36 };
  const { pins } = fitView([[26.2064, 127.6511], [26.18, 127.6552], [26.2152, 127.6855]], 358, 420, pad);
  for (const p of pins) assert.ok(p.x >= 36 && p.x <= 322 && p.y >= 70 && p.y <= 364, JSON.stringify(p));
  assert.deepEqual(groupPins([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 60, y: 0 }]).map((g) => g.pins.length), [2, 1]);
  assert.equal(numberText([3, 4, 5, 10]), '3~5, 10');
  assert.deepEqual(parseCoords(' 26.2064,127.6511 '), [26.2064, 127.6511]);
  assert.equal(parseCoords('那覇空港'), null);
});

test('경로 정보가 없는 예전 공유 링크도 열린다', async () => {
  const old = [1, 'T', '2027-03-01', 0, [['d', '', [['09:00', 'a', '', 'see', 'P', '', 0]]]], []];
  const stream = new Blob([JSON.stringify(old)]).stream().pipeThrough(new CompressionStream('deflate'));
  const code = Buffer.from(await new Response(stream).arrayBuffer()).toString('base64url');
  const trip = await decodeTrip(code);
  assert.deepEqual([trip.days[0].zoom, trip.days[0].items[0].route], [0, true]);
});
