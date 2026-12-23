// Keeps the app and each converter after its first use, so both work offline.
const CACHE = 'decant-1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

/** Hosts that can't set headers still get the isolation the multi-core video engine needs. */
function isolated(res) {
  if (!res || res.type === 'opaque' || !res.body) return res
  const headers = new Headers(res.headers)
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp')
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  // Built files carry a hash in their name, so a saved copy never goes stale.
  const fixed = url.pathname.includes('/assets/')
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const saved = await cache.match(e.request, { ignoreSearch: true, ignoreVary: true })
    if (fixed && saved) return isolated(saved)
    try {
      const res = await fetch(e.request)
      if (res.status === 200) e.waitUntil(cache.put(e.request, res.clone()).catch(() => {}))
      return isolated(res)
    } catch (error) {
      if (saved) return isolated(saved)
      throw error
    }
  })())
})
