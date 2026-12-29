// Packs dist/ for Cloudflare: npm run build && node scripts/cloudflare.mjs && cf deploy --prebuilt
// Cloudflare takes files up to 25 MiB, and four converters are larger. They go up already packed with Brotli, under their own
// names, and a small Worker says so when it hands them out, because `_headers` can't. It also keeps the usage totals. No other file runs it. The build itself
// stays as it is, for the Android app and other hosts.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { brotliCompress, constants as c } from 'node:zlib'
const root = '.cloudflare/output/v1', worker = root + '/workers/default', out = worker + '/assets', LIMIT = 25 * 1024 * 1024
rmSync(root, { recursive: true, force: true })
cpSync('dist', out, { recursive: true })
const packed = await Promise.all(readdirSync(out + '/assets').filter((f) => f.endsWith('.wasm') && statSync(`${out}/assets/${f}`).size > 1e6).map(async (f) => {
  const bytes = readFileSync(`${out}/assets/${f}`)
  const small = await promisify(brotliCompress)(bytes, { params: { [c.BROTLI_PARAM_QUALITY]: 10, [c.BROTLI_PARAM_LGWIN]: 24, [c.BROTLI_PARAM_SIZE_HINT]: bytes.length } })
  writeFileSync(`${out}/assets/${f}`, small)
  console.log(f, (bytes.length / 1e6).toFixed(1), 'to', (small.length / 1e6).toFixed(1), 'MB')
  return `/assets/${f}`
}))
const large = readdirSync(out, { recursive: true }).filter((f) => statSync(`${out}/${f}`).size > LIMIT)
if (large.length) throw new Error('Still too large for Cloudflare: ' + large)
// The same headers as vercel.json, so there is one list to keep.
const rules = JSON.parse(readFileSync('vercel.json')).headers.map((h) => `${h.source.replace('(.*)', '*')}\n${h.headers.map((x) => `  ${x.key}: ${x.value}\n`).join('')}`)
writeFileSync(out + '/_headers', rules.join('\n'))
// Cloudflare Web Analytics counts visits, without cookies. Only this copy has it: the Android app and other hosts don't.
// The token is public, since every visitor's browser gets it. The page's policy opens for these two addresses and no others.
let page = readFileSync(out + '/index.html', 'utf8')
for (const [from, to] of [
  ['script-src ', 'script-src https://static.cloudflareinsights.com '],
  ['connect-src ', 'connect-src https://cloudflareinsights.com '],
  ['</body>', `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"ef8b1087e94c4d68901bb08d9ddb0fb0"}'></script></body>`],
]) {
  if (page.split(from).length !== 2) throw new Error('Cannot add the visit counter: ' + from)
  page = page.replace(from, to)
}
writeFileSync(out + '/index.html', page)
mkdirSync(worker + '/bundle')
cpSync('scripts/cloudflare-worker.js', worker + '/bundle/index.js')
writeFileSync(root + '/config.json', JSON.stringify({ producer: { name: 'decant', version: '1' }, buildContext: { isPreview: false } }))
writeFileSync(worker + '/worker.config.json', JSON.stringify({
  name: 'decant', compatibilityDate: '2026-12-17', manifest: { type: 'partial', mainModule: 'index.js', modules: {} }, env: { ASSETS: { type: 'assets' }, DB: { type: 'd1', id: '3b6cf29c-4d1f-4396-807a-adfa561f3f52' } }, assets: { runWorkerFirst: [...packed, '/count'] },
}))
