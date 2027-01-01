const name = 'prime50-__VERSION__'
const files = __FILES__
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
        Promise.all(keys.filter((k) => k.startsWith('prime50-') && k !== name).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return
  const path = request.mode === 'navigate' ? '/index.html' : new URL(request.url).pathname
  if (files.includes(path))
    event.respondWith(caches.open(name).then(async (cache) => (await cache.match(path)) || fetch(request)))
})
