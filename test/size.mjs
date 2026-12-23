// Holds every kind of file to a size and checks it really fits: node test/size.mjs [part] [parts]
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const [part = 0, parts = 1] = process.argv.slice(2).map(Number)
// from, to, limits in KB. "photo" is a detailed 12 megapixel picture, "film" 8 seconds of moving 720p with sound, "scan" a PDF of two photos.
const CASES = [
  ['photo', 'jpg', [3000, 500, 100, 20]], ['photo', 'webp', [500, 50]], ['photo', 'png', [2000, 200]], ['photo', 'pdf', [1000, 100]], ['photo', 'gif', [500]], ['photo', 'tiff', [1000]],
  ['scan', 'pdf', [3000, 800, 150]], ['paged', 'pdf', [800, 100]],
  ['film', 'mp4', [4000, 1000, 200]], ['film', 'webm', [1000, 200]], ['film', 'avi', [2000]], ['film', 'mp3', [200, 50]], ['film', 'gif', [1500]], ['film', 'webp', [800]],
  ['song', 'mp3', [500, 100, 40]], ['song', 'm4a', [100]], ['song', 'ogg', [150]], ['song', 'opus', [60]], ['song', 'wma', [200]], ['song', 'ac3', [200]], ['song', 'mp2', [200]],
].filter((_, i) => i % parts === part)
const server = await createServer({ server: { port: 0, host: '127.0.0.1', watch: null, hmr: false, headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
await page.goto(server.resolvedUrls.local[0] + 'test/harness.html')
await page.waitForFunction(() => 'go' in window)
await page.evaluate(async () => {
  const { convert } = await import('/src/convert.ts')
  const { format } = await import('/src/formats.ts')
  const { defaultsFor } = await import('/src/settings.ts')
  const draw = (w, h, t = 0) => {
    const c = new OffscreenCanvas(w, h), p = c.getContext('2d')
    for (let i = 0; i < 900; i++) { const a = i * 2.4 + t, r = Math.sqrt(i / 900); p.fillStyle = `hsl(${(i * 47) % 360} 70% ${30 + (i % 50)}%)`; p.beginPath(); p.arc(w / 2 + Math.cos(a) * r * w / 2, h / 2 + Math.sin(a) * r * h / 2, w / 22, 0, 7); p.fill() }
    const d = p.getImageData(0, 0, w, h); let n = 7
    for (let i = 0; i < d.data.length; i += 4) { n = (n * 1103515245 + 12345) & 0x7fffffff; const v = (n >> 16) % 24 - 12; d.data[i] += v; d.data[i + 1] += v; d.data[i + 2] += v }
    p.putImageData(d, 0, 0)
    return c
  }
  const wav = (secs) => {
    const rate = 44100, n = rate * secs, b = new DataView(new ArrayBuffer(44 + n * 4)), w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)))
    w(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 4, true)
    for (let i = 0; i < n; i++) for (const c of [0, 1]) b.setInt16(44 + i * 4 + c * 2, 9000 * Math.sin(i * (0.03 + c * 0.004) * (1 + Math.floor(i / 11025) % 5)) + (Math.random() - 0.5) * 6000, true)
    return new Blob([b.buffer])
  }
  const make = {
    photo: async () => ['jpg', await draw(4032, 3024).convertToBlob({ type: 'image/jpeg', quality: 0.95 })],
    song: async () => ['wav', wav(30)],
    scan: async () => {
      const { picturesToPdf } = await import('/src/engines/pdf.ts')
      const pictures = []
      for (const type of ['image/jpeg', 'image/png']) { pictures.push({ jpeg: type === 'image/jpeg', bytes: new Uint8Array(await (await draw(1600, 2200, type.length).convertToBlob({ type, quality: 0.95 })).arrayBuffer()) }) }
      return ['pdf', new Blob([await picturesToPdf(pictures, { picturePaper: 'a4', pictureMargin: 0 })])]
    },
    paged: async () => {
      const b = new Uint8Array(await (await draw(1600, 1100).convertToBlob({ type: 'image/png' })).arrayBuffer())
      let t = ''; for (let i = 0; i < b.length; i += 9000) t += String.fromCharCode(...b.subarray(i, i + 9000))
      return ['html', new Blob([`<h1>Report</h1><p>These words must survive.</p><img src="data:image/png;base64,${btoa(t)}">`])]
    },
    film: async () => {
      const { FFmpeg } = await import('/node_modules/@ffmpeg/ffmpeg/dist/esm/index.js')
      const ff = new FFmpeg()
      await ff.load({ coreURL: '/node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js', wasmURL: '/node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm' })
      await ff.exec('-f lavfi -i testsrc2=s=1280x720:r=24:d=8,noise=alls=3:allf=t -f lavfi -i sine=f=330:d=8 -c:v libx264 -preset ultrafast -crf 27 -c:a aac -b:a 160k -ac 2 -pix_fmt yuv420p f.mp4'.split(' '))
      return ['mp4', new Blob([await ff.readFile('f.mp4')])]
    },
  }
  const cache = {}
  window.fit = async (kind, to, more) => {
    const [ext, blob] = await (cache[kind] ??= make[kind]())
    const from = format(ext), T = format(to), t = performance.now()
    try {
      const r = await convert(new File([blob], `x.${ext}`), from, T, { ...defaultsFor(from, T), ...more }, () => {}, new AbortController().signal)
      const b = r.outputs[0].blob
      let look = ''
      if (['jpg', 'webp', 'png', 'gif'].includes(to)) { const i = await createImageBitmap(b); look = `${i.width}x${i.height}` }
      if (to === 'pdf') {
        const pages = await convert(new File([b], 'y.pdf'), T, format('png'), { ...defaultsFor(T, format('png')), renderDpi: 40 }, () => {}, new AbortController().signal)
        const i = await createImageBitmap(pages.outputs.at(-1).blob), c = new OffscreenCanvas(i.width, i.height), p = c.getContext('2d'); p.drawImage(i, 0, 0)
        const d = p.getImageData(0, 0, i.width, i.height).data; const seen = new Set(); for (let k = 0; k < d.length; k += 400) seen.add((d[k] >> 5) * 64 + (d[k + 1] >> 5) * 8 + (d[k + 2] >> 5))
        look = `${pages.outputs.length} pages, ${seen.size} colors`
        if (kind === 'paged') { const words = await convert(new File([b], 'y.pdf'), T, format('txt'), defaultsFor(T, format('txt')), () => {}, new AbortController().signal); if (!/must survive/.test(await words.outputs[0].blob.text())) return { error: 'the words are gone' } }
        if (seen.size < 20) return { error: 'the pictures are gone, ' + look }
      }
      if (['mp4', 'webm'].includes(to)) { const v = document.createElement('video'); v.src = URL.createObjectURL(b); await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('does not play')) }); look = `${v.videoWidth}x${v.videoHeight}, ${v.duration.toFixed(1)} s` }
      return { size: b.size, was: blob.size, look, ms: Math.round(performance.now() - t) }
    } catch (e) { return { error: e.message } }
  }
})
const out = []
const say = (name, ok, detail) => { out.push({ name, ok, detail }); console.log(ok ? 'ok  ' : 'FAIL', name, detail) }
for (const [kind, to, limits] of CASES) {
  for (const limitKB of limits) {
    const r = await page.evaluate(([k, t, limitKB]) => window.fit(k, t, { size: 'limit', limitKB }), [kind, to, limitKB])
    say(`${kind} to ${to} under ${limitKB} KB`, r.size <= limitKB * 1000, r.error ?? `${Math.round(r.size / 1000)} KB (${Math.round(r.size / limitKB / 10)}% of it), was ${Math.round(r.was / 1000)} KB, ${r.look} ${r.ms} ms`)
  }
  const three = []
  for (const size of ['quality', 'small', 'tiny']) three.push(await page.evaluate(([k, t, size]) => window.fit(k, t, { size }), [kind, to, size]))
  say(`${kind} to ${to}: normal, small, tiny`, three[0].size > three[1].size && three[1].size > three[2].size, three.map((r) => r.error ?? `${Math.round(r.size / 1000)} KB`).join(' > '))
}
if (part === 0) {
  const r = await page.evaluate(() => window.fit('photo', 'jpg', { size: 'limit', limitKB: 20, shrink: false }))
  say('a limit that can’t be met says so', /can’t get under 20 KB.*smallest it reached was/.test(r.error ?? ''), r.error ?? r.size)
}
mkdirSync('test/out/size', { recursive: true })
writeFileSync(`test/out/size/${part}.json`, JSON.stringify(out))
await browser.close(); await server.close(); process.exit(out.some((o) => !o.ok) ? 1 : 0)
