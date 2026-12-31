// 일정 공유 창에서 쓰는 순수 함수: 일정표 글(메신저에 붙여 넣기)과 QR 코드 그림.
import { addDays, isIdea, weekday } from './trip.js';
import qrcode from './qr.js';

const md = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;

// 메모, 링크, 할 일, 경비는 넣지 않는다. 받는 사람이 읽기 쉬운 날짜별 시간·제목·장소만.
export function tripText(trip, url = '') {
  const last = addDays(trip.start, trip.days.length - 1);
  const lines = [`[${trip.title}]`, `${trip.start.slice(0, 4)}년 ${md(trip.start)}(${weekday(trip.start)}) ~ ${md(last)}(${weekday(last)}) · ${trip.days.length}일`];
  trip.days.forEach((day, i) => {
    const date = addDays(trip.start, i);
    lines.push('', `■ ${i + 1}일차 ${md(date)}(${weekday(date)})${day.title ? ` ${day.title}` : ''}`);
    const items = day.items.filter((item) => !isIdea(item));
    if (!items.length) lines.push('  (아직 일정 없음)');
    for (const item of items) {
      // 장소가 좌표뿐이거나 제목과 같으면 적지 않는다.
      const place = item.place && item.place !== item.coords && item.place !== item.title ? ` (${item.place})` : '';
      lines.push(`  ${item.time || '  -  '} ${item.title}${place}`);
    }
  });
  if (url) lines.push('', `바로트립에서 보기: ${url}`);
  return lines.join('\n');
}

// QR 코드를 한 줄짜리 SVG 경로로. 어두운 칸 하나가 1×1, 둘레에 빈칸 4칸을 둔다.
export function qrPath(text) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const n = code.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) if (code.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  }
  return { size: n + 8, d };
}
