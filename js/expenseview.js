// 여행 경비: 일정 보관소 아래 '여행 경비' 카드(총액·분류·사람별 정산·보낼 돈·지출 목록)와 지출 추가·수정 창.
// 금액은 여행하는 나라의 돈 그대로 적고 나눈다. 나누는 계산은 expenses.js(settle)에 있다.
// 지금 여행·공유 일정·멤버와 저장은 app.js가 initExpenses로 넘긴다.
import { face, h } from './dom.js';
import { countryOf } from './country.js';
import { CATS, digitsOf, settle } from './expenses.js';
import { formatNumber, parseAmount } from './money.js';
import { nowIn, weekday } from './trip.js';
import { account } from './account.js';

const $ = (id) => document.getElementById(id);
let app = null;

// 금액은 여행하는 나라의 돈(현지 통화) 그대로 적고 나눈다. 환율은 따지지 않는다.
const cash = () => countryOf(app.trip());
const digits = () => digitsOf(cash().currency);
const cashText = (n) => `${cash().symbol}${formatNumber(n, Number.isInteger(n) ? 0 : digits())}`;

// 경비는 공유 일정에서 로그인한 멤버만 적는다. null이면 적을 수 있고, 아니면 그 까닭.
function expenseGate() {
  if (!app.room()) return 'solo';
  if (!account()) return 'login';
  if (!app.access()?.members?.[account().uid]) return 'member';
  return null;
}

// 정산에 넣을 사람: 지금 멤버와, 지출에 이름이 남아 있는 사람(나간 멤버). 이름은 멤버 목록, 없으면 저장해 둔 이름.
function people() {
  const list = app.memberList().map((m) => ({ id: m.uid, name: m.name || '이름 없음' }));
  const known = new Set(list.map((p) => p.id));
  for (const id of (app.trip().expenses ?? []).flatMap((e) => [e.payer, ...e.split])) {
    if (known.has(id)) continue;
    known.add(id);
    list.push({ id, name: app.trip().people?.find((p) => p.id === id)?.name ?? '나간 멤버', left: true });
  }
  return list;
}
const personFace = (p) => face(app.access()?.members?.[p.id] ?? { name: p.name });

