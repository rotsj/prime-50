const name = 'prime50-core-__VERSION__'
// Before packs, the shell cache used just prime50-<hash>. Never remove
// prime50-pack-* downloads or other caches managed by the page.
const coreCache = /^prime50-(?:core-)?[a-f0-9]{16}$/
// Pages redirects /index.html to /. Precache the canonical URL so the
// navigation response can be replayed offline without following a redirect.
const files = __FILES__.map((path) => (path === '/index.html' ? '/' : path))
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(name)
      .then((cache) => cache.addAll(files.map((path) => new Request(path, { cache: 'reload' })))),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => coreCache.test(k) && k !== name).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return
  const path = request.mode === 'navigate' ? '/' : new URL(request.url).pathname
  if (files.includes(path))
    event.respondWith(caches.open(name).then(async (cache) => (await cache.match(path)) || fetch(request)))
})
