import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlusCode, parseMapLink } from '../js/geo.js';

const near = (at, lat, lon) => Math.abs(at[0] - lat) < 0.001 && Math.abs(at[1] - lon) < 0.001;

test('플러스 코드를 좌표로 바꾼다', () => {
  assert.ok(near(parsePlusCode('8Q98GXH8+Q24'), 37.5294, 126.9651));
  assert.ok(near(parsePlusCode('6PH57VP3+PR6'), 1.2868, 103.8545));
  assert.ok(near(parsePlusCode('GXH8+Q24 서울', { lat: 37.56, lon: 126.98 }), 37.5294, 126.9651));
  assert.equal(parsePlusCode('GXH8+Q24'), null);
  assert.equal(parsePlusCode('나하 도착'), null);
});

test('위치 숫자가 없는 구글 지도 주소는 플러스 코드로 위치를 읽는다', () => {
  const link = parseMapLink('https://www.google.com/maps/place/%EC%95%84%EC%9D%B4%ED%8C%8C%ED%81%AC%EB%AA%B0+%EC%9A%A9%EC%82%B0%EC%A0%90/data=!4m4!3m3!1s0x357ca36c934c2823:0x9c1711252621dbd0!16s%2Fg%2F11cfjnk77!20s8Q98GXH8%2BQ24?entry=ttu');
  assert.equal(link.name, '아이파크몰 용산점');
  assert.ok(near(link.at, 37.5294, 126.9651));
});

test('휴대폰 공유 글은 첫 줄이 이름, 나머지가 주소다', () => {
  assert.deepEqual(parseMapLink('부치 쿠모치점\n일본 오키나와현 나하시\nhttps://maps.app.goo.gl/abc'),
    { name: '부치 쿠모치점', at: null, address: '일본 오키나와현 나하시' });
});
