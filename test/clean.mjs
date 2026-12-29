// Checks Clean and the read-back of finished files, in real Chrome: node test/clean.mjs
// Builds its own samples: the seed JPEG, PNG, GIF and MP4 with location, camera, AI and author details added.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const DIR = 'test/out/fixtures/'
const OUT = 'test/out/clean/'
mkdirSync(OUT, { recursive: true })
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail) }); if (!ok) console.log('FAIL', name, detail) }

// ---- Samples -----------------------------------------------------------------

const ascii = (s) => Buffer.from(s, 'latin1')
const be16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b }
const be32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b }
const crcTable = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const AI = 'a fox in snow\nSteps: 20, Sampler: Euler a, CFG scale: 7, Seed: 42'

/** A big-endian TIFF block: camera, date, AI settings in the user comment, and GPS. */
function exif() {
  const entries = (list, dataAt) => {
    const head = [be16(list.length)], data = []
    let at = dataAt + 2 + list.length * 12 + 4
    for (const [tag, type, value] of list) {
      const raw = type === 2 ? ascii(value + '\0') : type === 7 ? value : type === 5 ? Buffer.concat(value.map(([a, b]) => Buffer.concat([be32(a), be32(b)]))) : be32(value)
      const count = type === 5 ? value.length : raw.length / (type === 4 ? 4 : 1)
      const inline = raw.length <= 4
      head.push(be16(tag), be16(type), be32(type === 4 ? 1 : count), inline ? Buffer.concat([raw, Buffer.alloc(4 - raw.length)]) : be32(at))
      if (!inline) { data.push(raw, Buffer.alloc(raw.length & 1)); at += raw.length + (raw.length & 1) }
    }
    head.push(be32(0))
    return Buffer.concat([...head, ...data])
  }
  const comment = Buffer.concat([ascii('UNICODE\0'), Buffer.from(AI, 'utf16le').swap16()])
  const ifd0At = 8
  const ifd0Len = (list) => entries(list, ifd0At).length
  const base = [[0x010f, 2, 'Apple'], [0x0110, 2, 'iPhone 15 Pro'], [0x013b, 2, 'Jane Private']]
  const size0 = ifd0Len([...base, [0x8769, 4, 0], [0x8825, 4, 0]])
  const exifAt = ifd0At + size0
  const exifList = [[0x9003, 2, '2024:05:01 10:11:12'], [0x9286, 7, comment]]
  const gpsAt = exifAt + entries(exifList, exifAt).length
  const gpsList = [[1, 2, 'N'], [2, 5, [[33, 1], [41, 1], [0, 1]]], [3, 2, 'E'], [4, 5, [[73, 1], [3, 1], [0, 1]]]]
  return Buffer.concat([ascii('MM\0*'), be32(8), entries([...base, [0x8769, 4, exifAt], [0x8825, 4, gpsAt]], ifd0At), entries(exifList, exifAt), entries(gpsList, gpsAt)])
}
const XMP = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><dc:creator><rdf:Seq><rdf:li>Jane Private</rdf:li></rdf:Seq></dc:creator><photoshop:City>Islamabad</photoshop:City><xmp:CreatorTool>Midjourney 6</xmp:CreatorTool></rdf:Description></rdf:RDF></x:xmpmeta>'
const app = (marker, payload) => Buffer.concat([Buffer.from([0xff, marker]), be16(payload.length + 2), payload])

