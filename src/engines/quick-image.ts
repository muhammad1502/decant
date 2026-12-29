import type { Settings } from '../settings'

// The browser's own picture code: nothing to download, less memory, and faster on weak phones.
// It only takes plain jobs. Anything it can't do exactly returns null, and the full engine does it.

const TYPES: Record<string, string> = { JPEG: 'image/jpeg', PNG: 'image/png', WEBP: 'image/webp' }
/** Settings only the full engine understands, with the value that means "not used". */
const PLAIN: Settings = {
  autoOrient: true, trimEdges: false, crop: 'none', rotate: '0', flipH: false, flipV: false, fingerprint: false, resize: 'none', autoLevel: false, brightness: 0, contrast: 0, saturation: 100, hue: 0,
  look: 'none', blur: 0, sharpen: 0, flatten: false, dpi: 0, stripMeta: true, keepProfile: true, colors: '0', progressive: false, lossless: false, smart: false, chroma: '420', effort: 6,
}
export const quickImage = (from: string, to: string, s: Settings) => from in TYPES && to in TYPES && typeof OffscreenCanvas !== 'undefined' && s.size !== 'limit' && Object.keys(PLAIN).every((k) => (s[k] ?? PLAIN[k]) === PLAIN[k])

/** Which canvas keeps this picture's colors. Null when none does, or when the file needs the full engine. */
export function canvasFor(b: Uint8Array, from: string): PredefinedColorSpace | null {
  // Names inside a color profile are plain or two-byte text, so zeros are dropped before looking.
  const names = (part: Uint8Array): PredefinedColorSpace | null => {
    const text = String.fromCharCode(...part.subarray(0, 8192).filter((c) => c))
    return text.includes('Display P3') ? 'display-p3' : text.includes('sRGB') ? 'srgb' : null
  }
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const word = (i: number) => String.fromCharCode(...b.subarray(i, i + 4))
  let space: PredefinedColorSpace | null = 'srgb'
  if (from === 'JPEG') {
    for (let i = 2; i + 10 < b.length;) {
      if (b[i] !== 0xff) return null
      const kind = b[i + 1]
      if (kind === 0xff) { i++; continue }
      if (kind === 0xda) return space
      const size = view.getUint16(i + 2)
      // Four channels is print color. Only 8 bits a channel fits a canvas.
      if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind) && (b[i + 9] === 4 || b[i + 4] !== 8)) return null
      if (kind === 0xe2 && word(i + 4) === 'ICC_') space = names(b.subarray(i + 18, i + 2 + size))
      i += 2 + size
    }
    return null
  }
  if (from === 'PNG') {
    if (b[24] !== 8) return null
    for (let i = 8; i + 12 < b.length;) {
      const kind = word(i + 4)
      if (kind === 'IDAT') return space
      // A compressed profile, an animation, or custom gamma.
      if (['iCCP', 'acTL', 'gAMA', 'cHRM', 'cICP'].includes(kind)) return null
      i += 12 + view.getUint32(i)
    }
    return null
  }
  for (let i = 12; i + 8 < b.length;) {
    const kind = word(i)
    if (kind === 'ANIM') return null
    if (kind === 'ICCP') space = names(b.subarray(i + 8, i + 8 + view.getUint32(i + 4, true)))
    i += 8 + ((view.getUint32(i + 4, true) + 1) & ~1)
  }
  return space
}

let honest: boolean | undefined
/** Some private browsers change canvas pixels on purpose. A picture must never go through one of those. */
function pixelsAreKept() {
  if (honest !== undefined) return honest
  const x = new OffscreenCanvas(64, 64).getContext('2d')!
  const put = x.createImageData(64, 64)
  for (let i = 0; i < put.data.length; i++) put.data[i] = i % 4 === 3 ? 255 : (i * 31) % 256
  x.putImageData(put, 0, 0)
  const got = x.getImageData(0, 0, 64, 64).data
  return (honest = put.data.every((v, i) => v === got[i]))
}

export async function drawImage(job: { bytes: Uint8Array; from: string; to: string; settings: Settings }): Promise<Uint8Array | null> {
  const { bytes, from, to, settings: s } = job
  const colorSpace = canvasFor(bytes, from)
  if (!colorSpace || !pixelsAreKept()) return null
  const picture = await createImageBitmap(new Blob([bytes as BlobPart], { type: TYPES[from] }), { imageOrientation: 'from-image' })
  try {
    const side = s.size === 'small' ? 2560 : s.size === 'tiny' ? 1280 : Infinity
    const by = Math.min(1, side / Math.max(picture.width, picture.height))
    const w = Math.max(1, Math.round(picture.width * by)), h = Math.max(1, Math.round(picture.height * by))
    // Safari draws nothing, without an error, on a canvas over this size.
    if (w * h > 16_777_216 && !/Chrome\//.test(navigator.userAgent)) return null
    const canvas = new OffscreenCanvas(w, h)
    const x = canvas.getContext('2d', { colorSpace, alpha: to !== 'JPEG' })
    if (!x) return null
    if (to === 'JPEG') { x.fillStyle = s.background; x.fillRect(0, 0, w, h) }
    x.imageSmoothingQuality = 'high'
    x.drawImage(picture, 0, 0, w, h)
    const quality = s.size === 'small' ? 65 : s.size === 'tiny' ? 45 : s.quality
    // At exactly 1 WebP turns lossless.
    const out = await canvas.convertToBlob({ type: TYPES[to], quality: Math.min(0.99, quality / 100) })
    return out.type === TYPES[to] ? new Uint8Array(await out.arrayBuffer()) : null
  } finally { picture.close() }
}
