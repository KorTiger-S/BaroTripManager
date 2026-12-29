import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCES, formatNumber, parseAmount, readRate, toWon } from '../js/money.js';

test('금액 입력: 쉼표, 전각 숫자, 단위, 통화 기호를 읽는다', () => {
  assert.equal(parseAmount('₫50,000동'), 50000);
  assert.equal(parseAmount('$12.5'), 12.5);
  assert.equal(parseAmount('RM 30'), 30);
  assert.equal(parseAmount('12,000'), 12000);
  assert.equal(parseAmount(' ¥1500円 '), 1500);
  assert.equal(parseAmount('１２０００'), 12000);
  assert.equal(parseAmount('1.2만'), 12000);
  assert.equal(parseAmount('3천엔'), 3000);
  assert.equal(parseAmount('930.5'), 930.5);
  assert.ok(Number.isNaN(parseAmount('')));
  assert.ok(Number.isNaN(parseAmount('abc')));
  assert.ok(Number.isNaN(parseAmount('1.2.3')));
  assert.ok(Number.isNaN(parseAmount('-500')));
});

test('원화 계산은 원 단위로 반올림한다', () => {
  assert.equal(toWon(1000, 9.3012), 9301);
  assert.equal(toWon(1500, 930 / 100), 13950);
  assert.equal(formatNumber(1234567), '1,234,567');
  assert.equal(formatNumber(930.1, 2), '930.10');
});

test('환율 응답을 읽고 이상한 값은 버린다', () => {
  const [frankfurter, erApi] = SOURCES;
  assert.deepEqual(readRate(frankfurter, { base: 'JPY', date: '2026-12-18', rates: { KRW: 9.31 } }), { rate: 9.31, date: '2026-12-18' });
  assert.equal(readRate(frankfurter, { rates: {} }), null);
  assert.equal(readRate(frankfurter, null), null);
  assert.deepEqual(
    readRate(erApi, { result: 'success', time_last_update_unix: 1797638400, rates: { KRW: 9.4 } }),
    { rate: 9.4, date: '2026-12-19' },
  );
  assert.equal(readRate(erApi, { result: 'error', 'error-type': 'unsupported-code' }), null);
  assert.equal(readRate(erApi, { result: 'success', time_last_update_unix: 1797638400, rates: { KRW: -1 } }), null);
});
