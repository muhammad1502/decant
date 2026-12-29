// Compares the browser's own converters with the full engines on large files: node test/bench.mjs [phone]
// "phone" uses the one-core video engine, as the Android app has to.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import createCore from '../node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js'

const DIR = 'test/out/bench/'
mkdirSync(DIR, { recursive: true })
if (!existsSync(DIR + 'song.wav')) {
  const dir = process.cwd().replaceAll('\\', '/') + '/node_modules/@ffmpeg/core/dist/esm/'
  const ff = await createCore({ wasmBinary: readFileSync(dir + 'ffmpeg-core.wasm'), locateFile: (p) => dir + p })
  const make = async (name, ...args) => { await ff.exec('-y', ...args, name); if (ff.ret) throw new Error(name); ff.reset(); writeFileSync(DIR + name, ff.FS.readFile(name)) }
  const film = ['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=6', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-c:a', 'aac']
  await make('film.mov', ...film)
  await make('song.wav', '-f', 'lavfi', '-i', 'anoisesrc=color=pink:duration=180:sample_rate=44100', '-ac', '2')
}
const server = await createServer({ server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext()
await context.route('**/samples/*', (r) => r.fulfill({ body: readFileSync(DIR + r.request().url().split('/').pop()), headers: { 'Cross-Origin-Resource-Policy': 'same-origin' } }))
const page = await context.newPage()
page.setDefaultTimeout(0)
if (process.argv[2] === 'phone') await page.addInitScript(() => { window.DecantAndroid = {} })
await page.goto(server.resolvedUrls.local[0] + 'test/harness.html')
await page.waitForFunction(() => 'go' in window)
const rows = await page.evaluate(async () => {
  const c = Object.assign(document.createElement('canvas'), { width: 4000, height: 3000 }), x = c.getContext('2d')
  for (let i = 0; i < 6000; i++) { x.fillStyle = `hsl(${(i * 37) % 360} 60% ${30 + (i % 50)}%)`; x.beginPath(); x.arc((i * 997) % 4000, (i * 613) % 3000, 20 + (i % 90), 0, 7); x.fill() }
  const photo = async (type) => new Uint8Array(await (await new Promise((r) => c.toBlob(r, type, 0.92))).arrayBuffer())
  const load = async (n) => new Uint8Array(await (await fetch('/samples/' + n)).arrayBuffer())
  const jpg = await photo('image/jpeg'), png = await photo('image/png'), film = await load('film.mov'), song = await load('song.wav')
  const rows = []
  // Each of these "full" settings changes nothing you can see, but only the full engine accepts it.
  for (const [name, bytes, from, to, full, more = {}] of [
    ['12 MP photo', jpg, 'jpg', 'png', { effort: 5 }], ['12 MP photo', jpg, 'jpg', 'webp', { effort: 5 }], ['12 MP photo', png, 'png', 'jpg', { chroma: '422' }], ['12 MP photo to a small file', jpg, 'jpg', 'webp', { effort: 5 }, { size: 'small' }],
    ['12 MP photo', jpg, 'jpg', 'pdf', { sharpen: 0.01 }],
    ['1080p film, 6 s', film, 'mov', 'mp4', { volume: 101 }], ['1080p film turned', film, 'mov', 'mp4', { volume: 101 }, { rotate: '90' }], ['1080p film to a small file', film, 'mov', 'mp4', { volume: 101 }, { size: 'small' }], ['1080p film, 6 s', film, 'mov', 'webm', { volume: 101 }],
    ['3 minute song', song, 'wav', 'mp3', { volume: 101 }], ['3 minute song', song, 'wav', 'm4a', { volume: 101 }],
  ]) {
    const time = async (m) => { const out = []; let size = 0; for (let i = 0; i < 2; i++) { const t = performance.now(); size = (await window.go('a.' + from, bytes, from, to, m)).files[0].bytes.length; out.push(Math.round(performance.now() - t)) } return { first: out[0], again: out[1], kB: Math.round(size / 1000) } }
    const a = await time(more), b = await time({ ...more, ...full })
    rows.push({ job: `${name}, ${from} to ${to}`, 'browser first ms': a.first, 'again ms': a.again, kB: a.kB, 'engine first ms': b.first, 'engine again ms': b.again, 'engine kB': b.kB })
  }
  return rows
})
console.table(rows)
writeFileSync('test/out/bench.json', JSON.stringify(rows, null, 1))
await browser.close()
process.exit(0)
