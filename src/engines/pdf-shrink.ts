import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, decodePDFRawStream } from '@cantoo/pdf-lib'
import { sizeText } from './size-text'
import type { Settings } from '../settings'
import type { Stage } from './fetch'

/** How far each picture is taken down, from barely to severely: scale, then JPEG quality. */
const LEVELS = [[1, 0.85], [1, 0.7], [0.8, 0.65], [0.65, 0.6], [0.5, 0.55], [0.4, 0.45], [0.3, 0.4], [0.2, 0.35], [0.12, 0.3]] as const
const name = (n: string) => PDFName.of(n)

/** Colors in each dot, or 0 for a kind of color a JPEG can't stand in for. */
function channels(dict: PDFDict): number {
  const space = dict.lookup(name('ColorSpace'))
  if (space === name('DeviceRGB')) return 3
  if (space === name('DeviceGray')) return 1
  if (!(space instanceof PDFArray)) return 0
  const kind = space.lookup(0)
  if (kind === name('CalRGB')) return 3
  if (kind === name('CalGray')) return 1
  const profile = kind === name('ICCBased') ? space.lookup(1) : undefined
  const n = profile instanceof PDFRawStream ? profile.dict.lookup(name('N')) : undefined
  const count = n instanceof PDFNumber ? n.asNumber() : 0
  return count === 1 || count === 3 ? count : 0
}

/** PDF readers ignore a photo's own rotation note, and the browser follows it, so it is taken out. */
function withoutNotes(jpeg: Uint8Array): Uint8Array {
  const keep = [jpeg.subarray(0, 2)]
  let i = 2
  while (i + 4 <= jpeg.length && jpeg[i] === 0xff && jpeg[i + 1] !== 0xda) {
    const next = i + 2 + ((jpeg[i + 2] << 8) | jpeg[i + 3])
    if (jpeg[i + 1] !== 0xe1) keep.push(jpeg.subarray(i, next))
    i = next
  }
  keep.push(jpeg.subarray(i))
  const out = new Uint8Array(keep.reduce((n, k) => n + k.length, 0))
  let at = 0
  for (const k of keep) { out.set(k, at); at += k.length }
  return out
}

/** Undoes the PNG filters that PDF writers use to pack pictures tighter. */
function unfilter(data: Uint8Array, row: number, height: number, step: number): Uint8Array | null {
  if (data.length < (row + 1) * height) return null
  const out = new Uint8Array(row * height)
  for (let y = 0; y < height; y++) {
    const kind = data[y * (row + 1)], from = y * (row + 1) + 1, to = y * row
    if (kind > 4) return null
    for (let x = 0; x < row; x++) {
      const a = x >= step ? out[to + x - step] : 0, b = y ? out[to + x - row] : 0, c = x >= step && y ? out[to + x - row - step] : 0
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c)
      out[to + x] = data[from + x] + (kind === 1 ? a : kind === 2 ? b : kind === 3 ? (a + b) >> 1 : kind === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0)
    }
  }
  return out
}

async function picture(stream: PDFRawStream, width: number, height: number, n: number): Promise<ImageBitmap | null> {
  const get = (k: string) => { const v = stream.dict.lookup(name(k)); return v instanceof PDFArray ? (v.size() === 1 ? v.lookup(0) : v) : v }
  const filter = get('Filter')
  if (filter === name('DCTDecode')) return createImageBitmap(new Blob([withoutNotes(stream.contents) as BlobPart]))
  if (filter !== name('FlateDecode')) return null
  let data: Uint8Array | null = decodePDFRawStream(stream).decode()
  const parms = get('DecodeParms')
  const kind = parms instanceof PDFDict ? parms.lookup(name('Predictor')) : undefined
  const predictor = kind instanceof PDFNumber ? kind.asNumber() : 1
  if (predictor >= 10) data = unfilter(data, width * n, height, n)
  else if (predictor !== 1) return null
  if (!data || data.length < width * height * n) return null
  const dots = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    dots[i * 4] = data[i * n]; dots[i * 4 + 1] = data[i * n + (n === 3 ? 1 : 0)]; dots[i * 4 + 2] = data[i * n + (n === 3 ? 2 : 0)]; dots[i * 4 + 3] = 255
  }
  return createImageBitmap(new ImageData(dots, width, height))
}

