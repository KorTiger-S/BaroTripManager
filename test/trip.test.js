import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, decodeTrip, diffDays, directionsUrl, encodeTrip, isDate, mapEmbedUrl, nextItem, normalizeTrip, nowIn, resizeDays,
  normalizeItem, placeUrl, routeStops, sameTrip, sortItems, weekday,
} from '../js/trip.js';
import { PLACES, SEED, upgradeSaved } from '../js/seed.js';
import {
  eventStops, fitView, groupPins, moveView, numberText, parseCoords, parseMapLink, project, toScreen, unproject,
} from '../js/geo.js';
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
  trip.days[0].items[3].coords = '26.215147,127.684745';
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

test('예전에 저장한 일정은 차로 가지 않는 곳만 경로에서 한 번 뺀다', () => {
  const trip = normalizeTrip(upgradeSaved({
    start: '2027-03-01',
    days: [{ items: [
      { time: '11:00', title: '인천', place: '인천국제공항 제1여객터미널' },
      { time: '14:00', title: '나하공항 도착', place: '那覇空港' },
      { time: '16:00', title: '내가 넣은 곳', place: 'X' },
    ] }],
  }));
  assert.deepEqual(routeStops(trip.days[0].items), ['那覇空港', 'X']);
  trip.days[0].items[0].route = true;
  assert.equal(normalizeTrip(upgradeSaved(structuredClone(trip))).days[0].items[0].route, true);
});

test('시간별 번호: 나하공항부터 1번이고 먼 인천공항은 뺀다', () => {
  const stops = seed().days.map((d) => eventStops(d.items, (i) => PLACES[i.place]));
  assert.deepEqual(stops[0].map((s) => [s.n, s.item.title]), [[1, '나하공항 도착'], [2, '렌트카 픽업'], [3, '저녁 식사']]);
  assert.ok(stops.flat().every((s) => s.at), '예시 일정의 장소는 모두 좌표가 있어야 한다');
  assert.deepEqual(eventStops([{ place: 'a' }, { place: '' }, { place: 'b' }], () => undefined).map((s) => s.n), [1, 2]);
});

test('지도 투영과 화면 맞춤', () => {
  const back = unproject(project([26.2, 127.6], 13), 13);
  assert.ok(Math.abs(back[0] - 26.2) < 1e-9 && Math.abs(back[1] - 127.6) < 1e-9);
  const pad = { top: 70, right: 36, bottom: 56, left: 36 };
  const spots = [[26.2064, 127.6511], [26.18, 127.6552], [26.2152, 127.6855]];
  const view = fitView(spots, 358, 420, pad);
  for (const p of spots.map((s) => toScreen(s, view, 358, 420))) assert.ok(p.x >= 36 && p.x <= 322 && p.y >= 70 && p.y <= 364, JSON.stringify(p));
  assert.deepEqual(groupPins([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 60, y: 0 }]).map((g) => g.pins.length), [2, 1]);
  assert.equal(numberText([3, 4, 5, 10]), '3~5, 10');
  assert.deepEqual(parseCoords(' 26.2064,127.6511 '), [26.2064, 127.6511]);
  assert.equal(parseCoords('那覇空港'), null);
});

test('번호 지도를 끌고 확대해도 손가락 아래의 장소가 그대로 따라온다', () => {
  const view = { center: [26.2, 127.66], zoom: 13 };
  const spot = [26.2152, 127.6855];
  const fromMiddle = (v) => toScreen(spot, v, 0, 0);
  const near = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-3, JSON.stringify([a, b]));
  const before = fromMiddle(view);
  near(fromMiddle(moveView(view, { x: 0, y: 0 }, { x: 40, y: -25 }, 13)), { x: before.x + 40, y: before.y - 25 });
  near(fromMiddle(moveView(view, before, { x: 10, y: 20 }, 14.6)), { x: 10, y: 20 });
  assert.equal(moveView(view, before, before, 15).zoom, 15);
});

test('경로 정보가 없는 예전 공유 링크도 열린다', async () => {
  const old = [1, 'T', '2027-03-01', 0, [['d', '', [['09:00', 'a', '', 'see', 'P', '', 0]]]], []];
  const stream = new Blob([JSON.stringify(old)]).stream().pipeThrough(new CompressionStream('deflate'));
  const code = Buffer.from(await new Response(stream).arrayBuffer()).toString('base64url');
  const trip = await decodeTrip(code);
  assert.deepEqual([trip.days[0].zoom, trip.days[0].items[0].route], [0, true]);
});

test('고른 위치: 잘못된 값은 버리고, 경로와 지도 주소에 쓴다', () => {
  const picked = normalizeItem({ title: 'a', place: '식당 A', coords: ' 26.2, 127.6845 ' });
  assert.equal(picked.coords, '26.200000,127.684500');
  assert.equal(normalizeItem({ title: 'a', place: 'b', coords: '99,200' }).coords, '');
  assert.equal(normalizeItem({ title: 'a', coords: '26.2,127.6' }).place, '26.200000,127.600000');
  assert.deepEqual(routeStops([picked, { place: 'X', coords: '', route: true }]), ['26.200000,127.684500', 'X']);
  assert.equal(decodeURIComponent(placeUrl(picked)), 'https://www.google.com/maps/search/식당 A/@26.200000,127.684500,17z');
  assert.equal(new URL(placeUrl({ place: 'A&B', coords: '' })).searchParams.get('query'), 'A&B');
  const bare = normalizeItem({ title: 'a', coords: '26.2,127.6' });
  assert.equal(new URL(placeUrl(bare)).searchParams.get('query'), '26.200000,127.600000');
});

