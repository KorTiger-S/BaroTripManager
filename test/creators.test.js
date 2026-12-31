import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BEARS, authorName, bearSrc, defaultBear, feedOf, nickKey, nickProblem, normalizeCreators, normalizeLink, rankCreators, statsOf } from '../js/creators.js';

test('닉네임 검사', () => {
  assert.equal(nickProblem('여행곰'), '');
  assert.equal(nickProblem('Bear_01'), '');
  assert.match(nickProblem('곰'), /두 글자/);
  assert.match(nickProblem('a'.repeat(21)), /20글자/);
  assert.match(nickProblem('여행 곰'), /띄어쓰기/);
  assert.match(nickProblem('bear.trip'), /한글, 영문/);
  assert.match(nickProblem('바로트립공식'), /쓸 수 없습니다/);
  assert.match(nickProblem('BaroTrip'), /쓸 수 없습니다/);
  assert.equal(nickKey(' Bear_01 '), 'bear_01');
});

test('SNS 링크 정리', () => {
  assert.equal(normalizeLink('insta', '@bear.trip'), 'https://www.instagram.com/bear.trip');
  assert.equal(normalizeLink('insta', 'instagram.com/bear'), 'https://instagram.com/bear');
  assert.equal(normalizeLink('insta', 'https://evil.com/x'), '');
  assert.equal(normalizeLink('youtube', '@곰채널'), 'https://www.youtube.com/@%EA%B3%B0%EC%B1%84%EB%84%90');
  assert.equal(normalizeLink('youtube', 'https://youtu.be/abc'), 'https://youtu.be/abc');
  assert.equal(normalizeLink('blog', 'blog.naver.com/bear'), 'https://blog.naver.com/bear');
  assert.equal(normalizeLink('blog', 'http://bear.tistory.com'), 'https://bear.tistory.com/');
  assert.equal(normalizeLink('web', 'javascript:alert(1)'), '');
  assert.equal(normalizeLink('web', 'https://user:pw@x.com'), '');
  assert.equal(normalizeLink('web', ''), '');
  assert.equal(normalizeLink('tiktok', 'https://tiktok.com'), '');
});

const creators = normalizeCreators({
  a: { profile: { nick: '여행곰', bio: '  먹으러   다녀요 ', bear: 2, photo: true, links: { insta: 'https://instagram.com/a', web: 'javascript:x' }, at: 1 }, followers: 4 },
  b: { profile: { nick: 'bob_go', bear: 9, at: 2 } },
  c: { followers: 3 },
  d: { profile: { nick: '바로트립', bear: 0, at: 1 } },
});

test('프로필 정리: 잘못된 링크·곰 번호·예약어 닉네임은 빼거나 고친다', () => {
  assert.deepEqual([...creators.keys()], ['a', 'b']);
  assert.deepEqual(creators.get('a'), { uid: 'a', nick: '여행곰', bio: '먹으러 다녀요', bear: 2, photo: true, links: { insta: 'https://instagram.com/a' }, at: 1, followers: 4 });
  assert.equal(creators.get('b').bear, 0);
  assert.equal(creators.get('b').followers, 0);
});

const now = Date.UTC(2027, 0, 31);
const DAY = 86400000;
const list = [
  { pid: '1', uid: 'a', nick: '옛이름', likes: 3, saves: 1, at: now - 40 * DAY, country: 'JP' },
  { pid: '2', uid: 'a', nick: '옛이름', likes: 1, saves: 0, at: now - 2 * DAY, country: 'VN' },
  { pid: '3', uid: 'b', nick: 'bob_go', likes: 10, saves: 2, at: now - DAY, country: 'JP' },
  { pid: '4', uid: 'z', nick: '프로필없음', likes: 99, saves: 9, at: now, country: 'JP' },
];

test('여행자 통계와 순위', () => {
  assert.deepEqual(statsOf(list, 'a'), { trips: 2, likes: 4, saves: 1, countries: 2 });
  const all = rankCreators(list, creators, { now });
  assert.deepEqual(all.map((c) => [c.uid, c.score]), [['a', 4 + 2 + 12], ['b', 10 + 4]]);
  const recent = rankCreators(list, creators, { now, recent: true });
  // 최근 30일: a는 40일 전 일정이 빠져 좋아요 1 + 팔로워 4×3 = 13, b는 10 + 2×2 = 14
  assert.deepEqual(recent.map((c) => [c.uid, c.score, c.trips]), [['b', 14, 1], ['a', 13, 1]]);
  assert.ok(!all.some((c) => c.uid === 'z'), '프로필이 없으면 순위에 없다');
});

test('팔로우 소식과 작성자 이름', () => {
  assert.deepEqual(feedOf(list, new Set(['a', 'b'])).map((e) => e.pid), ['3', '2', '1']);
  assert.equal(authorName(list[0], creators), '여행곰');
  assert.equal(authorName(list[3], creators), '프로필없음');
});

test('기본 곰 캐릭터', async () => {
  const { readFile } = await import('node:fs/promises');
  assert.equal(BEARS, 7);
  assert.equal(bearSrc(6), 'icons/bears/6.webp');
  assert.equal(bearSrc(9), 'icons/bears/0.webp');
  assert.equal(bearSrc(undefined), 'icons/bears/0.webp');
  assert.equal(defaultBear('alice'), defaultBear('alice'));
  const seen = new Set(Array.from({ length: 60 }, (_, i) => defaultBear(`u${i}`)));
  assert.ok([...seen].every((n) => Number.isInteger(n) && n >= 0 && n < BEARS));
  assert.ok(seen.size > 3);
  for (let i = 0; i < BEARS; i += 1) {
    const file = await readFile(new URL(`../${bearSrc(i)}`, import.meta.url));
    assert.equal(file.subarray(8, 12).toString(), 'WEBP');
  }
});