/** Makes a PDF smaller by packing its pictures harder. Words, fonts and lines stay exactly as they were. */
export async function shrinkPdf(bytes: Uint8Array, s: Settings, stage: Stage, signal: AbortSignal): Promise<Uint8Array> {
  const limit = s.limitKB * 1000
  if (s.size === 'quality' || (s.size === 'limit' && bytes.length <= limit)) return bytes
  const doc = await PDFDocument.load(bytes, { updateMetadata: false })
  const objects = doc.context.enumerateIndirectObjects()
  const masks = new Set<unknown>()
  for (const [, o] of objects) if (o instanceof PDFRawStream) masks.add(o.dict.get(name('SMask')))
  const found: { ref: PDFRef; stream: PDFRawStream; width: number; height: number; n: number }[] = []
  for (const [ref, o] of objects) {
    if (!(o instanceof PDFRawStream) || o.dict.lookup(name('Subtype')) !== name('Image') || masks.has(ref)) continue
    if (['ImageMask', 'Mask', 'Decode'].some((k) => o.dict.has(name(k)))) continue
    const size = (k: string) => { const v = o.dict.lookup(name(k)); return v instanceof PDFNumber ? v.asNumber() : 0 }
    const width = size('Width'), height = size('Height'), n = channels(o.dict)
    if (n && size('BitsPerComponent') === 8 && width * height > 4096) found.push({ ref, stream: o, width, height, n })
  }

  const at = async (level: number) => {
    const [scale, quality] = LEVELS[level]
    for (const [i, f] of found.entries()) {
      signal.throwIfAborted()
      stage('Packing pictures', i / found.length)
      doc.context.assign(f.ref, f.stream)
      const bitmap = await picture(f.stream, f.width, f.height, f.n).catch(() => null)
      if (!bitmap) continue
      const width = Math.max(1, Math.round(f.width * scale)), height = Math.max(1, Math.round(f.height * scale))
      const canvas = new OffscreenCanvas(width, height)
      const pen = canvas.getContext('2d')!
      pen.imageSmoothingQuality = 'high'
      pen.drawImage(bitmap, 0, 0, width, height)
      bitmap.close()
      const packed = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality })).arrayBuffer())
      if (packed.length >= f.stream.contents.length) continue
      const dict = f.stream.dict.clone(doc.context)
      dict.delete(name('DecodeParms'))
      for (const [k, v] of [['Filter', name('DCTDecode')], ['ColorSpace', name('DeviceRGB')], ['Width', PDFNumber.of(width)], ['Height', PDFNumber.of(height)], ['Length', PDFNumber.of(packed.length)]] as const) dict.set(name(k), v)
      doc.context.assign(f.ref, PDFRawStream.of(dict, packed))
    }
    return doc.save()
  }

  if (s.size !== 'limit') {
    const out = found.length ? await at(s.size === 'small' ? 2 : 5) : bytes
    return out.length < bytes.length ? out : bytes
  }
  let low = 0, high = found.length ? LEVELS.length - 1 : -1, best: Uint8Array | undefined, smallest = bytes.length
  while (low <= high) {
    const mid = (low + high) >> 1, out = await at(mid)
    smallest = Math.min(smallest, out.length)
    if (out.length <= limit) { best = out; high = mid - 1 } else low = mid + 1
  }
  if (!best) throw new Error(`This PDF can’t get under ${sizeText((s.asked ?? s.limitKB) * 1000)}. The smallest it reached was ${sizeText(smallest)}${found.length ? '' : ', because it has no pictures to pack, only words and fonts'}. Allow a larger file.`)
  return best
}
