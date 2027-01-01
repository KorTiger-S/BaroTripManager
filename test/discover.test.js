import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DESTS, destsOf, destsOfTrip, forMe, matchScore, profileOf, rankDests, seasonOf, similarTo } from '../js/discover.js';
import { PICKS } from '../js/picks.js';
import { filterBoard } from '../js/publish.js';

const E = (pid, o) => ({ pid, title: '', city: '', country: 'JP', summary: [], themes: [], days: 3, month: '2027-01', likes: 0, saves: 0, at: 1, ...o });

test('여행지 목록: 키가 겹치지 않고 가기 좋은 달이 1~12', () => {
  assert.equal(new Set(DESTS.map((d) => d.key)).size, DESTS.length);
  for (const d of DESTS) assert.ok(d.months.length && d.months.every((m) => m >= 1 && m <= 12), d.key);
  assert.equal(seasonOf(12), 'winter');
  assert.equal(seasonOf(4), 'spring');
});

test('일정이 다녀온 여행지는 나라가 같고 이름이 나오는 곳', () => {
  assert.deepEqual(destsOf(E('a', { city: '오사카', summary: ['교토 당일치기: 기요미즈데라'] })), ['osaka', 'kyoto']);
  // 나라가 다르면 이름이 같아도 아니다
  assert.deepEqual(destsOf(E('b', { country: 'KR', title: '오사카 같은 부산' })), ['busan']);
  assert.deepEqual(destsOfTrip({ title: '다낭 가족여행', country: 'VN', place: null }), ['danang']);
  // 바로 추천 예시는 모두 어느 여행지에 맞는다
  for (const p of PICKS) assert.ok(destsOf(p).length, p.pid);
});

test('인기 여행지는 공개 일정의 좋아요·저장으로, 없으면 정한 순서', () => {
  assert.equal(rankDests([])[0].key, 'osaka');
  const list = [E('a', { country: 'KR', city: '여수', likes: 5 }), E('b', { country: 'VN', city: '다낭', likes: 1 })];
  const hot = rankDests(list);
  assert.deepEqual(hot.slice(0, 2).map((d) => d.key), ['yeosu', 'danang']);
  assert.equal(hot[0].count, 1);
  assert.ok(rankDests(list, { where: 'home' }).every((d) => d.country === 'KR'));
  assert.ok(rankDests(list, { where: 'abroad' }).every((d) => d.country !== 'KR'));
});

test('이번 달과 계절 여행지', () => {
  const jan = rankDests([], { mode: 'month', month: 1 });
  assert.ok(jan.some((d) => d.key === 'sapporo'));
  assert.ok(!jan.some((d) => d.key === 'paris'));
  // 그달에 다녀온 공개 일정이 있는 곳이 앞에 온다
  const withTrip = rankDests([E('a', { country: 'TH', city: '방콕', month: '2027-01' })], { mode: 'month', month: 1 });
  assert.equal(withTrip[0].key, 'bangkok');
  const summer = rankDests([], { mode: 'summer' });
  assert.ok(summer.some((d) => d.key === 'swiss') && !summer.some((d) => d.key === 'chiangmai'));
});

test('여행지로 거르기', () => {
  const list = [E('a', { city: '오사카' }), E('b', { city: '도쿄' })];
  assert.deepEqual(filterBoard(list, { dest: 'osaka' }).map((e) => e.pid), ['a']);
});

test('내 관심과 비슷한 일정: 같은 여행지 > 같은 나라 > 테마', () => {
  const p = profileOf({
    trips: [{ title: '오사카 3박 4일', country: 'JP', place: null }],
    marked: [E('m', { country: 'KR', city: '제주', themes: ['parents'] })],
  });
  const a = E('a', { city: '오사카' });
  const b = E('b', { city: '도쿄' });
  const c = E('c', { country: 'TH', city: '방콕', themes: ['parents'] });
  const d = E('d', { country: 'FR', city: '파리' });
  assert.ok(matchScore(a, p) > matchScore(b, p) && matchScore(b, p) > matchScore(c, p));
  assert.equal(matchScore(d, p), 0);
  assert.deepEqual(forMe([d, c, b, a], p).map((e) => e.pid), ['a', 'b', 'c']);
  assert.deepEqual(forMe([a, b], p, { skip: new Set(['a']) }).map((e) => e.pid), ['b']);
});

test('이 일정과 비슷한 일정', () => {
  const me = E('me', { city: '오사카', themes: ['food'] });
  const list = [me, E('x', { city: '오사카', themes: ['food'] }), E('y', { city: '도쿄' }), E('z', { country: 'FR', city: '파리', days: 9 })];
  assert.deepEqual(similarTo(me, list).map((e) => e.pid), ['x', 'y']);
});

test('여행지마다 일정 보관소(추천 장소)가 있다', async () => {
  const { SPOTS } = await import('../js/spots.js');
  const { KINDS } = await import('../js/trip.js');
  for (const d of DESTS) {
    const list = SPOTS[d.key];
    assert.ok(list?.length >= 7, d.key);
    assert.equal(new Set(list.map((s) => s.title)).size, list.length, d.key);
    for (const s of list) {
      assert.ok(Object.hasOwn(KINDS, s.kind) && s.kind !== 'idea', `${d.key} ${s.title}`);
      assert.ok(s.title.length <= 120 && s.place && s.place.length <= 200 && s.note.length <= 80, `${d.key} ${s.title}`);
    }
  }
  assert.deepEqual(Object.keys(SPOTS).sort(), DESTS.map((d) => d.key).sort());
});

test('여행지 사진: 여행지마다 하나씩, 파일과 출처가 있다', async () => {
  const { PHOTOS } = await import('../js/photos.js');
  const { readFile } = await import('node:fs/promises');
  for (const d of DESTS) {
    const p = PHOTOS[d.key];
    assert.ok(p, `${d.key} 사진 없음`);
    assert.ok(p.author && p.license && p.page.startsWith('https://commons.wikimedia.org/wiki/File:'), d.key);
    assert.ok(p.licenseUrl || /퍼블릭 도메인/.test(p.license), `${d.key} 라이선스 주소 없음`);
    const file = await readFile(new URL(`../icons/places/${d.key}.webp`, import.meta.url));
    assert.ok(file.length > 5000 && file.length < 90000, `${d.key}.webp 크기 ${file.length}`);
  }
  assert.deepEqual(Object.keys(PHOTOS).filter((k) => !DESTS.some((d) => d.key === k)), []);
});

test('서울과 제주는 매달 추천에 들어간다', () => {
  for (let m = 1; m <= 12; m += 1) {
    const names = rankDests([], { mode: 'month', month: m }).map((d) => d.key);
    assert.ok(names.includes('seoul') && names.includes('jeju'), `${m}월`);
  }
});
