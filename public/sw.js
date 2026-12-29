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

/**
 * Converters are named name-HASH.wasm, with an 8-character hash. Once a new version of one is saved, its older
 * versions are deleted, so they don't pile up. Scripts are small, and several share a name, so they are left alone.
 */
const BUILT = /^(.*)-[\w-]{8}\.(wasm)$/
async function dropOlder(cache, url) {
  const name = url.pathname.split('/').pop().match(BUILT)
  if (!name) return
  for (const req of await cache.keys()) {
    const other = new URL(req.url)
    if (other.pathname === url.pathname || !other.pathname.includes('/assets/')) continue
    const m = other.pathname.split('/').pop().match(BUILT)
    if (m && m[1] === name[1] && m[2] === name[2]) await cache.delete(req)
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share')) { e.respondWith(receiveShare(e.request)); return }
  // src/saved.ts saves these itself.
  if (e.request.method !== 'GET' || url.origin !== location.origin || e.request.headers.has('x-save')) return
  // Built files carry a hash in their name, so a saved copy never goes stale.
  const fixed = url.pathname.includes('/assets/')
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const saved = await cache.match(e.request, { ignoreSearch: true, ignoreVary: true })
    if (fixed && saved) return isolated(saved)
    try {
      const res = await fetch(e.request)
      if (res.status === 200) e.waitUntil(cache.put(e.request, res.clone()).then(() => fixed && dropOlder(cache, url)).catch(() => {}))
      return isolated(res)
    } catch (error) {
      if (saved) return isolated(saved)
      throw error
    }
  })())
})

/** The installed app's share target: shared files wait in a cache until the page picks them up. */
async function receiveShare(request) {
  const scope = self.registration.scope
  try {
    const form = await request.formData()
    const cache = await caches.open('decant-shared')
    let i = 0
    for (const file of form.getAll('files')) {
      if (!(file instanceof File)) continue
      await cache.put(new Request(`${scope}__shared/${Date.now()}-${i++}`), new Response(file, { headers: { 'content-type': file.type || 'application/octet-stream', 'x-name': encodeURIComponent(file.name) } }))
    }
  } catch { /* nothing to keep */ }
  return Response.redirect(`${scope}?shared=1`, 303)
}
