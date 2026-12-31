import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTrip } from '../js/trip.js';
import { qrPath, tripText } from '../js/share.js';
import qrcode from '../js/qr.js';

const trip = normalizeTrip({
  title: '오키나와 4박 5일', start: '2026-12-20', country: 'JP',
  days: [
    { title: '나하 도착', items: [
      { time: '10:00', title: '나하 공항', place: '那覇空港', note: '비밀 메모', kind: 'move' },
      { time: '', title: '국제거리', place: '국제거리', kind: 'see' },
      { title: '후보', kind: 'idea' },
    ] },
    { items: [] },
  ],
});

test('일정표 글: 날짜별 시간·제목·장소, 메모와 보관소는 빠진다', () => {
  const text = tripText(trip, 'https://example.com/#p=abc');
  assert.match(text, /^\[오키나와 4박 5일\]\n2026년 12\/20\(일\) ~ 12\/21\(월\) · 2일/);
  assert.match(text, /■ 1일차 12\/20\(일\) 나하 도착\n {2}10:00 나하 공항 \(那覇空港\)\n {2} {2}- {2} 국제거리\n/);
  assert.match(text, /■ 2일차 12\/21\(월\)\n {2}\(아직 일정 없음\)/);
  assert.ok(!text.includes('비밀 메모') && !text.includes('후보'));
  assert.ok(text.endsWith('바로트립에서 보기: https://example.com/#p=abc'));
  assert.ok(!tripText(trip).includes('바로트립에서 보기'));
});

test('QR 코드: 칸 수와 어두운 칸이 라이브러리와 같다', () => {
  const url = 'https://kortiger-s.github.io/BaroTripManager/#r=abcdefghijklmnopqrstuv';
  const { size, d } = qrPath(url);
  const code = qrcode(0, 'M'); code.addData(url); code.make();
  const n = code.getModuleCount();
  assert.equal(size, n + 8);
  let dark = 0;
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (code.isDark(y, x)) dark += 1;
  assert.equal(d.match(/M/g).length, dark);
  assert.ok(d.startsWith('M4 4h1v1h-1z'), '왼쪽 위 찾기 무늬');
});