function jpeg() {
  const src = readFileSync(DIR + 'jpg.jpg')
  const segs = [
    app(0xe1, Buffer.concat([ascii('Exif\0\0'), exif()])),
    app(0xe1, Buffer.concat([ascii('http://ns.adobe.com/xap/1.0/\0'), ascii(XMP)])),
    app(0xeb, Buffer.concat([ascii('JP\0\x01\0\0\0\x01'), ascii('\0\0\0\x20jumbc2pa'), ascii('claim_generator'), Buffer.from([0x6c]), ascii('Adobe_Firefl')])),
    app(0xfe, ascii('shot at home')),
  ]
  return Buffer.concat([src.subarray(0, 2), ...segs, src.subarray(2), ascii('TRAILER-DATA-AFTER-THE-IMAGE')])
}
function png() {
  const src = readFileSync(DIR + 'png.png')
  const chunk = (type, data) => Buffer.concat([be32(data.length), ascii(type), data, be32(crc(Buffer.concat([ascii(type), data])))])
  const at = src.indexOf('IDAT') - 4
  return Buffer.concat([src.subarray(0, at), chunk('tEXt', ascii('parameters\0' + AI)), chunk('iTXt', Buffer.concat([ascii('XML:com.adobe.xmp\0\0\0\0\0'), ascii(XMP)])), chunk('eXIf', exif()), src.subarray(at)])
}
function gif() {
  const src = readFileSync(DIR + 'gif.gif')
  const comment = ascii('made on Jane laptop')
  return Buffer.concat([src.subarray(0, src.length - 1), Buffer.from([0x21, 0xfe, comment.length]), comment, Buffer.from([0, 0x3b])])
}
/** The seed MP4 keeps its index (moov) at the end, so user data can be added to it without moving any media. */
function mp4() {
  const src = readFileSync(DIR + 'mp4.mp4')
  const moov = src.indexOf('moov') - 4
  const item = (type, text) => { const t = Buffer.from(text); return Buffer.concat([be32(12 + t.length), Buffer.from(type, 'latin1'), be16(t.length), be16(0x15c7), t]) }
  const udta = Buffer.concat([item('\xa9xyz', '+33.6900+073.0500/'), item('\xa9mak', 'Samsung'), item('\xa9mod', 'SM-S918B')])
  const box = Buffer.concat([be32(8 + udta.length), ascii('udta'), udta])
  const head = Buffer.from(src.subarray(moov, moov + 8))
  head.writeUInt32BE(src.readUInt32BE(moov) + box.length)
  if (moov + src.readUInt32BE(moov) !== src.length) throw new Error('moov is not last')
  return Buffer.concat([src.subarray(0, moov), head, src.subarray(moov + 8), box])
}
const samples = { 'meta.jpg': jpeg(), 'meta.png': png(), 'meta.gif': gif(), 'meta.mp4': mp4() }
for (const [n, b] of Object.entries(samples)) writeFileSync(OUT + n, b)

// ---- In Chrome ---------------------------------------------------------------

