/* Service worker Sewa Aula: kerangka aplikasi tersedia saat jaringan putus.
   - Hanya permintaan GET ke asal yang sama yang disimpan. API (Google Apps Script) TIDAK PERNAH disimpan.
   - Strategi network-first: pembaruan kode langsung terbaca, cache hanya cadangan saat offline.
   Naikkan VERSI setiap rilis agar cache lama dibuang. */
var VERSI = 'sewa-aula-v3';
var KERANGKA = ['./', 'index.html', 'css/style.css', 'js/config.js', 'js/app.js', 'manifest.webmanifest', 'img/icon-192.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSI).then(function (c) { return c.addAll(KERANGKA); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (daftar) {
    return Promise.all(daftar.filter(function (k) { return k !== VERSI; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  var url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // API dan pihak ketiga: langsung ke jaringan
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.status === 200) {
        var salinan = res.clone();
        caches.open(VERSI).then(function (c) { c.put(req, salinan); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined); });
    })
  );
});
