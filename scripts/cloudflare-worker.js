// The Worker beside the site. It hands out the packed converters, and keeps daily totals of what people use.
// A total is a day, a name, a detail such as "png>webp", how often, and a sum of bytes or milliseconds. No address, ID or file
// name is stored, so no row says anything about one person.
const NAMES = ['open', 'device', 'came from', 'person', 'install', 'crash', 'screen', 'add', 'refused', 'convert', 'clean', 'time', 'failed', 'stopped', 'save', 'share', 'join', 'favorite', 'option']
const ADD = 'INSERT INTO counts (day, name, detail, count, amount) VALUES (?, ?, ?, 1, ?) ON CONFLICT (day, name, detail) DO UPDATE SET count = count + 1, amount = amount + excluded.amount'

const system = (ua) => (/iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'other')
const browser = (ua) => (/Edg/.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'other')

// shortcut: anyone can post made-up counts, add a rate limit if the numbers ever look wrong
async function count(request, env) {
  if (request.method !== 'POST' || (request.headers.get('Sec-Fetch-Site') ?? 'same-origin') !== 'same-origin') return new Response(null, { status: 403 })
  const text = await request.text()
  let rows
  try { rows = text.length < 8000 && JSON.parse(text) } catch { /* refused below */ }
  const good = (r) => Array.isArray(r) && NAMES.includes(r[0]) && /^[a-z0-9>._-]{0,60}$/i.test(r[1]) && Number.isSafeInteger(r[2]) && r[2] >= 0 && r[2] < 1e11
  if (!Array.isArray(rows) || !rows.length || rows.length > 50 || !rows.every(good)) return new Response(null, { status: 400 })
  if (rows.some((r) => r[0] === 'open')) {
    const ua = request.headers.get('User-Agent') ?? ''
    rows.push(['country', request.cf?.country ?? 'unknown', 0], ['system', system(ua), 0], ['browser', browser(ua), 0])
  }
  const day = new Date().toISOString().slice(0, 10), add = env.DB.prepare(ADD)
  await env.DB.batch(rows.map(([name, detail, amount]) => add.bind(day, name, detail, amount)))
  return new Response(null, { status: 204 })
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/count') return count(request, env)
    const file = await env.ASSETS.fetch(request)
    if (!file.ok) return file
    const headers = new Headers(file.headers)
    headers.set('Content-Type', 'application/wasm')
    headers.set('Content-Encoding', 'br')
    return new Response(file.body, { headers, encodeBody: 'manual' })
  },
}
