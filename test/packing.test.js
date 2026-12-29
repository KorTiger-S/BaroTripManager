import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPacking, defaultPacking, GROUPS, mergeDefaults } from '../js/packing.js';

test('기본 준비물: 해외와 국내, 바닷가에 맞게 고른다', () => {
  const abroad = defaultPacking({ money: '엔', days: 4 }).map((i) => i.text);
  assert.ok(abroad.includes('여권 (남은 기간 6개월 이상)'));
  assert.ok(abroad.includes('현금 (엔)'));
  assert.ok(abroad.includes('갈아입을 옷 (3일분)'));
  assert.ok(!abroad.includes('수영복'));
  assert.ok(!abroad.includes('신분증'));
  const home = defaultPacking({ home: true, beach: true }).map((i) => i.text);
  assert.ok(!home.some((t) => t.startsWith('여권')));
  assert.ok(home.includes('신분증') && home.includes('수영복'));
  assert.ok(!home.includes('멀티 어댑터(돼지코)'));
  for (const i of defaultPacking()) assert.ok(GROUPS.includes(i.group));
});

test('기본 준비물 불러오기는 이미 있는 이름을 건너뛴다', () => {
  const mine = [{ id: 'a', text: ' 선크림 ', group: '기타', done: true }, { id: 'b', text: '스노클 장비', group: '기타', done: false }];
  const { list, added } = mergeDefaults(mine, defaultPacking());
  assert.equal(list.filter((i) => i.text.trim() === '선크림').length, 1);
  assert.equal(list[0].done, true);
  assert.equal(added, defaultPacking().length - 1);
  assert.equal(mergeDefaults(list, defaultPacking()).added, 0);
});

test('저장된 준비물 중 이상한 항목은 버린다', () => {
  const list = cleanPacking([{ id: 'a', text: '여권', group: '없는 묶음', done: 1 }, { id: 'b', text: '  ' }, null, { text: 'x' }]);
  assert.deepEqual(list, [{ id: 'a', text: '여권', group: '기타', done: true }]);
  assert.deepEqual(cleanPacking('x'), []);
});
