// 파일들을 한 묶음으로 내려받아 두고, 화면은 늘 한 묶음의 파일만 쓴다.
// 새 화면에 예전 스크립트가 섞이면 버튼이 눌리지 않는 일이 생기기 때문이다.
// VERSION은 FILES 내용의 해시다. 파일을 고친 뒤 npm run stamp로 바꾸지 않으면 기기에 새 버전이 가지 않는다.
const VERSION = '4d96e58a4464188d';
const FILES = [
  './', 'css/style.css', 'js/app.js', 'js/trip.js', 'js/seed.js', 'js/weather.js',
  'js/dom.js', 'js/geo.js', 'js/places.js', 'js/eventmap.js', 'js/pan.js', 'js/picker.js',
  'js/config.js', 'js/sync.js', 'js/tree.js', 'js/money.js', 'js/calculator.js', 'js/triplist.js', 'js/expenseview.js', 'js/library.js', 'js/country.js', 'js/world.js', 'js/covers.js', 'js/packing.js', 'js/account.js', 'js/expenses.js', 'js/theme-boot.js',
  'js/publish.js', 'js/community.js', 'js/picks.js', 'js/explore.js', 'js/discover.js', 'js/spots.js', 'js/photos.js', 'js/share.js', 'js/qr.js', 'js/creators.js', 'js/profile.js',
  'manifest.webmanifest', 'icons/icon-64.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/bear.png',
  'icons/bears/0.webp', 'icons/bears/1.webp', 'icons/bears/2.webp', 'icons/bears/3.webp', 'icons/bears/4.webp', 'icons/bears/5.webp', 'icons/bears/6.webp',
  'fonts/flags.woff2',
  'icons/coords-1.webp', 'icons/coords-2.webp', 'icons/coords-3.webp',
  'icons/covers/japan.svg',
  'icons/covers/beach.svg',
  'icons/covers/city.svg',
  'icons/covers/europe.svg',
  'icons/covers/mountain.svg',
  'icons/covers/skyline.svg',
];
const PREFIX = 'baro-trip-';
const CACHE = PREFIX + VERSION;
const FIRST_CACHE = `${PREFIX}v1`; // 묶음으로 쓰기 전의 저장소
// 여행지 사진(icons/places/)은 모두 합치면 1MB가 넘어 묶음에 넣지 않고, 처음 볼 때 받아 따로 둔다.
// 버전이 바뀌어도 지우지 않는다. 사진을 바꾸면 파일 이름을 바꾸거나 이 이름의 숫자를 올린다.
const PHOTOS = 'baro-photos-1';
const home = self.registration.scope;
const at = (path) => new URL(path, home).href;

const sha256 = async (data) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
  .map((b) => b.toString(16).padStart(2, '0')).join('');

async function download() {
  const files = await Promise.all(FILES.map(async (path) => {
    const res = await fetch(`${at(path)}?v=${VERSION}`, { cache: 'reload' });
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    return { path, type: res.headers.get('content-type') ?? '', body: await res.arrayBuffer() };
  }));
  // 배포가 퍼지는 중이면 새 파일과 예전 파일이 섞여 온다. 그때는 그만두고 다음에 다시 받는다.
  const hashes = await Promise.all(files.map((f) => sha256(f.body)));
  if (!(await sha256(new TextEncoder().encode(hashes.join()))).startsWith(VERSION)) throw new Error('파일 묶음이 맞지 않습니다');
  const cache = await caches.open(CACHE);
  await Promise.all(files.map((f) => cache.put(at(f.path), new Response(f.body, { headers: { 'content-type': f.type } }))));
}

self.addEventListener('install', (event) => {
  event.waitUntil(download().then(async () => {
    if (await caches.has(FIRST_CACHE)) await self.skipWaiting();
  }));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    if (!old.includes(FIRST_CACHE)) return;
    // 예전 방식으로 열린 화면은 파일이 섞였을 수 있어 한 번 새로 연다.
    await self.clients.claim();
    for (const page of await self.clients.matchAll({ type: 'window' })) {
      const url = new URL(page.url);
      url.search = `?v=${VERSION}`; // 주소가 같으면 # 이동으로 여겨 새로 열리지 않는다
      page.navigate(url.href).catch(() => {});
    }
  })());
});

// 화면(app.js)이 입력 중이 아닐 때 새 버전으로 바꾸라고 알려 온다.
self.addEventListener('message', ({ data }) => { if (data === 'activate') self.skipWaiting(); });

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(home)) return;
  const path = url.href.slice(home.length).replace(/[?#].*$/, '');
  if (path.startsWith('icons/places/')) {
    event.respondWith((async () => {
      const cache = await caches.open(PHOTOS);
      const hit = await cache.match(at(path));
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) cache.put(at(path), res.clone()).catch(() => {});
      return res;
    })());
    return;
  }
  if (path && path !== 'index.html' && !FILES.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(at(path === 'index.html' ? './' : path || './'))) ?? fetch(request);
  })());
});
