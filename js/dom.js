// 사용자가 넣은 글은 항상 텍스트로만 넣는다(innerHTML 사용 안 함).
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'key') el.dataset.key = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.filter((c) => c != null && c !== ''));
  return el;
}

export function svg(tag, attributes = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

// 옆으로 넘기는 줄(.scroll-x)을 PC에서도 쉽게 넘기게 한다.
// - 양 끝에 ◀ ▶ 단추(넘길 것이 있는 쪽에만, 터치 화면에서는 CSS로 숨김)
// - 마우스로 끌어서 넘기기, 마우스 휠로 넘기기
// - 넘길 것이 남은 쪽 끝을 흐리게(data-more="left right")
export function scroller(el) {
  const box = h('div', { className: 'scroller' });
  el.before(box);
  const prev = h('button', { type: 'button', className: 'scroll-btn prev ico-prev', 'aria-label': '앞으로 넘기기', tabIndex: -1 });
  const next = h('button', { type: 'button', className: 'scroll-btn next ico-next', 'aria-label': '뒤로 넘기기', tabIndex: -1 });
  box.append(prev, el, next);
  const step = (dir) => el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.75), behavior: 'smooth' });
  prev.onclick = () => step(-1);
  next.onclick = () => step(1);
  const update = () => {
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    prev.hidden = !left;
    next.hidden = !right;
    el.dataset.more = [left ? 'left' : '', right ? 'right' : ''].join(' ').trim();
  };
  el.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(el);
  new MutationObserver(update).observe(el, { childList: true });
  el.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || el.scrollWidth <= el.clientWidth) return;
    const end = event.deltaY > 0 ? el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 : el.scrollLeft <= 0;
    if (end) return; // 끝까지 갔으면 페이지가 내려가게 둔다
    event.preventDefault();
    el.scrollLeft += event.deltaY;
  }, { passive: false });
  // 마우스로 끌기: 조금이라도 끌었으면 그 뒤의 누르기는 무시한다(끌다가 단추가 눌리지 않게).
  let drag = null;
  el.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || el.scrollWidth <= el.clientWidth) return;
    drag = { x: event.clientX, left: el.scrollLeft, moved: false, id: event.pointerId };
  });
  el.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 6) return;
    if (!drag.moved) { drag.moved = true; el.setPointerCapture(drag.id); el.classList.add('dragging'); }
    el.scrollLeft = drag.left - dx;
  });
  const stop = () => {
    if (!drag) return;
    const { moved } = drag;
    drag = null;
    el.classList.remove('dragging');
    if (!moved) return;
    // 끌기가 끝난 바로 그 누르기만 막는다(누르기가 생기지 않아도 다음 누르기는 막지 않게 곧 푼다).
    const block = (e) => { e.preventDefault(); e.stopPropagation(); };
    el.addEventListener('click', block, true);
    setTimeout(() => el.removeEventListener('click', block, true), 0);
  };
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);
  el.addEventListener('dragstart', (event) => event.preventDefault()); // 사진·링크가 끌려 나가지 않게
  update();
  return box;
}

// 사람 얼굴 동그라미: 사진이 있으면 사진, 없으면 이름 첫 글자
export function face(m) {
  return m.photo
    ? h('img', { className: 'avatar', src: m.photo, alt: '', referrerPolicy: 'no-referrer' })
    : h('span', { className: 'avatar initial', 'aria-hidden': 'true' }, (m.name || '?').slice(0, 1));
}
