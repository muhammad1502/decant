// Samples with something for every setting to act on: rotation, metadata, transparency, plain edges, long text, blank rows.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { ColorProfile, Density, DensityUnit, MagickColor, MagickFormat, MagickImage, Orientation, initializeImageMagick } from '@imagemagick/magick-wasm'
import { createRequire } from 'node:module'
import { PDFDocument } from '@cantoo/pdf-lib'
import createCore from '../node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js'
import XLSX from 'xlsx'
const icc = 'C:/Windows/System32/spool/drivers/color/sRGB Color Space Profile.icm'
const out = 'test/out/fixtures/rich-'
await initializeImageMagick(readFileSync(createRequire(import.meta.url).resolve('@imagemagick/magick-wasm/magick.wasm')))
const save = (name, f) => (d) => writeFileSync(out + name, d)
const make = (alpha) => {
  const img = MagickImage.create(new MagickColor(alpha ? '#00000000' : '#506070'), 160, 100)
  img.getPixels((p) => { for (let y = 10; y < 80; y++) for (let x = 12; x < 130; x++) p.setPixel(x, y, alpha ? [70 + x / 2, 90 + y, 120 + ((x * y) % 40), x < 60 ? 128 : 255] : [70 + x / 2, 90 + y, 120 + ((x * y) % 40)]) })
  img.orientation = Orientation.RightTop
  // One changed byte in its name, because writers skip the exact standard profile.
  if (existsSync(icc)) { const p = readFileSync(icc); const at = p.indexOf('IEC61966'); if (at > 0) p[at] = 88; img.setProfile(new ColorProfile(p)) }
  img.setAttribute('comment', 'Decant sample comment')
  img.density = new Density(96, DensityUnit.PixelsPerInch)
  return img
}
for (const [name, f, a] of [['png.png', 'Png', true], ['jpg.jpg', 'Jpeg', false], ['psd.psd', 'Psd', true]]) make(a).write(MagickFormat[f], save(name))
{
  const jpg = readFileSync(out + 'jpg.jpg')
  const tiff = Buffer.from('49492a0008000000020012010300010000000600000031010200070000002600000000000000446563616e7400', 'hex')
  const body = Buffer.concat([Buffer.from('Exif\0\0'), tiff])
  writeFileSync(out + 'jpg.jpg', Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255]), body, jpg.subarray(2)]))
}
writeFileSync(out + 'svg.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100"><path d="M20 20h90v20H50v40H20z" fill="#cb7a68"/><path d="M60 60h40l20 20H60z" fill="#86c2ab" opacity=".6"/></svg>')
const long = 'A long paragraph with several words so that wrapping, justified text and columns all have something to act on. '.repeat(5)
writeFileSync(out + 'md.md', `# One\n\n${long} See [a link](https://example.com).\n\n## Two\n\n${long}\n\n### Three\n\n\`\`\`python\ndef add(a, b):\n    return a + b  # comment\n\`\`\`\n\n- first\n- second\n`)
writeFileSync(out + 'csv.csv', 'name;x,code,amount\nAda,00123,12.50\n,,\nLin,00045,7\n')
const book = XLSX.utils.book_new()
XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['b', 'a', 'when'], ['Ada', 12.5, new Date('2026-01-15')], [null, null, null], ['Lin', 7, new Date('2026-02-20')]]), 'First')
XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['z'], [1]]), 'Second')
writeFileSync(out + 'xlsx.xlsx', XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }))
writeFileSync(out + 'json.json', JSON.stringify([{ b: { d: 1, c: [1, { e: 2 }] }, a: 'x' }, { b: { d: 3, c: [] }, a: 'y' }]))
const pdf = await PDFDocument.create()
pdf.setTitle('Decant sample'); pdf.setAuthor('Sample author')
for (let p = 1; p <= 3; p++) { const page = pdf.addPage([400, 300]); page.drawText(`Page ${p}. ${long}`, { x: 40, y: 250, size: 11, maxWidth: 300, lineHeight: 14 }) }
writeFileSync(out + 'pdf.pdf', await pdf.save())
const dir = process.cwd().replaceAll('\\', '/') + '/node_modules/@ffmpeg/core/dist/esm/'
const ff = await createCore({ wasmBinary: readFileSync(dir + 'ffmpeg-core.wasm'), locateFile: (p) => dir + p })
let log = []
ff.setLogger((d) => log.push(d.message))
ff.FS.writeFile('cover.png', readFileSync('test/out/fixtures/png.png'))
const tags = ['-metadata', 'title=Decant sample', '-metadata', 'artist=Sample artist']
async function media(name, ...args) { log = []; await ff.exec('-y', ...args, ...tags, name); if (ff.ret) throw new Error(name + log.slice(-3)); ff.reset(); writeFileSync(out + name, ff.FS.readFile(name)) }
const pic = ['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=20:duration=3'], tone = ['-f', 'lavfi', '-i', 'aevalsrc=if(lt(t\\,0.4)\\,0\\,0.3*sin(440*6.28*t)+0.2*sin(90*6.28*t)+0.1*sin(6000*6.28*t))|0.2*sin(700*6.28*t)*gt(t\\,0.4):s=44100:d=3']
await media('mp4.mp4', ...pic, ...tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac')
await media('gif.gif', '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=5:duration=1')
await media('wav.wav', ...tone)
for (const [n, c] of [['mp3.mp3', 'libmp3lame'], ['flac.flac', 'flac']]) await media(n, ...tone, '-i', 'cover.png', '-map', '0:a', '-map', '1:v', '-c:v', 'copy', '-disposition:v', 'attached_pic', '-c:a', c)
console.log('ok'); process.exit(0)
