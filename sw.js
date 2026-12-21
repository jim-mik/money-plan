// Offline support. App files: network first (so updates show up right away), cached copy when offline.
// Only this app's own files are cached; family data stays in IndexedDB, never in this cache.

const CACHE = 'money-plan-v8';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/util.js', './js/xlsx.js', './js/banksalad.js', './js/ledger.js', './js/unify.js', './js/recurring.js', './js/longterm.js', './js/benchmark.js', './js/judge.js', './js/windfall.js', './js/tx.js', './js/loans.js', './js/plan.js',
  './js/crypt.js', './js/md.js', './js/db.js', './js/charts.js', './js/store.js', './js/demo.js', './js/starter.js',
  './js/views/month.js', './js/views/year.js', './js/views/loans.js', './js/views/spend.js', './js/views/assets.js',
  './js/views/guide.js', './js/views/settings.js', './js/views/edit.js', './js/views/welcome.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 4000)),
    ]);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('./index.html')) || Response.error();
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin === self.location.origin) e.respondWith(networkFirst(req));
});
