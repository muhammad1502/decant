// Turns every setting to every option (or both ends of its range) and checks the result converts and differs.
// node test/settings.mjs [part] [parts]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const [part = 0, parts = 1] = process.argv.slice(2).map(Number)
const PAIRS = `jpg>jpg jpg>png jpg>webp png>avif jpg>jxl gif>gif png>gif gif>webp jpg>tiff png>ico svg>png png>pdf psd>jpg gif>mp4
docx>pdf docx>html docx>md md>docx md>epub md>pptx md>tex md>html md>pdf md>txt md>rst md>typ md>slides md>org md>rtf md>odt md>adoc md>gfm md>beamer pdf>pdf pdf>jpg pdf>png pdf>html
xlsx>csv xlsx>json csv>xlsx json>yaml csv>pdf json>xml srt>vtt
mp4>mp4 mp4>webm mp4>gif mp4>mkv mp4>jpg mp4>mp3 mp4>avi mov>webp mp3>mp3 wav>flac wav>ogg flac>m4a mp3>wav wav>opus
zip>zip zip>7z zip>tgz ttf>woff2`.split(/\s+/).filter((_, i) => i % parts === part)
const server = await createServer({ server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
await page.route('**/samples/*', (r) => { const n = r.request().url().split('/').pop(), d = 'test/out/fixtures/'; return r.fulfill({ body: readFileSync(existsSync(d + 'rich-' + n) ? d + 'rich-' + n : d + n), contentType: 'application/octet-stream' }) })
page.on('crash', () => console.log('CRASHED'))
await page.goto(server.resolvedUrls.local[0] + 'test/harness.html')
await page.waitForFunction(() => 'go' in window)
const out = []
for (const pair of PAIRS) {
  const [from, to] = pair.split('>')
  const r = await page.evaluate(async ([from, to]) => {
    const { format } = await import('/src/formats.ts')
    const { groupsFor, defaultsFor } = await import('/src/settings.ts')
    const { convert } = await import('/src/convert.ts')
    const F = format(from), T = format(to)
    if (!F || !T) return [{ key: '-', bad: `unknown format ${from}>${to}` }]
    const res = await fetch(`/samples/${from}.${F.exts[0]}`)
    const file = new File([await res.arrayBuffer()], `sample.${F.exts[0]}`)
    const base = defaultsFor(F, T)
    const controls = groupsFor(F, T).flatMap((g) => g.controls)
    const run = async (s) => {
      const r = await convert(file, F, T, s, () => {}, AbortSignal.timeout(40000))
      const parts = await Promise.all(r.outputs.map(async (o) => { const b = new Uint8Array(await o.blob.arrayBuffer()); let h = 0; for (let i = 0; i < b.length; i++) h = (h * 31 + b[i]) | 0; return `${o.name}:${b.length}:${h}` }))
      return parts.join('|')
    }
    const values = (c) => c.type === 'choice' || c.type === 'select' ? c.options.map((o) => o[0]).filter((v) => v !== c.def) : c.type === 'switch' ? [!c.def]
      : c.type === 'range' ? [c.min, c.max].filter((v) => v !== c.def) : c.type === 'number' ? [Math.min(c.max, Math.max(c.min + 1, Math.round(c.def ? c.def / 2 : 40)))] : c.type === 'color' ? ['#ff0000'] : c.type === 'time' ? [0.5] : c.type === 'size' ? [5] : [{ pages: '1', lang: 'de', sheetName: 'Second' }[c.key] ?? 'Sample']
    const list = []
    let plain
    try { plain = await run(base) } catch (e) { return [{ key: '-', bad: 'defaults failed: ' + e.message }] }
    for (const c of controls) {
      let s = base
      if (c.when && !c.when(s)) s = controls.flatMap((d) => values(d).map((v) => ({ ...base, [d.key]: v }))).find((x) => c.when(x)) ?? null
      if (!s) { list.push({ key: c.key, label: c.label, bad: 'can never be shown' }); continue }
      if (c.key === 'noUpscale') s = { ...s, width: 900 }
      if (c.key === 'filter') s = { ...s, resize: 'percent' }
      let changed = false, ok = 0
      const errors = []
      let before = plain
      if (s !== base) try { before = await run(s) } catch { before = '' }
      const all = values(c)
      for (const v of all) { try { if ((await run({ ...s, [c.key]: v })) !== before) changed = true; ok++ } catch (e) { if (/can’t be kept inside|can’t get under|is too small for/.test(e.message)) { ok++; continue } errors.push(`${v}: ${String(e.message).slice(0, 120)}`) } }
      list.push({ key: c.key, label: c.label, tried: all.length, ok, changed, errors })
    }
    return list
  }, [from, to])
  for (const x of r) { out.push({ pair, ...x }); if (x.bad || x.errors?.length || !x.changed) console.log(pair, x.key, x.bad ?? (x.errors.length ? 'ERROR ' + x.errors.join(' ; ') : 'no effect')) }
}
mkdirSync('test/out/settings', { recursive: true })
writeFileSync(`test/out/settings/${part}.json`, JSON.stringify(out))
console.log(`part ${part}: ${PAIRS.length} pairs, ${out.length} settings, ${out.reduce((n, x) => n + (x.tried ?? 0), 0)} values`)
await browser.close(); await server.close(); process.exit(0)
