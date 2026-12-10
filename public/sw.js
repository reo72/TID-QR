// 会場のWi-Fiが途切れても遊べるように、画面に必要なファイルを端末に保存する。
// ファイルを更新したら VERSION を上げると、古い保存分が入れ替わる。
const VERSION = 'v3';
const CACHE = `tid-qr-${VERSION}`;
const FILES = [
  '/',
  '/style.css',
  '/app.js',
  '/game.js',
  '/assets/aster.png',
  '/assets/pirika.png',
  '/vendor/jsQR.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// まずネットから取り、つながらないときだけ保存分を返す。
// QRで開いた /?treasure=… も、保存済みの / で表示できる。
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/'))
    return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          const key = url.pathname === '/' ? '/' : e.request;
          caches.open(CACHE).then((c) => c.put(key, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(url.pathname === '/' ? '/' : e.request).then((hit) => hit || Response.error()),
      ),
  );
});