const server = await createServer({ server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
page.on('pageerror', (e) => check('no page errors', false, e.message))
await page.goto(server.resolvedUrls.local[0] + 'test/harness.html')
await page.waitForFunction(() => 'go' in window && 'inspect' in window)

const inspect = (b, id) => page.evaluate(([b, id]) => window.inspect(new Uint8Array(b), id), [[...b], id])
const go = (name, b, from, to, more = {}) => page.evaluate(([n, b, f, t, m]) => window.go(n, b, f, t, m), [name, [...b], from, to, more])
const keys = (r) => r.groups.map((g) => g.key).filter((k) => k !== 'icc')
const bytesOf = (o) => Buffer.from(Object.values(o.bytes))

for (const [name, id, wanted] of [['meta.jpg', 'jpg', ['gps', 'camera', 'dates', 'author', 'ai', 'c2pa', 'comment', 'thumb']], ['meta.png', 'png', ['gps', 'camera', 'dates', 'author', 'ai']], ['meta.gif', 'gif', ['comment']], ['meta.mp4', 'mp4', ['gps', 'camera']]]) {
  const found = await inspect(samples[name], id)
  check(`${name}: finds what was put in`, wanted.every((k) => keys(found).includes(k)), keys(found).join(','))

  const all = await go(name, samples[name], id, id === 'mp4' ? 'clean-video' : 'clean', { rename: false })
  const out = bytesOf(all.files[0])
  writeFileSync(OUT + 'clean-' + name, out)
  const after = await inspect(out, id)
  check(`${name}: Clean leaves nothing`, keys(after).length === 0, keys(after).join(','))
  check(`${name}: Clean keeps the name`, all.files[0].name === name, all.files[0].name)
  const renamed = await go(name, samples[name], id, id === 'mp4' ? 'clean-video' : 'clean', { rename: true })
  check(`${name}: gets a random name, with its own ending`, new RegExp(`^(photo|video)-[0-9a-f]{8}\\.${id}$`).test(renamed.files[0].name), renamed.files[0].name)
  if (id === 'jpg') {
    const sos = (b) => b.subarray(b.indexOf(Buffer.from([0xff, 0xda])), b.lastIndexOf(Buffer.from([0xff, 0xd9])) + 2)
    check('meta.jpg: picture data is byte for byte the same', Buffer.compare(sos(out), sos(samples[name])) === 0)
    check('meta.jpg: data after the picture is gone', !out.includes('TRAILER-DATA'))
  }
  if (id === 'mp4') check('meta.mp4: same size, nothing re-encoded', out.length === samples[name].length && Buffer.compare(out.subarray(40, 25381), samples[name].subarray(40, 25381)) === 0)

  const loc = await go(name, samples[name], id, id === 'mp4' ? 'clean-video' : 'clean', { remove: 'location' })
  const left = keys(await inspect(bytesOf(loc.files[0]), id))
  check(`${name}: Location only takes location`, !left.includes('gps') && wanted.filter((k) => !['gps', 'c2pa', 'thumb', 'comment'].includes(k) && k !== 'author').every((k) => left.includes(k)), left.join(','))
}

// Drawn again: the formats that can't be cleaned in place, and any picture when asked.
const looks = (b) => page.evaluate(async (b) => { const m = await createImageBitmap(new Blob([new Uint8Array(b)])); const c = new OffscreenCanvas(m.width, m.height), x = c.getContext('2d'); x.drawImage(m, 0, 0); return { w: m.width, h: m.height, d: [...x.getImageData(0, 0, m.width, m.height).data] } }, [...b])
const apart = (a, b) => { let s = 0, n = 0; for (let i = 0; i < a.d.length; i++) if (i % 4 < 3) { s += (a.d[i] - b.d[i]) ** 2; n++ } return Math.sqrt(s / n) }
for (const [file, id, ext] of [['avif.avif', 'avif', 'avif'], ['tiff.tif', 'tiff', 'png'], ['bmp.bmp', 'bmp', 'png'], ['ico.ico', 'ico', 'png']]) {
  const src = readFileSync(DIR + file)
  const r = await go(file, src, id, 'clean', { rename: false })
  const out = bytesOf(r.files[0]), left = keys(await inspect(out, ext))
  check(`${file}: drawn again as ${ext}, with nothing left`, r.files[0].name === `${file.split('.')[0]}.${ext}` && !left.length && (await looks(out)).w > 0, `${r.files[0].name} ${left}`)
}
const original = await looks(samples['meta.png'])
const redrawn = bytesOf((await go('meta.png', samples['meta.png'], 'png', 'clean', { redraw: true })).files[0])
check('meta.png: drawn again with every pixel the same', keys(await inspect(redrawn, 'png')).length === 0 && apart(original, await looks(redrawn)) === 0)
const kept = keys(await inspect(bytesOf((await go('meta.jpg', samples['meta.jpg'], 'jpg', 'clean', { redraw: true, remove: 'location' })).files[0]), 'jpg'))
check('meta.jpg: drawn again, Location only keeps the camera and dates', !kept.includes('gps') && ['camera', 'dates', 'author'].every((k) => kept.includes(k)), kept.join())
const smart = bytesOf((await go('meta.jpg', samples['meta.jpg'], 'jpg', 'clean', { redraw: true })).files[0]), top = bytesOf((await go('meta.jpg', samples['meta.jpg'], 'jpg', 'clean', { redraw: true, redrawQuality: '95' })).files[0])
const first = await looks(samples['meta.jpg']), again = await looks(smart), y = (p) => { const o = []; for (let i = 0; i < p.d.length; i += 4) o.push(0.299 * p.d[i] + 0.587 * p.d[i + 1] + 0.114 * p.d[i + 2]); return o }
const ya = y(first), yb = y(again), db = 10 * Math.log10(65025 / (ya.reduce((s, v, i) => s + (v - yb[i]) ** 2, 0) / ya.length))
check('Smart quality is smaller than 95% and still measures as the same', smart.length < top.length && db > 41.5, `${smart.length} < ${top.length}, ${db.toFixed(1)} dB`)
const marked = await looks(bytesOf((await go('meta.png', samples['meta.png'], 'png', 'clean', { redraw: true, fingerprint: true })).files[0]))
check('Change the fingerprint: a little smaller, no empty corners', marked.w < original.w && marked.w > original.w * 0.96 && [0, (marked.w - 1) * 4, marked.d.length - 4].every((i) => marked.d[i + 3] === 255) , `${original.w} to ${marked.w}`)

// A conversion with "Remove metadata" on is read back, and what the converter missed is taken out.
const png2jpg = await go('meta.png', samples['meta.png'], 'png', 'jpg')
const read = await page.evaluate((b) => window.check(new Uint8Array(b), 'jpg'), [...bytesOf(png2jpg.files[0])])
check('PNG to JPG: nothing left after the read-back', read && read.left.length === 0, read && read.left.join(','))
const jpg2webp = await go('meta.jpg', samples['meta.jpg'], 'jpg', 'webp')
const read2 = await page.evaluate((b) => window.check(new Uint8Array(b), 'webp'), [...bytesOf(jpg2webp.files[0])])
check('JPG to WebP: nothing left after the read-back', read2 && read2.left.length === 0, read2 && read2.left.join(','))

const passed = results.filter((r) => r.ok).length
console.log(`clean: ${passed}/${results.length}`)
writeFileSync('test/out/clean.json', JSON.stringify(results, null, 1))
await browser.close(); await server.close()
process.exit(passed === results.length ? 0 : 1)
