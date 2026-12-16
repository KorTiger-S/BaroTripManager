// 온라인이면 항상 최신 파일을, 연결이 없거나 3초 넘게 걸리면 저장해 둔 파일을 쓴다.
const CACHE = 'baro-trip-v1';
const FILES = [
  './', 'css/style.css', 'js/app.js', 'js/trip.js', 'js/seed.js', 'js/weather.js',
  'js/dom.js', 'js/geo.js', 'js/places.js', 'js/eventmap.js', 'js/picker.js',
  'js/config.js', 'js/sync.js', 'js/tree.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('baro-trip-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const network = fetch(request, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) {
      const copy = res.clone();
      const cache = await caches.open(CACHE);
      await cache.put(request, copy);
    }
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  event.respondWith((async () => {
    const slow = new Promise((resolve) => { setTimeout(resolve, 3000); });
    const first = await Promise.race([network.catch(() => null), slow]);
    return first ?? (await caches.match(request, { ignoreSearch: true })) ?? network;
  })());
});
