// Przechowuje pliki aplikacji, żeby otwierała się bez internetu. Zadań nie zapisuje.
const CACHE = '__CACHE__'
const FILES = __FILES__

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('egzekutor-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const r = e.request
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return
  if (r.mode === 'navigate') e.respondWith(fetch(r).catch(() => caches.match('./').then((x) => x ?? Response.error())))
  else e.respondWith(caches.match(r, { ignoreSearch: true }).then((x) => x ?? fetch(r)))
})
