// 구글 지도 위에 번호 핀, 일정 이름, 순서 선을 그린다.
import { h, svg } from './dom.js';
import { fitView, groupPins, numberText, toScreen } from './geo.js';

// 위는 구글의 '지도에서 열기' 상자, 아래는 구글 로고와 저작권 표시를 가리지 않을 만큼 비운다.
const PAD = { top: 70, right: 36, bottom: 56, left: 36 };
const GOOGLE_CARD = { x: 0, y: 0, w: 144, h: 50 };
const TOOLS = { w: 156, h: 56 }; // 오른쪽 위 확대 버튼
const FOOTER = 46;
const MAX_LINES = 3;

// moved가 없으면 모든 일정이 보이는 범위로 그린다. 그린 범위를 돌려준다.
export function drawEvents(box, stops, { width, height, moved, nextId, onPick }) {
  const view = moved ?? fitView(stops.map((s) => s.at), width, height, PAD);
  const groups = groupPins(stops.map((s) => ({ ...s, ...toScreen(s.at, view, width, height) })));

  const badges = groups.map(({ pins }) => {
    const badge = h('button', {
      type: 'button',
      className: 'pin',
      key: `pin-${pins[0].n}`,
      'aria-label': pins.map((p) => `${p.n}번 ${p.item.time} ${p.item.title}`).join(', '),
      onclick: () => onPick(pins[0].item),
    }, numberText(pins.map((p) => p.n)));
    badge.classList.toggle('is-next', pins.some((p) => p.item.id === nextId));
    badge.classList.toggle('is-done', pins.every((p) => p.item.done));
    return badge;
  });

  const labels = groups.map(({ pins }) => {
    const shown = pins.length > MAX_LINES ? pins.slice(0, MAX_LINES - 1) : pins;
    return h('div', { className: 'pin-label', 'aria-hidden': 'true' },
      ...shown.map((p) => h('p', {},
        pins.length > 1 ? h('b', {}, `${p.n} `) : null,
        p.item.time ? `${p.item.time} ` : null,
        p.item.title)),
      shown.length < pins.length ? h('p', {}, `외 ${pins.length - shown.length}개`) : null);
  });

  // 크기를 재려면 먼저 화면에 넣어야 한다.
  const lines = svg('svg', { width, height, 'aria-hidden': 'true' });
  box.replaceChildren(lines, ...labels, ...badges);
  const boxes = spreadBadges(groups, badges);
  badges.forEach((badge, i) => { badge.tabIndex = inside(boxes[i], width, height) ? 0 : -1; });
  const spots = placeLabels(boxes, labels, width, height);

  const middle = (b) => `${b.x + b.w / 2},${b.y + b.h / 2}`;
  const order = stops.map((s) => middle(boxes[groups.findIndex((g) => g.pins.some((p) => p.n === s.n))])).join(' ');
  lines.append(
    svg('polyline', { points: order, class: 'casing' }),
    svg('polyline', { points: order, class: 'order' }),
    ...spots.flatMap((spot, i) => (spot?.far ? [svg('polyline', { points: `${middle(boxes[i])} ${middle(spot)}`, class: 'leader' })] : [])),
  );
  return view;
}

// from 범위로 그린 것을 to 범위에 맞춰 옮긴다. 손으로 움직이는 동안과 새 지도를 기다리는 동안 쓴다.
export function align(el, from, to) {
  const { x, y } = toScreen(from.center, to, 0, 0);
  const scale = 2 ** (to.zoom - from.zoom);
  el.style.transform = x || y || scale !== 1 ? `translate(${x}px, ${y}px) scale(${scale})` : '';
}

const inside = (b, width, height) => b.x + b.w > 0 && b.y + b.h > 0 && b.x < width && b.y < height;
const moveTo = (el, { x, y }) => { el.style.left = `${x}px`; el.style.top = `${y}px`; };
const overlap = (a, b) => ({
  x: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
  y: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y),
});

// 번호가 서로 가리면 겹친 만큼만 양쪽으로 벌린다.
function spreadBadges(groups, badges) {
  const boxes = badges.map((b, i) => ({
    x: groups[i].x - b.offsetWidth / 2, y: groups[i].y - b.offsetHeight / 2, w: b.offsetWidth, h: b.offsetHeight,
  }));
  for (let round = 0; round < 8; round += 1) {
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const [a, b] = [boxes[i], boxes[j]];
        const o = overlap(a, b);
        if (o.x <= 0 || o.y <= 0) continue;
        const axis = o.x < o.y ? 'x' : 'y';
        const sign = a[axis] + a[axis === 'x' ? 'w' : 'h'] / 2 <= b[axis] + b[axis === 'x' ? 'w' : 'h'] / 2 ? 1 : -1;
        a[axis] -= (sign * o[axis]) / 2;
        b[axis] += (sign * o[axis]) / 2;
      }
    }
  }
  badges.forEach((badge, i) => moveTo(badge, boxes[i]));
  return boxes;
}

// 핀에 가까운 자리부터 찾고, 다른 핀이나 이름과 겹치면 조금씩 멀리 놓고 선으로 잇는다.
function placeLabels(boxes, labels, width, height) {
  const taken = [GOOGLE_CARD, { x: width - TOOLS.w, y: 0, ...TOOLS }, ...boxes];
  const free = (a) => a.x >= 4 && a.y >= 4 && a.x + a.w <= width - 4 && a.y + a.h <= height - FOOTER
    && taken.every((b) => { const o = overlap(a, b); return o.x <= 0 || o.y <= 0; });
  const clampX = (x, w) => Math.min(Math.max(x, 4), width - w - 4);

  return labels.map((label, i) => {
    const pin = boxes[i];
    if (!inside(pin, width, height)) {
      label.hidden = true;
      return null;
    }
    const size = { w: label.offsetWidth, h: label.offsetHeight };
    const centerX = clampX(pin.x + (pin.w - size.w) / 2, size.w);
    const centerY = pin.y + (pin.h - size.h) / 2;
    for (const gap of [4, 20, 40, 64, 92, 124]) {
      const right = pin.x + pin.w + gap;
      const left = pin.x - size.w - gap;
      const below = pin.y + pin.h + gap;
      const above = pin.y - size.h - gap;
      const spot = [
        [right, centerY], [left, centerY], [centerX, below], [centerX, above],
        [clampX(left, size.w), below], [clampX(right, size.w), below],
        [clampX(left, size.w), above], [clampX(right, size.w), above],
      ].map(([x, y]) => ({ x, y, ...size, far: gap > 4 })).find(free);
      if (spot) {
        moveTo(label, spot);
        taken.push(spot);
        return spot;
      }
    }
    label.hidden = true; // 끝까지 자리가 없으면 번호만 남긴다.
    return null;
  });
}
