import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES, countryOf, guessCountry, needsMoney, shortAmount } from '../js/country.js';
import { decodeTrip, encodeTrip, normalizeTrip, resizeDays } from '../js/trip.js';
import { describeChange, fromTree, toTree } from '../js/tree.js';
import { SOURCES } from '../js/money.js';

const base = { title: '다낭 3박 4일', start: '2027-02-10', days: resizeDays([], 4), todos: [] };

test('여행 이름으로 나라를 짐작한다', () => {
  assert.equal(guessCountry('다낭 3박 4일'), 'VN');
  assert.equal(guessCountry('오사카 먹방'), 'JP');
  assert.equal(guessCountry('방콕+파타야'), 'TH');
  assert.equal(guessCountry('제주도 가족여행'), 'KR');
  assert.equal(guessCountry('하와이 신혼여행'), 'US');
  assert.equal(guessCountry('우리나라 일주'), null);
  assert.equal(guessCountry(''), null);
});

test('나라 코드는 서로 다르고 시간대와 통화가 있다', () => {
  assert.equal(new Set(COUNTRIES.map((c) => c.code)).size, COUNTRIES.length);
  for (const c of COUNTRIES) {
    assert.match(c.code, /^[A-Z]{2}$/);
    assert.match(c.currency, /^[A-Z]{3}$/);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('ko', { timeZone: c.zone }));
    assert.equal(c.quick.length, needsMoney(c) ? 4 : 0);
  }
  assert.equal(shortAmount(1000), '1천');
  assert.equal(shortAmount(500000), '50만');
  assert.equal(shortAmount(1000000), '100만');
  assert.equal(shortAmount(500), '500');
});

test('나라를 정하지 않은 예전 일정은 일본으로 본다', () => {
  const old = normalizeTrip(base);
  assert.equal(old.country, null);
  assert.equal(countryOf(old).currency, 'JPY');
  assert.equal(normalizeTrip({ ...base, country: 'XX' }).country, null);
  assert.equal(countryOf(normalizeTrip({ ...base, country: 'VN' })).currency, 'VND');
});

test('나라는 공유 링크와 공유 일정에 함께 간다', async () => {
  const trip = normalizeTrip({ ...base, country: 'VN' });
  assert.equal((await decodeTrip(await encodeTrip(trip))).country, 'VN');
  assert.equal(toTree(trip).country, 'VN');
  assert.equal(fromTree(toTree(trip)).country, 'VN');
  // 정하지 않았으면 트리에 넣지 않아 예전 규칙에도 맞는다.
  assert.equal('country' in toTree(normalizeTrip(base)), false);
  assert.equal(describeChange(normalizeTrip(base), trip), '여행 정보 수정');
});

test('환율은 통화마다 다른 주소로 받는다', () => {
  assert.equal(SOURCES[0].url('VND'), 'https://api.frankfurter.dev/v1/latest?base=VND&symbols=KRW');
  assert.equal(SOURCES[1].url('TWD'), 'https://open.er-api.com/v6/latest/TWD');
});

test('목록 카드의 장소, 표지 그림, 깃발', async () => {
  const { guessPlace, coverOf, flagOf } = await import('../js/country.js');
  assert.equal(guessPlace('일본 도쿄 여행'), '도쿄');
  assert.equal(guessPlace('일본 여행'), null);
  assert.equal(guessPlace('가족 여행'), null);
  assert.equal(guessPlace('제주 가족여행'), '제주');
  assert.equal(coverOf('JP', '오키나와와 2박 3일'), 'beach');
  assert.equal(coverOf('JP', '교토 여행'), 'japan');
  assert.equal(coverOf('JP', '도쿄 여행'), 'city');
  assert.equal(coverOf('FR', '파리'), 'europe');
  assert.equal(coverOf('HK', '홍콩'), 'city');
  assert.equal(coverOf('KR', '제주 가족여행'), 'beach');
  assert.equal(flagOf('JP'), '🇯🇵');
});
