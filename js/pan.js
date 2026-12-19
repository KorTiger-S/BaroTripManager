// 지도 위의 손가락과 마우스 움직임을 보이는 범위로 바꾼다. 끌면 움직이고, 두 손가락을 벌리면 확대된다.
import { moveView } from './geo.js';

const TAP_PX = 6; // 이만큼 움직이기 전에는 핀을 누른 것으로 본다.
const ZOOM = { min: 4, max: 19 };
const clampZoom = (zoom) => Math.min(ZOOM.max, Math.max(ZOOM.min, zoom));
const MIDDLE = { x: 0, y: 0 };

export const zoomView = (view, step) => moveView(view, MIDDLE, MIDDLE, clampZoom(view.zoom + step));

// getView는 지금 범위를 돌려준다. onMove는 움직이는 동안, onEnd는 손을 다 뗐을 때 새 범위를 받는다.
// 움직이는 중인지 알려 주는 함수를 돌려준다.
export function pannable(surface, map, { getView, onMove, onEnd }) {
  const down = new Map();
  let from = null; // 손가락 수가 바뀔 때마다 그때의 범위와 위치를 새로 잡는다.
  let moving = false;
  let dragged = false;

  // 위치는 지도 한가운데에서 잰다.
  const point = (event) => {
    const box = map.getBoundingClientRect();
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
  };
  const fingers = () => {
    const [a, b = a] = [...down.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  const begin = () => {
    moving = true;
    dragged = true;
    for (const id of down.keys()) surface.setPointerCapture(id);
  };
  const release = (event) => {
    if (!down.has(event.pointerId)) return;
    const last = fingers();
    down.delete(event.pointerId);
    if (down.size) {
      from = { ...fingers(), view: getView() };
    } else if (moving) {
      moving = false;
      const view = getView();
      onEnd(moveView(view, last, last, Math.round(view.zoom))); // 구글 지도는 정수 배율만 받는다.
    }
  };

  surface.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    if (event.isPrimary) {
      down.clear();
      dragged = false;
    }
    if (down.size === 2) return;
    down.set(event.pointerId, point(event));
    from = { ...fingers(), view: getView() };
    if (down.size === 2) begin();
  });
  surface.addEventListener('pointermove', (event) => {
    if (!down.has(event.pointerId)) return;
    if (event.pointerType === 'mouse' && !event.buttons) {
      release(event);
      return;
    }
    down.set(event.pointerId, point(event));
    const now = fingers();
    if (!moving) {
      if (Math.hypot(now.x - from.x, now.y - from.y) <= TAP_PX) return;
      begin();
    }
    onMove(moveView(from.view, from, now, clampZoom(from.view.zoom + Math.log2(now.gap / from.gap))));
  });
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  // 막지 않으면 빠르게 튕긴 직후에 누른 버튼을 안드로이드 Chrome이 무시한다.
  surface.addEventListener('touchmove', (event) => {
    if (moving && event.cancelable) event.preventDefault();
  }, { passive: false });
  // 핀 위에서 끌기 시작했을 때 핀을 누른 것이 되지 않게 한다. 키보드로 누른 것은 detail이 0이다.
  surface.addEventListener('click', (event) => {
    if (dragged && event.detail) event.stopPropagation();
  }, true);

  return () => moving;
}
