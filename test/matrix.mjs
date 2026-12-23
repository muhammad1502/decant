// Converts every sample into every format Decant offers, in real Chrome, and checks each result.
// node test/matrix.mjs [filter]   e.g. "image>image" or "data"
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const DIR = 'test/out/fixtures/'
const [only, part = 1, parts = 1] = process.argv.slice(2)
const wanted = (k) => !only || only.split(',').some((o) => k.startsWith(o))
mkdirSync('test/out', { recursive: true })
const server = await createServer({ server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
const url = server.resolvedUrls.local[0] + 'test/harness.html'
const browser = await chromium.launch({ channel: 'chrome' })
const started = Date.now()

async function tab() {
  const context = await browser.newContext()
  // The dev server answers some file types with an empty reply, so samples come straight from disk.
  await context.route('**/samples/*', (r) => r.fulfill({ body: readFileSync(DIR + decodeURIComponent(r.request().url().split('/').pop())), contentType: 'application/octet-stream', headers: { 'Cross-Origin-Resource-Policy': 'same-origin' } }))
  const page = await context.newPage()
  page.setDefaultTimeout(0)
  await page.goto(url)
  await page.waitForFunction(() => 'go' in window)
  return page
}

/** Runs in the page. Each job is [from, to, fixture name]. */
async function work({ jobs, lanes, keep }) {
  const ascii = (b, n = 400) => String.fromCharCode(...b.subarray(0, n))
  const at = (b, s, i = 0) => ascii(b.subarray(i, i + s.length), s.length) === s
  const hex = (b, ...v) => v.every((x, i) => b[i] === x)
  const ftyp = (b) => at(b, 'ftyp', 4)
  const zip = (b) => at(b, 'PK')
  const words = (b) => new TextDecoder().decode(b)
  const signature = {
    jpg: (b) => hex(b, 0xff, 0xd8, 0xff), png: (b) => at(b, 'PNG', 1), apng: (b) => at(b, 'PNG', 1) && ascii(b).includes('acTL'), webp: (b) => at(b, 'WEBP', 8), gif: (b) => at(b, 'GIF8'),
    avif: (b) => ftyp(b) && ascii(b, 40).includes('avif'), tiff: (b) => at(b, 'II*') || at(b, 'MM\0'), bmp: (b) => at(b, 'BM'), ico: (b) => hex(b, 0, 0, 1, 0), cur: (b) => hex(b, 0, 0, 2, 0),
    jxl: (b) => hex(b, 0xff, 0x0a) || at(b, 'JXL ', 4), psd: (b) => at(b, '8BPS'), psb: (b) => at(b, '8BPS'), dds: (b) => at(b, 'DDS '), exr: (b) => hex(b, 0x76, 0x2f, 0x31, 0x01), hdr: (b) => at(b, '#?'),
    qoi: (b) => at(b, 'qoif'), jp2: (b) => at(b, 'jP', 4), j2k: (b) => hex(b, 0xff, 0x4f), eps: (b) => at(b, '%!PS'), ps: (b) => at(b, '%!PS'), pdf: (b) => at(b, '%PDF'),
    docx: zip, odt: zip, pptx: zip, epub: zip, epub2: zip, xlsx: zip, xlsm: zip, xlsb: zip, ods: zip, zip, xls: (b) => hex(b, 0xd0, 0xcf, 0x11, 0xe0), rtf: (b) => at(b, '{\\rtf'),
    mp4: ftyp, mov: ftyp, m4v: ftyp, f4v: ftyp, '3gp': ftyp, '3g2': ftyp, m4a: ftyp, m4r: ftyp, alac: ftyp, webm: (b) => hex(b, 0x1a, 0x45, 0xdf, 0xa3), mkv: (b) => hex(b, 0x1a, 0x45, 0xdf, 0xa3), mka: (b) => hex(b, 0x1a, 0x45, 0xdf, 0xa3),
    avi: (b) => at(b, 'AVI ', 8), wmv: (b) => hex(b, 0x30, 0x26, 0xb2, 0x75), asf: (b) => hex(b, 0x30, 0x26, 0xb2, 0x75), wma: (b) => hex(b, 0x30, 0x26, 0xb2, 0x75), flv: (b) => at(b, 'FLV'), ogv: (b) => at(b, 'OggS'), ogg: (b) => at(b, 'OggS'), opus: (b) => at(b, 'OggS'),
    mpg: (b) => hex(b, 0, 0, 1, 0xba), vob: (b) => hex(b, 0, 0, 1, 0xba), ts: (b) => b[0] === 0x47, mxf: (b) => hex(b, 6, 0x0e, 0x2b, 0x34), wav: (b) => at(b, 'WAVE', 8), aiff: (b) => at(b, 'AIFF', 8), flac: (b) => at(b, 'fLaC'), caf: (b) => at(b, 'caff'), au: (b) => at(b, '.snd'),
    wv: (b) => at(b, 'wvpk'), tta: (b) => at(b, 'TTA1'), w64: (b) => at(b, 'riff'), voc: (b) => at(b, 'Creative Voice'), ac3: (b) => hex(b, 0x0b, 0x77), eac3: (b) => hex(b, 0x0b, 0x77), mp2: (b) => b[0] === 0xff, mp3: (b) => at(b, 'ID3') || b[0] === 0xff, aac: (b) => b[0] === 0xff,
    '7z': (b) => at(b, '7z'), tgz: (b) => hex(b, 0x1f, 0x8b), tbz: (b) => at(b, 'BZh'), txz: (b) => at(b, '7zXZ', 1), tar: (b) => at(b, 'ustar', 257), woff: (b) => at(b, 'wOFF'), woff2: (b) => at(b, 'wOF2'), ttf: (b) => hex(b, 0, 1, 0, 0), otf: (b) => hex(b, 0, 1, 0, 0) || at(b, 'OTTO'),
    json: (b) => JSON.parse(words(b)) !== undefined, ipynb: (b) => 'cells' in JSON.parse(words(b)), vtt: (b) => at(b, 'WEBVTT'), html: (b) => /<!doctype html/i.test(words(b)), slides: (b) => /<!doctype html/i.test(words(b)),
  }
  const loaded = {}
  const results = []
  const queue = [...jobs]
  await Promise.all(Array.from({ length: lanes }, async () => {
    for (let job; (job = queue.shift());) {
      const [from, to, name] = job
      console.debug(`@ ${from}>${to}`)
      const t = performance.now()
      try {
        loaded[name] ??= fetch('/samples/' + name).then((r) => r.arrayBuffer())
        // Small pages keep thousands of page drawings quick; resolution has its own test.
        const run = window.go(name, new Uint8Array(await loaded[name]), from, to, { renderDpi: 40 })
        const r = await Promise.race([run, new Promise((_, no) => setTimeout(() => no(new Error('Took longer than 60 seconds')), 60000))])
        const b = r.files[0].bytes
        if (!b.length) throw new Error('empty file')
        if (signature[to] && !signature[to](b)) throw new Error('wrong signature: ' + JSON.stringify(ascii(b, 24)))
        const f = window.formats.find((x) => x.id === from), z = window.formats.find((x) => x.id === to)
        // Text formats must still carry the words from the sample.
        if (!signature[to] && ['doc', 'data', 'subs'].includes(z.engine) && f.family !== 'image' && !/Decant|Ada|DECANT/.test(words(b))) throw new Error('text was lost: ' + words(b).slice(0, 80))
        results.push({ from, to, ok: true, ms: Math.round(performance.now() - t), size: b.length, ...(keep ? { data: Array.from(b) } : {}) })
      } catch (e) { results.push({ from, to, ok: false, ms: Math.round(performance.now() - t), error: String(e.message ?? e).slice(0, 220) }) }
    }
  }))
  return results
}

const first = await tab()
const formats = await first.evaluate(() => window.formats)
const byId = Object.fromEntries(formats.map((f) => [f.id, f]))
const all = await first.evaluate(() => window.pairs().map(([a, b]) => [a.id, b.id]))

// A format without its own sample gets one written by Decant, which then has to read it back.
const files = () => Object.fromEntries(readdirSync(DIR).filter((n) => !n.startsWith('subs')).map((n) => [n.slice(0, n.indexOf('.')), n]))
let have = files()
const SEED = { image: 'png', document: 'md', data: 'csv', video: 'mp4', audio: 'wav', archive: 'zip', font: 'ttf' }
const missing = only !== 'samples' ? [] : formats.filter((f) => f.read && f.write && !have[f.id]).map((f) => [f.engine === 'subs' ? 'srt' : SEED[f.family], f.id])
const made = []
if (missing.length) {
  const groups = Object.values(Object.groupBy(missing, ([from]) => from))
  for (const r of (await Promise.all(groups.map(async (jobs) => { const p = await tab(); const out = await p.evaluate(work, { jobs: jobs.map(([a, b]) => [a, b, have[a]]), lanes: 4, keep: true }); await p.context().close(); return out }))).flat()) {
    if (r.ok) writeFileSync(`${DIR}${r.to}.${byId[r.to].exts[0]}`, Uint8Array.from(r.data))
    else made.push(r)
  }
  have = files()
}
for (const f of made) console.log(`no sample for ${f.to}: ${f.error}`)

if (only === 'samples') { console.log(`${Object.keys(have).length} samples ready, ${((Date.now() - started) / 1000).toFixed(0)}s`); process.exit(0) }

const kind = ([a, b]) => `${byId[a].family}>${byId[b].family}`
const jobs = all.filter((p) => wanted(kind(p)) && have[p[0]]).map(([a, b]) => {
  // Subtitles need a film that has some.
  const name = byId[a].family === 'video' && byId[b].engine === 'subs' ? (a === 'mkv' ? 'subs.mkv' : null) : have[a]
  return [a, b, name]
}).filter((j, i) => j[2] && i % parts === part - 1)

const heavy = (j) => { const a = byId[j[0]], b = byId[j[1]]; return a.engine === 'media' || b.engine === 'media' || a.engine === 'subs' ? 'media' : a.engine === 'doc' || a.engine === 'pdf' || b.family === 'document' ? 'doc' : 'light' }
const lanes = Object.groupBy(jobs, heavy)
const shards = []
const traced = (p) => { const last = []; let n = 0; p.where = () => `${n} jobs, ${((Date.now() - started) / 1000).toFixed(0)}s, last ${last.join(' ')}`; p.on('console', (m) => { if (m.text().startsWith('@')) { n++; last.push(m.text()); if (last.length > 4) last.shift() } }); return p }
for (const [name, list] of Object.entries(lanes)) {
  const count = Math.min({ media: 5, doc: 5, light: 4 }[name], Math.ceil(list.length / 8))
  for (let i = 0; i < count; i++) shards.push({ name, jobs: list.filter((_, k) => k % count === i) })
}
const results = (await Promise.all(shards.map(async (s) => {
  const p = traced(await tab())
  const r = await p.evaluate(work, { jobs: s.jobs, lanes: s.name === 'light' ? 4 : s.name === 'doc' ? 2 : 1 }).catch((e) => { console.log('CRASH after', p.where()); throw e })
  await p.context().close()
  return r
}))).flat()
await browser.close()
await server.close()

mkdirSync('test/out/parts', { recursive: true })
writeFileSync(`test/out/parts/${(only ?? 'all').replace(/\W+/g, '-')}-${part}.json`, JSON.stringify({ when: new Date().toISOString(), offered: all.length, noSample: formats.filter((f) => f.read && !have[f.id]).map((f) => f.id), results }))
const bad = results.filter((r) => !r.ok)
console.log(`${results.length} run, ${results.length - bad.length} passed, ${bad.length} failed, ${((Date.now() - started) / 1000).toFixed(0)}s`)
const groups = Object.groupBy(bad, (r) => r.error.replace(/\d+/g, '#').slice(0, 110))
for (const [e, l] of Object.entries(groups).sort((a, b) => b[1].length - a[1].length).slice(0, 25)) console.log(l.length, e, '|', l.slice(0, 6).map((r) => `${r.from}>${r.to}`).join(' '))
process.exit(0)