export function renderExpenses() {
  const list = app.trip().expenses ?? [];
  const all = people();
  const byId = new Map(all.map((p) => [p.id, p]));
  const members = all.filter((p) => !p.left);
  const result = settle(all, list, digits());
  const gate = expenseGate();
  $('exp-count').textContent = list.length ? `${list.length}건` : '';
  $('exp-empty').hidden = list.length > 0;
  $('exp-add').hidden = Boolean(gate);
  $('exp-login').hidden = gate !== 'login';
  $('exp-gate').textContent = {
    solo: '경비는 일행과 함께 보는 공유 일정에서, 로그인한 멤버끼리 기록합니다.',
    login: '이 여행에 참여한 멤버만 지출을 기록할 수 있습니다. 로그인하면 멤버로 참여합니다.',
    member: '이 여행의 멤버만 지출을 기록할 수 있습니다.',
  }[gate] ?? '';
  // replaceChildren은 null도 글자로 넣으므로 빈 칸은 걸러 낸다.
  $('exp-total').replaceChildren(...[
    h('span', {}, `총 지출 (${cash().unit})`),
    h('b', {}, cashText(result.total)),
    members.length && list.length ? h('span', {}, `멤버 ${members.length}명, 1인 평균 ${cashText(Math.round(result.total / members.length * 10 ** digits()) / 10 ** digits())}`) : null,
  ].filter(Boolean));
  $('exp-cats').replaceChildren(...Object.entries(CATS).filter(([k]) => result.byCat[k])
    .map(([k, label]) => h('span', { className: 'chip' }, `${label} ${cashText(result.byCat[k])}`)));

  // 정산
  const settleBox = [];
  if (list.length && all.length) {
    const shown = result.people.filter((r) => r.paid || r.share || !byId.get(r.id).left);
    settleBox.push(h('h3', {}, '사람별'),
      h('ul', { className: 'exp-people' }, ...shown.map((r) => h('li', {},
        personFace(r),
        h('span', { className: 'who' }, r.name, h('small', {}, `낸 돈 ${cashText(r.paid)} · 쓴 몫 ${cashText(r.share)}`)),
        h('span', { className: `bal ${r.balance > 0 ? 'plus' : r.balance < 0 ? 'minus' : ''}` },
          r.balance > 0 ? `${cashText(r.balance)} 받기` : r.balance < 0 ? `${cashText(-r.balance)} 보내기` : '정산 끝')))));
    settleBox.push(h('h3', {}, '이렇게 보내면 끝'));
    settleBox.push(result.transfers.length
      ? h('ul', { className: 'exp-transfers' }, ...result.transfers.map((t) => h('li', {},
        h('span', {}, `${byId.get(t.from)?.name} → ${byId.get(t.to)?.name}`), h('b', {}, cashText(t.amount)))))
      : h('p', { className: 'hint' }, '보낼 돈이 없습니다.'));
    if (result.transfers.length) {
      settleBox.push(h('button', { type: 'button', className: 'quiet copy ico-share', onclick: () => shareSettle(result, byId, members.length) }, '정산 결과 보내기'));
    }
  }
  $('exp-settle').replaceChildren(...settleBox);

  // 지출 목록: 날짜별(날짜 없는 것 먼저), 같은 날은 적은 순서. 멤버만 눌러서 고친다.
  const dates = [...new Set(list.map((e) => e.date))].sort();
  $('exp-list').replaceChildren(...dates.flatMap((date) => {
    const day = list.filter((e) => e.date === date);
    const index = app.trip().days.findIndex((_, i) => app.dateOf(i) === date);
    const label = !date ? '날짜 없음' : index >= 0 ? `${index + 1}일차 ${app.short(date)}(${weekday(date)})` : `${app.short(date)}(${weekday(date)})`;
    return [
      h('li', { className: 'exp-day' }, h('span', {}, label), h('span', {}, cashText(day.reduce((sum, e) => sum + e.amount, 0)))),
      ...day.map((e) => {
        const count = e.split.filter((id) => byId.has(id)).length || members.length;
        const body = [
          h('span', { className: 'cat' }, CATS[e.cat]),
          h('span', { className: 'what' }, h('b', {}, e.title), h('small', {}, `${byId.get(e.payer)?.name ?? '알 수 없음'} 냄${count ? ` · ${count}명이 나눔` : ''}`)),
          h('span', { className: 'won' }, cashText(e.amount)),
        ];
        return h('li', { className: 'exp-item' }, gate
          ? h('div', { className: 'row-view' }, ...body)
          : h('button', { type: 'button', onclick: () => openExpense(e) }, ...body));
      }),
    ];
  }));
}

async function shareSettle(result, byId, count) {
  const lines = [`[${app.trip().title}] 여행 경비 정산`, `총 ${cashText(result.total)} (멤버 ${count}명)`, '',
    ...result.transfers.map((t) => `${byId.get(t.from)?.name} → ${byId.get(t.to)?.name}: ${cashText(t.amount)}`)];
  const text = lines.join('\n');
  try {
    if (navigator.share && coarse.matches) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      app.toast('정산 결과를 복사했습니다. 단톡방에 붙여 넣으세요.');
    }
  } catch (error) {
    if (error?.name !== 'AbortError') app.toast('복사하지 못했습니다.');
  }
}
const coarse = matchMedia('(pointer: coarse)');

