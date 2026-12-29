// 일정을 Firebase에 맞는 트리로 바꾸고, 바뀐 부분만 주고받기 위한 계산.
// 패치는 { '경로/경로': 새 값 } 모양이고, null은 삭제를 뜻한다.
import { isIdea, normalizeTrip } from './trip.js';

const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
const isNode = (v) => v !== null && typeof v === 'object';
const split = (path) => path.split('/').filter(Boolean);

function read(tree, path) {
  let node = tree;
  for (const key of split(path)) {
    if (!isNode(node) || !Object.hasOwn(node, key)) return null;
    node = node[key];
  }
  return node ?? null;
}

export function applyPatch(tree, patch) {
  const root = structuredClone(tree ?? {});
  for (const [path, value] of Object.entries(patch)) {
    const keys = split(path);
    if (!keys.length || keys.some((k) => UNSAFE.has(k))) continue;
    const last = keys.pop();
    let node = root;
    for (const key of keys) {
      if (!isNode(node[key])) {
        if (value === null) { node = null; break; }
        node[key] = {};
      }
      node = node[key];
    }
    if (!node) continue;
    if (value === null) delete node[last];
    else node[last] = structuredClone(value);
  }
  return root;
}

export function diffTree(before, after, path = '') {
  const patch = {};
  for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])) {
    const [a, b] = [before?.[key] ?? null, after?.[key] ?? null];
    if (isNode(a) && isNode(b)) Object.assign(patch, diffTree(a, b, `${path}${key}/`));
    else if (a !== b) patch[path + key] = b;
  }
  return patch;
}

// 패치를 적용하기 전으로 돌리는 패치
export const invertPatch = (tree, patch) =>
  Object.fromEntries(Object.keys(patch).map((path) => [path, structuredClone(read(tree, path))]));

// 순서 값(pos)을 정한다. 이미 순서가 맞는 항목은 그대로 두어 다른 사람의 수정과 부딪치지 않게 한다.
function withPos(entries, old = {}) {
  const prev = entries.map((e) => (Number.isFinite(old?.[e.id]?.pos) ? old[e.id].pos : null));
  const keep = prev.map((p, i) => p !== null && prev.slice(i + 1).every((q) => q === null || q > p));
  let last = 0;
  return entries.map((entry, i) => {
    if (keep[i] && prev[i] > last) last = prev[i];
    else {
      const next = prev.find((p, j) => j > i && keep[j] && p > last);
      last = next === undefined ? last + 1 : (last + next) / 2;
    }
    return [entry, last];
  });
}

export function toTree(trip, prev = {}) {
  const tree = { title: trip.title, start: trip.start, rev: trip.rev, days: {} };
  if (trip.spot) tree.spot = { ...trip.spot };
  if (trip.country) tree.country = trip.country;
  for (const [{ id, items, ...day }, pos] of withPos(trip.days, prev?.days)) {
    tree.days[id] = { ...day, pos };
    if (items.length) {
      tree.days[id].items = Object.fromEntries(withPos(items, prev?.days?.[id]?.items)
        .map(([{ id: itemId, coords, image, ...item }, itemPos]) =>
          [itemId, { ...item, ...(coords && { coords }), ...(image && { image }), pos: itemPos }]));
    }
  }
  if (trip.todos.length) {
    tree.todos = Object.fromEntries(withPos(trip.todos, prev?.todos)
      .map(([{ id, ...todo }, pos]) => [id, { ...todo, pos }]));
  }
  if (trip.people?.length) {
    tree.people = Object.fromEntries(withPos(trip.people, prev?.people)
      .map(([{ id, ...person }, pos]) => [id, { ...person, pos }]));
  }
  if (trip.expenses?.length) {
    // 나눌 사람은 { id: true }로 둔다(동시에 고쳐도 사람마다 따로 합쳐진다). 날짜가 없으면 빼 둔다.
    tree.expenses = Object.fromEntries(withPos(trip.expenses, prev?.expenses)
      .map(([{ id, split, date, ...e }, pos]) => [id, {
        ...e, ...(date && { date }), ...(split.length && { split: Object.fromEntries(split.map((p) => [p, true])) }), pos,
      }]));
  }
  return tree;
}

const ordered = (node, valid) => Object.entries(node ?? {})
  .filter(([, v]) => isNode(v) && valid(v))
  .map(([id, v]) => ({ ...v, id }))
  .sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0) || (a.id < b.id ? -1 : 1));

// 누가 지운 항목을 동시에 다른 사람이 고치면 일부 값만 남을 수 있다. 그런 조각은 버린다.
export function fromTree(tree) {
  return normalizeTrip({
    ...tree,
    days: ordered(tree?.days, (d) => Number.isFinite(d.pos)).map((d) => ({ ...d, items: ordered(d.items, (i) => i.title) })),
    todos: ordered(tree?.todos, (t) => t.text),
    people: ordered(tree?.people, (p) => p.name),
    expenses: ordered(tree?.expenses, (e) => e.title).map((e) => ({ ...e, split: Object.keys(e.split ?? {}) })),
  });
}

// 변경 기록에 남길 설명
export function describeChange(before, after) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const items = (t) => new Map(t.days.flatMap((d, i) => d.items.map((item) => [item.id, { ...item, day: i + 1 }])));
  const todos = (t) => new Map(t.todos.map((x) => [x.id, x]));
  const notes = [];

  const compare = (old, now, name, label) => {
    for (const [id, x] of now) {
      const was = old.get(id);
      if (!was) notes.push(`${name(x)} 추가: ${label(x)}`);
      else if (!same(was, x)) {
        const onlyDone = same({ ...was, done: x.done }, x);
        notes.push(onlyDone ? `${x.done ? '완료' : '완료 취소'}: ${label(x)}` : `${name(x)} 수정: ${label(x)}`);
      }
    }
    for (const [id, x] of old) if (!now.has(id)) notes.push(`${name(x)} 삭제: ${label(x)}`);
  };
  compare(items(before), items(after), (x) => `${x.day}일차 ${isIdea(x) ? '보관소' : '일정'}`, (x) => x.title);
  compare(todos(before), todos(after), () => '할 일', (x) => x.text);
  const byId = (list) => new Map((list ?? []).map((x) => [x.id, x]));
  compare(byId(before.expenses), byId(after.expenses), () => '경비', (x) => x.title);
  compare(byId(before.people), byId(after.people), () => '정산 인원', (x) => x.name);

  const info = (t) => [t.title, t.start, t.days.length, t.country];
  if (!same(info(before), info(after))) notes.push('여행 정보 수정');
  after.days.forEach((d, i) => {
    const was = before.days.find((x) => x.id === d.id);
    if (was && (was.title !== d.title || was.note !== d.note)) notes.push(`${i + 1}일차 제목·메모 수정`);
    if (was && was.zoom !== d.zoom) notes.push(`${i + 1}일차 지도 범위 변경`);
  });
  const summary = notes.length > 2 ? `${notes[0]} 외 ${notes.length - 1}건` : notes.join(', ');
  return (summary || '수정').slice(0, 200);
}