test('구글 지도 주소에서 이름과 좌표를 읽는다', () => {
  const place = 'https://www.google.com/maps/place/%EC%8A%88%EB%A6%AC%EC%84%B1/@26.2170,127.7170,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d26.2172!4d127.7195!16s';
  assert.deepEqual(parseMapLink(place), { name: '슈리성', at: [26.2172, 127.7195] });
  assert.deepEqual(parseMapLink('https://www.google.co.kr/maps/@26.2,127.7,15z'), { name: '', at: [26.2, 127.7] });
  assert.deepEqual(parseMapLink('https://maps.google.com/?q=26.2,127.7'), { name: '', at: [26.2, 127.7] });
  assert.deepEqual(parseMapLink('이치란 나하 https://maps.app.goo.gl/AbC123'), { name: '이치란 나하', at: null });
  for (const other of ['슈리성', '26.2, 127.7', 'https://example.com/maps/@26.2,127.7,15z', 'https://notgoogle.com/maps/@1,2,3z', 'https://']) {
    assert.equal(parseMapLink(other), null, other);
  }
});

test('직접 적은 시간을 읽는다', async () => {
  const { parseClock, clockText } = await import('../js/trip.js');
  const t = (s, pm = false) => parseClock(s, pm)?.time ?? null;
  assert.equal(t('930'), '09:30');
  assert.equal(t('9:30'), '09:30');
  assert.equal(t('9:30', true), '21:30');
  assert.equal(t('1430'), '14:30');
  assert.equal(t('14'), '14:00');
  assert.equal(t('2', true), '14:00');
  assert.equal(t('오후 2시 30분'), '14:30');
  assert.equal(t('오전 9시 반', true), '09:30');
  assert.equal(t('2pm'), '14:00');
  assert.equal(t('12'), '12:00');
  assert.equal(t('오전 12시'), '00:00');
  assert.equal(t('0:15'), '00:15');
  assert.equal(t('１４：００'), '14:00');
  assert.equal(t(''), '');
  assert.equal(t('25'), null);
  assert.equal(t('9:75'), null);
  assert.equal(t('오전 14시'), null);
  assert.equal(t('abc'), null);
  assert.equal(parseClock('14').pm, true);
  assert.equal(parseClock('9', true).pm, true);
  assert.deepEqual(clockText('14:05'), { pm: true, text: '2:05' });
  assert.deepEqual(clockText('00:30'), { pm: false, text: '12:30' });
  assert.deepEqual(clockText('12:00'), { pm: true, text: '12:00' });
});

test('보관소 항목을 놓은 자리에 넣는다', async () => {
  const { placeAt } = await import('../js/trip.js');
  const it = (id, time = '') => ({ id, time });
  const day = [it('a', '09:00'), it('b', '12:00'), it('c', '18:00')];
  const ids = (list) => list.map((i) => i.id).join(',');
  assert.equal(ids(placeAt(day, it('x'), 'b')), 'a,x,b,c');
  assert.equal(ids(placeAt(day, it('x'), 'a')), 'x,a,b,c');
  assert.equal(ids(placeAt(day, it('x'))), 'a,b,c,x');
  assert.equal(ids(placeAt([], it('x'))), 'x');
  assert.equal(ids(placeAt(day, it('x', '13:00'), 'a')), 'a,b,x,c'); // 시간이 있으면 시간 순서를 따른다
});

test('일정을 끌어 옮길 때 시간이 맞지 않으면 비운다', async () => {
  const { moveInto } = await import('../js/trip.js');
  const it = (id, time = '') => ({ id, time, kind: 'see' });
  const day = [it('a', '09:00'), it('b', '12:00'), it('c', '18:00'), it('d')];
  const ids = (r) => r.items.map((i) => `${i.id}${i.time ? '@' + i.time : ''}`).join(',');
  // 18:00을 09:00과 12:00 사이로: 맞지 않으므로 시간을 비우고 그 자리에
  const r1 = moveInto(day, day[2], 'b');
  assert.equal(ids(r1), 'a@09:00,c,b@12:00,d');
  assert.equal(r1.cleared, true);
  // 시간이 없는 d를 맨 앞으로
  assert.equal(ids(moveInto(day, day[3], 'a')), 'd,a@09:00,b@12:00,c@18:00');
  // 12:00을 맨 끝으로: 18:00보다 앞이라 맞지 않음
  assert.equal(moveInto(day, day[1]).cleared, true);
  // 다른 날로(맨 끝): 그날 마지막 시간보다 늦으면 그대로
  const other = [it('x', '08:00')];
  const r2 = moveInto(other, day[2]);
  assert.equal(ids(r2), 'x@08:00,c@18:00');
  assert.equal(r2.cleared, false);
  // 자기 자리 그대로
  assert.equal(moveInto(day, day[1], 'c').cleared, false);
});