function openExpense(e = null) {
  if (expenseGate()) { renderExpenses(); return; }
  const form = $('expense-dialog').querySelector('form');
  const c = cash();
  const me = account().uid;
  // 고를 수 있는 사람: 지금 멤버, 고치는 지출에 남아 있는 나간 멤버
  const all = people().filter((p) => !p.left || (e && (e.payer === p.id || e.split.includes(p.id))));
  $('expense-heading').textContent = e ? '지출 수정' : '지출 추가';
  form.querySelector('[data-act=delete]').hidden = !e;
  $('expense-symbol').textContent = c.symbol;
  $('expense-unit').textContent = c.unit;
  const today = nowIn(app.zone()).date;
  const dates = app.trip().days.map((_, i) => app.dateOf(i));
  form.elements.date.replaceChildren(new Option('날짜 없음', ''),
    ...dates.map((d, i) => new Option(`${i + 1}일차 ${app.short(d)}(${weekday(d)})`, d)),
    ...(e?.date && !dates.includes(e.date) ? [new Option(`${app.short(e.date)}(${weekday(e.date)})`, e.date)] : []));
  form.elements.payer.replaceChildren(...all.map((p) => new Option(p.left ? `${p.name}(나감)` : p.name, p.id)));
  $('expense-split').replaceChildren(...all.map((p) => h('label', {},
    h('input', { type: 'checkbox', name: 'split', value: p.id, checked: e ? (e.split.length ? e.split.includes(p.id) : !p.left) : !p.left }), p.name)));
  $('expense-cats').replaceChildren(...Object.entries(CATS).map(([k, label]) => h('label', {},
    h('input', { type: 'radio', name: 'cat', value: k, checked: (e?.cat ?? 'food') === k }), label)));
  form.elements.title.value = e?.title ?? '';
  form.elements.amount.value = e ? String(e.amount) : '';
  form.elements.date.value = e ? e.date : (dates.includes(today) ? today : '');
  form.elements.payer.value = e?.payer ?? me;
  // '모두'는 언제나 모두를 고른다(다시 눌러도 모두 풀리지 않는다).
  $('split-all').onclick = () => {
    for (const b of form.querySelectorAll('[name=split]')) b.checked = true;
    form.oninput?.();
  };
  app.openDialog('expense-dialog', {}, {
    check() {
      if (!form.elements.title.value.trim()) return '내용을 적어 주세요.';
      if (!Number.isFinite(parseAmount(form.elements.amount.value))) return '금액을 숫자로 적어 주세요. 예: 3,200';
      if (!form.querySelector('[name=split]:checked')) return '나눌 사람을 한 명 이상 골라 주세요.';
      return '';
    },
    onSave() {
      const amount = parseAmount(form.elements.amount.value);
      const split = [...form.querySelectorAll('[name=split]:checked')].map((b) => b.value);
      // 나눌 사람은 늘 적어 둔다. 나중에 들어온 멤버가 예전 지출을 함께 내지 않도록.
      const next = {
        id: e?.id ?? crypto.randomUUID(),
        date: form.elements.date.value,
        title: form.elements.title.value.trim().slice(0, 80),
        amount: Math.round(amount * 10 ** digits()) / 10 ** digits(),
        payer: form.elements.payer.value,
        split,
        cat: form.querySelector('[name=cat]:checked')?.value ?? 'etc',
      };
      saveExpenses((list) => {
        const at = list.findIndex((x) => x.id === next.id);
        if (at >= 0) list[at] = next;
        else list.push(next);
      }, e ? '지출을 고쳤습니다.' : '지출을 적었습니다.');
    },
    onDelete: () => saveExpenses((list) => list.splice(list.findIndex((x) => x.id === e.id), 1), '지출을 지웠습니다.'),
  });
}

// 지출을 고치고, 지출에 나오는 사람의 이름을 함께 남긴다(멤버가 나가도 정산에 이름이 보이게).
function saveExpenses(fn, message) {
  app.change((t) => {
    t.expenses ??= [];
    fn(t.expenses);
    const names = new Map((t.people ?? []).map((p) => [p.id, p.name]));
    for (const m of app.memberList()) names.set(m.uid, (m.name || '이름 없음').slice(0, 20));
    const used = [...new Set(t.expenses.flatMap((x) => [x.payer, ...x.split]))];
    const next = used.filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id) }));
    // 이름이 그대로면 순서와 내용을 건드리지 않는다(쓸데없는 저장을 줄인다).
    if (JSON.stringify(next) !== JSON.stringify(t.people ?? [])) t.people = next;
  }, { message, undo: true, money: true });
}

// deps: trip·room·access(지금 값을 돌려주는 함수), memberList, dateOf, short, zone, toast, openDialog, change, openAccount
export function initExpenses(deps) {
  app = deps;
  $('exp-add').onclick = () => openExpense();
  $('exp-login').onclick = () => app.openAccount();
}
