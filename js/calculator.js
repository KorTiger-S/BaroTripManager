// 환율 계산기: 지금 보는 여행의 나라 돈을 원화로 바꾼다(날짜 탭 옆의 통화 단추, 일정 보관소 아래 카드, 계산기 창).
// 나라가 바뀌면 글자와 빠른 금액도 바뀐다. 환율 받기·저장은 money.js, 나라 정보는 country.js에 있다.
import { h } from './dom.js';
import { needsMoney, quickAmounts, shortAmount } from './country.js';
import { cachedRate, formatNumber, loadRate, myRate, parseAmount, setMyRate, toWon } from './money.js';

const $ = (id) => document.getElementById(id);

const money = { cur: null, fetched: null };
let moneyCountry = () => null; // initCalculator가 '지금 보는 여행의 나라'를 알려 준다
// 입력칸 오른쪽 단위: 짧은 이름(엔, 동, 달러)이 있으면 그것, 아니면 기호
const unitOf = (c) => (c.unit.length <= 2 ? c.unit : c.symbol);

export function renderCountry() {
  const c = moneyCountry();
  document.body.classList.toggle('no-money', !needsMoney(c));
  document.body.classList.toggle('not-japan', c.code !== 'JP');
  if (money.cur === c.currency) return;
  money.cur = c.currency;
  money.fetched = cachedRate(c.currency);
  const title = `${c.unit} → 원화 계산기`;
  $('money').textContent = c.symbol;
  $('money').classList.toggle('long', c.symbol.length > 1);
  $('money').setAttribute('aria-label', title);
  $('money').title = title;
  $('money-coin').textContent = c.symbol;
  $('money-coin').classList.toggle('long', c.symbol.length > 2);
  $('money-heading').textContent = title;
  $('money-name').textContent = c.unit;
  $('money-unit').textContent = unitOf(c);
  $('money-rate-label').textContent = `환율(${c.per === 1 ? '1' : formatNumber(c.per)}${unitOf(c)}당 원)`;
  drawQuick();
  $('money-yen').value = '';
  showMoneyCard();
  if (!needsMoney(c)) return;
  const cur = c.currency;
  loadRate(cur).then((got) => {
    if (!got || money.cur !== cur) return;
    money.fetched = got;
    drawQuick();
    showMoneyCard();
    if ($('money-dialog').open && document.activeElement !== $('money-rate')) showRate();
  });
}

// 환율 입력칸 값: 나라마다 정한 단위당 원
const perUnit = () => (myRate(money.cur) ?? (money.fetched ? money.fetched.rate * moneyCountry().per : null));
// 빠른 금액: 자주 가는 나라는 정해 둔 금액, 그 밖의 나라는 환율로 1만·5만·10만·50만 원쯤 되는 금액
const quickNow = () => quickAmounts(moneyCountry(), (perUnit() ?? 0) / moneyCountry().per);
function drawQuick() {
  const quick = quickNow();
  $('money-yen').placeholder = `예: ${formatNumber(quick[1] ?? 100)}`;
  $('money-quick').replaceChildren(...quick.map((n) => h('button', {
    type: 'button', className: 'quiet',
    onclick: () => { $('money-yen').value = formatNumber(n); showWon(); },
  }, shortAmount(n))));
}

function showWon() {
  const amount = parseAmount($('money-yen').value);
  const per = parseAmount($('money-rate').value);
  $('money-won').textContent = !$('money-yen').value.trim() ? '0원'
    : Number.isFinite(amount) && per > 0 ? `약 ${formatNumber(toWon(amount, per / moneyCountry().per))}원`
      : '숫자를 확인해 주세요';
}

function showRate() {
  const mine = myRate(money.cur);
  const got = money.fetched;
  const value = perUnit();
  if (value) $('money-rate').value = formatNumber(value, value < 1 ? 4 : 2);
  const [, m, d] = got?.date.split('-').map(Number) ?? [];
  $('money-note').textContent = mine ? '직접 적은 환율로 계산합니다.'
    : got ? `${m}월 ${d}일 기준 환율입니다(은행 간 기준값).`
      : '환율을 받지 못했습니다. 위에 직접 적어 주세요.';
  $('money-reset').hidden = !(mine && got);
  showWon();
}

// 카드에는 자주 쓰는 금액이 몇 원인지 보인다. 누르면 계산기가 열린다.
function showMoneyCard() {
  const c = moneyCountry();
  const quick = quickNow();
  const sample = quick[2] ?? quick[0] ?? 1;
  const value = perUnit();
  $('money-card-amount').textContent = `${formatNumber(sample)}${c.unit}`;
  $('money-card-won').textContent = value ? `약 ${formatNumber(toWon(sample, value / c.per))}원` : '계산기 열기';
  $('money-card-note').textContent = value
    ? `${c.per === 1 ? 1 : formatNumber(c.per)}${unitOf(c)} = ${formatNumber(value, value < 1 ? 4 : 2)}원${myRate(money.cur) ? ', 직접 적은 환율' : ''}` : '';
}

// getCountry: 지금 보는 여행의 나라를 돌려주는 함수. 단추와 입력칸을 한 번만 연결한다.
export function initCalculator(getCountry) {
  moneyCountry = getCountry;
  $('money-dialog').addEventListener('close', showMoneyCard);
  $('money-open').onclick = () => $('money').click();

  $('money').onclick = () => {
    renderCountry();
    showRate();
    $('money-dialog').showModal();
    $('money-yen').select();
  };
  $('money-yen').oninput = showWon;
  $('money-rate').oninput = () => {
    const per = parseAmount($('money-rate').value);
    setMyRate(per > 0 ? per : null, money.cur);
    $('money-note').textContent = per > 0 ? '직접 적은 환율로 계산합니다.' : '';
    $('money-reset').hidden = !(per > 0 && money.fetched);
    showWon();
  };
  // 엔터를 눌러도 창이 닫히지 않고 휴대폰 자판만 내려간다.
  for (const id of ['money-yen', 'money-rate']) {
    $(id).onkeydown = (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      event.target.blur();
    };
  }
  $('money-reset').onclick = () => {
    setMyRate(null, money.cur);
    showRate();
  };
}
