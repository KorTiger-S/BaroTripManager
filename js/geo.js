// 좌표를 지도 화면 위치로 바꾸는 계산. 구글 지도와 같은 웹 메르카토르 투영을 쓴다.

const TILE = 256;
const FAR_KM = 300;

// "26.2064, 127.6512"처럼 적은 좌표를 읽는다.
export function parseCoords(text) {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const at = [Number(m[1]), Number(m[2])];
  return Math.abs(at[0]) <= 85 && Math.abs(at[1]) <= 180 ? at : null;
}

export function project([lat, lon], zoom) {
  const size = TILE * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: (size * (lon + 180)) / 360,
    y: size * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)),
  };
}

export function unproject({ x, y }, zoom) {
  const size = TILE * 2 ** zoom;
  const n = Math.PI * (1 - (2 * y) / size);
  return [(Math.atan(Math.sinh(n)) * 180) / Math.PI, (x / size) * 360 - 180];
}

// 모든 점이 여백 안에 들어오는 가장 큰 확대 수준과, 그때 각 점의 화면 위치
export function fitView(points, width, height, pad) {
  for (let zoom = 15; ; zoom -= 1) {
    const pixels = points.map((p) => project(p, zoom));
    const xs = pixels.map((p) => p.x);
    const ys = pixels.map((p) => p.y);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const fits = right - left <= width - pad.left - pad.right && bottom - top <= height - pad.top - pad.bottom;
    if (!fits && zoom > 1) continue;
    const center = {
      x: (left + right) / 2 - (pad.left - pad.right) / 2,
      y: (top + bottom) / 2 - (pad.top - pad.bottom) / 2,
    };
    return {
      zoom,
      center: unproject(center, zoom),
      pins: pixels.map((p) => ({ x: p.x - center.x + width / 2, y: p.y - center.y + height / 2 })),
    };
  }
}

// 화면에서 겹칠 만큼 가까운 일정은 핀 하나로 묶는다.
export function groupPins(pins, gap = 18) {
  const groups = [];
  for (const pin of pins) {
    const near = groups.find((g) => Math.hypot(g.x - pin.x, g.y - pin.y) <= gap);
    if (near) near.pins.push(pin);
    else groups.push({ x: pin.x, y: pin.y, pins: [pin] });
  }
  return groups;
}

// [3, 4, 5, 10] -> "3~5, 10"
export function numberText(numbers) {
  const runs = [];
  for (const n of numbers) {
    const run = runs.at(-1);
    if (run && run[1] === n - 1) run[1] = n;
    else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}~${b}`)).join(', ');
}

function distanceKm([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

// 장소가 있는 일정에 순서대로 번호를 붙인다. 비행기로 오가는 먼 공항은 지도와 번호에서 뺀다.
// at은 좌표, undefined(찾는 중), null(못 찾음) 중 하나다.
export function eventStops(items, locate) {
  const all = items.filter((i) => i.place).map((item) => ({ item, at: locate(item.place) }));
  const located = all.filter((s) => s.at);
  const near = (s) => located.filter((o) => distanceKm(s.at, o.at) <= FAR_KM).length;
  const hub = located.reduce((best, s) => (!best || near(s) >= near(best) ? s : best), null);
  return all
    .filter((s) => !s.at || distanceKm(s.at, hub.at) <= FAR_KM)
    .map((s, i) => ({ ...s, n: i + 1 }));
}
