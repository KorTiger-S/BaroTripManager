// js/world.js(전 세계 나라의 한글 이름·통화·시간대)를 만든다. 자주 가는 나라는 js/country.js에 따로 적는다.
// 쓰는 법: 빈 폴더에서 `npm i countries-and-timezones country-to-currency`(둘 다 MIT) 후
//   NODE_PATH=<그 폴더>/node_modules node tools/make-world.mjs
// 한글 나라·통화 이름과 통화 기호는 Node에 든 ICU(CLDR) 자료에서 가져온다.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const require = createRequire(`${process.env.NODE_PATH}/`);
const ct = require('countries-and-timezones');
const toCurrency = require('country-to-currency').default ?? require('country-to-currency');

// 사람이 살지 않거나 여행할 수 없는 곳
const SKIP = new Set(['AQ', 'BV', 'HM', 'UM', 'GS', 'TF', 'IO', 'KP']);
// 시간대가 여럿인 나라의 대표(수도 쪽) 시간대. 도시별 시간대는 js/country.js의 ZONES에 있다.
const MAIN = {
  AR: 'America/Argentina/Buenos_Aires', BR: 'America/Sao_Paulo', CD: 'Africa/Kinshasa', CL: 'America/Santiago',
  CY: 'Asia/Nicosia', EC: 'America/Guayaquil', FM: 'Pacific/Pohnpei', GL: 'America/Nuuk', KI: 'Pacific/Tarawa',
  KZ: 'Asia/Almaty', MH: 'Pacific/Majuro', MN: 'Asia/Ulaanbaatar', MX: 'America/Mexico_City', NZ: 'Pacific/Auckland',
  PF: 'Pacific/Tahiti', PG: 'Pacific/Port_Moresby', PS: 'Asia/Hebron', PT: 'Europe/Lisbon', RU: 'Europe/Moscow',
  UA: 'Europe/Kyiv', UZ: 'Asia/Tashkent', DE: 'Europe/Berlin', ES: 'Europe/Madrid', CN: 'Asia/Shanghai',
  MY: 'Asia/Kuala_Lumpur', VN: 'Asia/Ho_Chi_Minh', US: 'America/Los_Angeles', CA: 'America/Toronto', AU: 'Australia/Sydney', ID: 'Asia/Makassar',
};
// 1단위가 10원에 못 미치는 돈은 100단위당 원으로 보인다(엔, 동처럼).
const PER100 = new Set(('KHR LAK MMK UZS MNT IRR LBP PYG COP CLP HUF KZT NGN TZS UGX RWF LKR PKR AMD ARS GNF MGA XOF XAF '
  + 'KMF BIF CDF SOS SYP YER IQD DJF MWK CRC JMD AOA GYD LRD SDG SSP VES SLL STD').split(' '));

const region = new Intl.DisplayNames('ko', { type: 'region' });
const money = new Intl.DisplayNames('ko', { type: 'currency' });
// 달러·파운드 기호가 다른 나라 돈과 헷갈리지 않게 앞에 나라 글자를 붙인다. 예: NZ$
const MAIN_OF = { $: 'USD', '£': 'GBP', '¥': 'JPY' };
const symbol = (cur) => {
  const s = new Intl.NumberFormat('ko', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' })
    .formatToParts(1).find((p) => p.type === 'currency').value;
  return MAIN_OF[s] && MAIN_OF[s] !== cur ? `${cur.slice(0, 2)}${s}` : s;
};

const rows = Object.values(ct.getAllCountries())
  .filter((c) => !SKIP.has(c.id) && toCurrency[c.id] && c.timezones.length)
  .map((c) => {
    const cur = toCurrency[c.id];
    const zone = MAIN[c.id] ?? c.timezones[0];
    if (c.timezones.length > 1 && !MAIN[c.id]) throw new Error(`대표 시간대를 정해 주세요: ${c.id} ${c.timezones}`);
    return [c.id, region.of(c.id), cur, symbol(cur), money.of(cur), zone, PER100.has(cur) ? 100 : 1];
  })
  .sort((a, b) => a[0].localeCompare(b[0]));

const out = `// 전 세계 나라: [코드, 한글 이름, 통화, 기호, 돈 이름, 시간대, 몇 단위당 원으로 보일지]
// tools/make-world.mjs로 만든 파일이다. 손으로 고치지 말고 도구를 고쳐 다시 만든다.
export const WORLD = [
${rows.map((r) => `  ${JSON.stringify(r).replaceAll('","', "', '").replaceAll('",', "', ").replaceAll(',"', ", '").replace('["', "['").replace('"]', "']")},`).join('\n')}
];
`;
writeFileSync(new URL('../js/world.js', import.meta.url), out);
console.log(`나라 ${rows.length}곳`);
