self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(version).then(async (cache) => {
      // Limit parallel connections for the collection of small CMap files.
      for (let i = 0; i < assets.length; i += 20) {
        await cache.addAll(
          assets.slice(i, i + 20).map((url) => new Request(url, { cache: 'reload' })),
        )
      }
    }),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('dodaios-pdf-') && key !== version) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.search) return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  if (!assets.includes(path)) return
  event.respondWith(
    caches.open(version).then(async (cache) => (await cache.match(path)) ?? fetch(event.request)),
  )
})
