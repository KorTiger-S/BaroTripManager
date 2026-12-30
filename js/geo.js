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

// 구글 플러스 코드(예: 8Q98GXH8+Q24)를 좌표로 바꾼다. 앞 네 글자를 뺀 짧은 코드(GXH8+Q24)는
// near(여행지)가 있어야 어디인지 알 수 있다. 코드가 아니면 null.
const PLUS = '23456789CFGHJMPQRVWX';
export function parsePlusCode(text, near) {
  const m = new RegExp(`(?:^|[^0-9A-Z])([${PLUS}]{2,8})\\+([${PLUS}]{0,7})(?![0-9A-Z])`, 'i').exec(String(text));
  if (!m) return null;
  const head = m[1].toUpperCase();
  const tail = m[2].toUpperCase();
  if (head.length !== 8 && head.length !== 6 && head.length !== 4) return null;
  let full = head;
  if (head.length < 8) {
    if (!near) return null;
    // 여행지의 코드 앞부분을 빌린다.
    const keep = 8 - head.length;
    let lat = Math.min(89.99, Math.max(-90, near.lat)) + 90;
    let lon = ((near.lon + 180) % 360 + 360) % 360;
    let prefix = '';
    for (let res = 20; prefix.length < keep; res /= 20) {
      const a = Math.floor(lat / res);
      const b = Math.floor(lon / res);
      prefix += PLUS[a] + PLUS[b];
      lat -= a * res;
      lon -= b * res;
    }
    full = prefix + head;
  }
  let lat = -90;
  let lon = -180;
  let res = 20;
  for (let i = 0; i < 8; i += 2) {
    lat += PLUS.indexOf(full[i]) * res;
    lon += PLUS.indexOf(full[i + 1]) * res;
    if (i < 6) res /= 20;
  }
  let latRes = res;
  let lonRes = res;
  if (tail) {
    latRes /= 20;
    lonRes /= 20;
    lat += PLUS.indexOf(tail[0]) * latRes;
    lon += PLUS.indexOf(tail[1] ?? '2') * lonRes;
    for (const c of tail.slice(2)) {
      latRes /= 5;
      lonRes /= 4;
      lat += Math.floor(PLUS.indexOf(c) / 4) * latRes;
      lon += (PLUS.indexOf(c) % 4) * lonRes;
    }
  }
  let at = [lat + latRes / 2, lon + lonRes / 2];
  if (head.length < 8) {
    // 여행지와 가장 가까운 칸을 고른다.
    const span = 20 / 20 ** ((8 - head.length) / 2 - 1);
    const fix = (v, ref, max) => (v - ref > span / 2 && v - span >= -max ? v - span : ref - v > span / 2 && v + span <= max ? v + span : v);
    at = [fix(at[0], near.lat, 90), fix(at[1], near.lon, 180)];
  }
  return parseCoords(`${at[0]},${at[1]}`);
}

// 저장할 때 쓰는 좌표 모양
export const coordsText = ([lat, lon]) => `${lat.toFixed(6)},${lon.toFixed(6)}`;

// 붙여 넣은 구글 지도 주소에서 이름과 좌표를 읽는다. 주소가 없는 글이면 null.
// 휴대폰에서 공유한 짧은 주소(maps.app.goo.gl)에는 좌표가 없어서 at이 null이다.
export function parseMapLink(text) {
  const m = /^([\s\S]*?)\s*(https?:\/\/\S+)/.exec(text);
  if (!m) return null;
  let url;
  try { url = new URL(m[2]); } catch { return null; }
  if (!/(^|\.)(google(\.[a-z]{2,3}){1,2}|goo\.gl)$/.test(url.hostname)) return null;
  const readable = (s) => {
    try { return decodeURIComponent(s.replaceAll('+', ' ')); } catch { return ''; }
  };
  const named = /\/(?:place|search)\/([^/@]+)/.exec(url.pathname)?.[1];
  const query = url.searchParams.get('q') ?? url.searchParams.get('query') ?? '';
  const spot = /!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(url.href) ?? /@(-?[\d.]+),(-?[\d.]+)/.exec(url.pathname);
  // 위치 숫자가 없는 주소도 끝에 플러스 코드(!20s…)가 붙어 있으면 그것으로 위치를 안다.
  const plus = /!20s([^!?&]+)/.exec(url.href)?.[1];
  const at = (spot && parseCoords(`${spot[1]},${spot[2]}`)) ?? parseCoords(query) ?? parseCoords(url.searchParams.get('ll') ?? '')
    ?? (plus ? parsePlusCode(readable(plus)) : null);
  // 휴대폰에서 공유한 글은 '이름(줄바꿈)주소(줄바꿈)링크' 모양일 때가 있다. 첫 줄이 이름, 나머지는 주소다.
  const [first = '', ...more] = m[1].split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const name = [named ? readable(named) : '', query, first].map((s) => s.trim()).find((s) => s && !parseCoords(s)) ?? '';
  const address = more.join(' ');
  return { name, at, ...(address && { address }) };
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

// 보이는 범위는 { center: [위도, 경도], zoom }으로 나타낸다.
export function toScreen(at, { center, zoom }, width, height) {
  const p = project(at, zoom);
  const c = project(center, zoom);
  return { x: p.x - c.x + width / 2, y: p.y - c.y + height / 2 };
}

// from에 보이던 곳이 to로 오도록 옮기고 zoom까지 확대한 범위. from과 to는 지도 한가운데에서 잰 거리다.
export function moveView(view, from, to, zoom) {
  const c = project(view.center, view.zoom);
  const scale = 2 ** (zoom - view.zoom);
  return {
    center: unproject({ x: (c.x + from.x) * scale - to.x, y: (c.y + from.y) * scale - to.y }, zoom),
    zoom,
  };
}

// 모든 점이 여백 안에 들어오는 가장 크게 확대한 범위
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
    return { center: unproject(center, zoom), zoom };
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

export function distanceKm([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

// 장소가 있는 일정에 순서대로 번호를 붙인다. 비행기로 오가는 먼 공항은 지도와 번호에서 뺀다.
// locate(item)은 그 일정의 좌표를 돌려준다.
// at은 좌표, undefined(찾는 중), null(못 찾음) 중 하나다.
export function eventStops(items, locate) {
  const all = items.filter((i) => i.place).map((item) => ({ item, at: locate(item) }));
  const located = all.filter((s) => s.at);
  const near = (s) => located.filter((o) => distanceKm(s.at, o.at) <= FAR_KM).length;
  const hub = located.reduce((best, s) => (!best || near(s) >= near(best) ? s : best), null);
  return all
    .filter((s) => !s.at || distanceKm(s.at, hub.at) <= FAR_KM)
    .map((s, i) => ({ ...s, n: i + 1 }));
}
