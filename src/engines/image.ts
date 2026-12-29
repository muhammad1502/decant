import {
  AlphaAction, ColorProfile, ColorSpace, Density, DensityUnit, DitherMethod, FilterType, Gravity, ImageMagick, NoiseType, MagickColor, MagickFormat,
  MagickGeometry, MagickReadSettings, Percentage, QuantizeSettings, initializeImageMagick,
  type IMagickImage, type IMagickImageCollection,
} from '@imagemagick/magick-wasm'
import wasmUrl from '@imagemagick/magick-wasm/magick.wasm?url'
import { engineModule, type Stage } from './fetch'
import { sizeText } from './size-text'
import type { Settings } from '../settings'

let ready: Promise<void> | undefined
/** In dB, on brightness, which the eye judges most. A strict line for "looks the same", measured in the middle of the picture. */
const LOOKS_SAME = 42
function luma(img: IMagickImage) {
  img.crop(Math.min(2048, img.width), Math.min(2048, img.height), Gravity.Center)
  img.resetPage()
  return img.write(MagickFormat.Rgb, (d) => {
    const y = new Float32Array(d.length / 3)
    for (let i = 0; i < y.length; i++) y[i] = 0.299 * d[i * 3] + 0.587 * d[i * 3 + 1] + 0.114 * d[i * 3 + 2]
    return y
  })
}
export function psnr(a: ArrayLike<number>, b: ArrayLike<number>) {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2
  return a.length !== b.length ? 0 : sum ? 10 * Math.log10((255 * 255 * a.length) / sum) : 99
}

export const load = (stage: Stage) => (ready ??= engineModule(wasmUrl, 'image', 15647232, stage).then((m) => initializeImageMagick(m)).catch((e) => { ready = undefined; throw e }))

const NO_ALPHA = new Set(['JPEG', 'BMP', 'PPM', 'PGM', 'PBM', 'PNM', 'PFM', 'PCX', 'DCX', 'EPS', 'PS', 'HDR', 'CIN', 'WBMP', 'FITS', 'JNG', 'SUN', 'PALM', 'OTB', 'MTV', 'XBM'])
const LOSSY = new Set(['JPEG', 'WEBP', 'AVIF', 'JXL', 'JP2', 'J2K', 'JNG'])
const PALETTE = new Set(['PNG', 'GIF', 'BMP', 'TIFF', 'PCX', 'XPM'])
const FRAMES = new Set(['GIF', 'WEBP', 'MNG', 'MIFF'])
const FILTERS: Record<string, FilterType> = { lanczos: FilterType.Lanczos, mitchell: FilterType.Mitchell, point: FilterType.Point }
const ASPECTS: Record<string, number> = { '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5, '3:4': 3 / 4 }

function shape(img: IMagickImage, s: Settings) {
  if (s.autoOrient) img.autoOrient()
  if (s.trimEdges) { img.trim(); img.resetPage() }
  const aspect = ASPECTS[s.crop]
  if (aspect) {
    const w = Math.min(img.width, Math.round(img.height * aspect))
    img.crop(w, Math.round(w / aspect), Gravity.Center)
    img.resetPage()
  }
  if (Number(s.rotate)) { img.rotate(Number(s.rotate)); img.resetPage() }
  if (s.flipH) img.flop()
  if (s.flipV) img.flip()
  if (s.fingerprint) {
    // A turn of under a degree, cut back to the picture without its empty corners, a little smaller, with faint grain.
    const { width: w, height: h } = img, turn = (0.35 + Math.random() * 0.45) * (Math.random() < 0.5 ? -1 : 1), a = Math.abs((turn * Math.PI) / 180)
    const k = 1 / Math.max(Math.cos(a) + (h / w) * Math.sin(a), Math.cos(a) + (w / h) * Math.sin(a)), size = 0.985 + Math.random() * 0.01
    img.rotate(turn); img.resetPage()
    img.crop(Math.max(1, Math.floor(w * k) - 1), Math.max(1, Math.floor(h * k) - 1), Gravity.Center); img.resetPage()
    const g = new MagickGeometry(Math.max(1, Math.round(w * size)), Math.max(1, Math.round(h * size)))
    g.ignoreAspectRatio = true
    img.resize(g)
    img.addNoise(NoiseType.Gaussian, 0.05)
  }

  const filter = FILTERS[s.filter] ?? FilterType.Lanczos
  if (s.resize === 'percent' && s.percent !== 100) {
    img.resize(Math.max(1, Math.round((img.width * s.percent) / 100)), Math.max(1, Math.round((img.height * s.percent) / 100)), filter)
  } else if (s.resize === 'fit' || s.resize === 'fill' || s.resize === 'stretch') {
    const w = s.width || Math.round((img.width * s.height) / img.height)
    const h = s.height || Math.round((img.height * s.width) / img.width)
    if (w && h) {
      const g = new MagickGeometry(w, h)
      if (s.resize === 'stretch') g.ignoreAspectRatio = true
      if (s.resize === 'fill') g.fillArea = true
      if (s.noUpscale && s.resize === 'fit') g.greater = true
      img.resize(g, filter)
      if (s.resize === 'fill') { img.crop(w, h, Gravity.Center); img.resetPage() }
    }
  }
}

function tone(img: IMagickImage, s: Settings) {
  if (s.autoLevel) img.autoLevel()
  if (s.brightness || s.contrast) img.brightnessContrast(new Percentage(s.brightness), new Percentage(s.contrast))
  if (s.saturation !== 100 || s.hue) img.modulate(new Percentage(100), new Percentage(s.saturation), new Percentage(100 + s.hue / 1.8))
  if (s.look === 'grey') img.grayscale()
  if (s.look === 'sepia') img.sepiaTone(new Percentage(80))
  if (s.look === 'negative') img.negate()
  if (s.blur) img.blur(0, s.blur)
  if (s.sharpen) img.sharpen(0, s.sharpen)
}

function finish(img: IMagickImage, out: string, s: Settings) {
  if ((NO_ALPHA.has(out) || s.flatten) && img.hasAlpha) {
    img.backgroundColor = new MagickColor(s.background)
    img.alpha(AlphaAction.Remove)
    img.alpha(AlphaAction.Off)
  }
  // CMYK sources fail or look inverted in formats that only hold RGB.
  if (img.colorSpace === ColorSpace.CMYK && !['PSD', 'PSB', 'TIFF', 'EPS', 'PS', 'MIFF'].includes(out)) img.colorSpace = ColorSpace.sRGB
  if (s.dpi) img.density = new Density(s.dpi, DensityUnit.PixelsPerInch)
  if (s.stripMeta) {
    // The profile is read from memory that strip() frees, so it is copied first.
    const found = s.keepProfile ? img.getColorProfile() : null
    const profile = found && new ColorProfile(found.data.slice())
    img.strip()
    // Camera details also live on as plain fields, which some formats write out again.
    for (const name of [...img.attributeNames]) if (/^(exif|xmp|iptc|8bim|comment|caption|label|date|software|artist|copyright|author|title|description|gps)/i.test(name)) img.removeAttribute(name)
    if (profile) img.setProfile(profile)
    // Stripping also tells the PNG writer to leave out color and size details. Only the private ones should go.
    // It writes no color profile at all unless one kind of text chunk is allowed, so zTXt is let through here and removed from the finished file.
    if (out === 'PNG') img.setArtifact('png:exclude-chunk', s.keepProfile ? 'date,eXIf,iTXt,tEXt' : 'date,eXIf,iTXt,tEXt,zTXt,iCCP')
  }
  if (out === 'ICO' || out === 'CUR') {
    if (img.width !== img.height || img.width > 256) {
      const side = Math.min(256, Math.max(img.width, img.height))
      img.resize(new MagickGeometry(side, side))
      img.alpha(AlphaAction.Set)
      img.backgroundColor = new MagickColor('#00000000')
      img.extent(side, side, Gravity.Center)
      img.resetPage()
    }
    if (out === 'ICO' && s.iconSizes === 'all') {
      const sizes = [256, 128, 64, 48, 32, 16].filter((n) => n <= img.width)
      if (sizes.length) img.settings.setDefine('icon:auto-resize', sizes.join(','))
    }
  }
  if (Number(s.colors) && PALETTE.has(out)) {
    const q = new QuantizeSettings()
    q.colors = Number(s.colors)
    q.ditherMethod = s.dither ? DitherMethod.FloydSteinberg : DitherMethod.No
    img.quantize(q)
  }
  img.quality = s.quality
  const set = (k: string, v: string) => img.settings.setDefine(k, v)
  if (out === 'JPEG') {
    set('jpeg:sampling-factor', s.chroma === '444' ? '4:4:4' : s.chroma === '422' ? '4:2:2' : '4:2:0')
    if (s.progressive) img.settings.interlace = 6
  }
  if (out === 'PNG') {
    img.quality = 95
    set('png:compression-level', String(s.effort))
    if (s.progressive) img.settings.interlace = 7
  }
  if (out === 'WEBP') { set('webp:lossless', String(!!s.lossless)); set('webp:method', String(Math.min(6, Math.round(s.effort * 0.66)))) }
  if (out === 'AVIF') { set('heic:speed', String(Math.max(2, 10 - s.effort))); if (s.lossless) img.quality = 100 }
  if (out === 'JXL') { if (s.lossless) img.quality = 100; set('jxl:effort', String(Math.max(1, Math.min(7, s.effort)))) }
}

/** Drops every PNG chunk that can hold words or dates. */
function withoutText(png: Uint8Array): Uint8Array {
  const view = new DataView(png.buffer)
  let end = 8
  for (let i = 8; i < png.length;) {
    const size = 12 + view.getUint32(i)
    const kind = String.fromCharCode(...png.subarray(i + 4, i + 8))
    if (!['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME', 'orNT'].includes(kind)) { png.copyWithin(end, i, i + size); end += size }
    i += size
  }
  return png.slice(0, end)
}

export interface ImageJob { bytes: Uint8Array; from: string; to: string; settings: Settings }

export async function convertImage(job: ImageJob, stage: Stage): Promise<Uint8Array> {
  await load(stage)
  stage('Converting')
  const { settings: s, to, from } = job
  const read = new MagickReadSettings({ format: from as MagickFormat })

  return ImageMagick.readCollection(job.bytes, read, (frames: IMagickImageCollection) => {
    if (!frames.length) throw new Error('This image has no readable picture in it.')
    const moving = FRAMES.has(from) && FRAMES.has(to)
    const paged = (from === 'TIFF' || from === 'DCX') && (to === 'TIFF' || to === 'DCX')
    const keepAll = frames.length > 1 && s.frames === 'all' && (moving || paged)
    if (frames.length > 1 && FRAMES.has(from)) frames.coalesce()

    let picked = 0
    if (!keepAll && frames.length > 1) {
      // Icons hold several sizes of one picture; the largest is the one people mean.
      if (from === 'ICO' || from === 'CUR') frames.forEach((f, i) => { if (f.width > frames[picked].width) picked = i })
      else picked = Math.min(frames.length - 1, Math.max(0, (s.frameNumber || 1) - 1))
    }
    const work = keepAll ? [...frames] : [frames[picked]]
    for (const img of work) { shape(img, s); tone(img, s) }

    const encode = (quality: number, colors = Number(s.colors)) => {
      for (const img of work) {
        finish(img, to, { ...s, quality, colors, lossless: s.lossless && s.size === 'quality' })
        // Some files carry a grey profile on a color picture, which writers refuse.
        const profile = img.getColorProfile()
        if (profile && profile.colorSpace !== (img.colorSpace === ColorSpace.Gray ? ColorSpace.Gray : img.colorSpace === ColorSpace.CMYK ? ColorSpace.CMYK : ColorSpace.sRGB)) img.removeProfile('icc')
      }
      const copy = (d: Uint8Array) => {
        const file = new Uint8Array(d)
        if (to === 'PNG' && s.stripMeta) return withoutText(file)
        // The engine labels cursors as icons. Type 2 is a cursor, and bytes 10 to 13 hold its hotspot.
        if (to === 'CUR') { file[2] = 2; file.fill(0, 10, 14) }
        return file
      }
      return keepAll ? frames.write(to as MagickFormat, copy) : work[0].write(to as MagickFormat, copy)
    }

    const scale = (by: number) => { for (const img of work) { img.resize(Math.max(1, Math.round(img.width * by)), Math.max(1, Math.round(img.height * by)), FilterType.Lanczos); img.resetPage() } }
    const longest = Math.max(...work.map((i) => i.width), ...work.map((i) => i.height))
    if (s.size === 'small' || s.size === 'tiny') {
      const side = s.size === 'small' ? 2560 : 1280
      if (longest > side) scale(side / longest)
      return encode(s.size === 'small' ? 65 : 45, s.size === 'small' ? 256 : 64)
    }
    if (s.size === 'limit') {
      stage('Finding the best quality that fits')
      const limit = s.limitKB * 1000
      let smallest = Infinity
      const fits = (out: Uint8Array) => { smallest = Math.min(smallest, out.length); return out.length <= limit }
      /** The best version at the size the picture is now, if there is one. */
      const best = (): Uint8Array | undefined => {
        if (!LOSSY.has(to)) {
          // Fewer colors can't be undone, so the full picture is tried first.
          for (const colors of PALETTE.has(to) ? [Number(s.colors) || 0, 256] : [0]) { const out = encode(s.quality, colors); if (fits(out)) return out }
          return undefined
        }
        // Below this, a smaller picture looks better than a blurry one.
        let low = s.shrink ? 35 : 1, high = 95
        // If the lowest quality is too large there is nothing to search, and each try on a large picture takes a while.
        let good: Uint8Array | undefined = encode(low++)
        if (!fits(good)) return undefined
        for (let i = 0; i < 5 && low <= high; i++) {
          const mid = (low + high) >> 1, out = encode(mid)
          if (fits(out)) { good = out; low = mid + 1 } else high = mid - 1
        }
        return good
      }
      let out = best()
      for (let tries = 0; !out && s.shrink && tries < 12 && Math.max(work[0].width, work[0].height) > 16; tries++) {
        scale(Math.max(0.25, Math.min(0.9, Math.sqrt(limit / smallest) * 0.97)))
        smallest = Infinity
        out = best()
      }
      if (!out) throw new Error(`This picture can’t get under ${sizeText((s.asked ?? s.limitKB) * 1000)}. The smallest it reached was ${sizeText(smallest + (s.asked ? s.asked - s.limitKB : 0) * 1000)}. ${s.shrink ? 'Allow a larger file.' : 'Turn on “May make the picture smaller”, or allow a larger file.'}`)
      return out
    }
    if (s.smart && LOSSY.has(to)) {
      stage('Finding the smallest file that looks the same')
      const as = work[0].clone((c) => luma(c))
      const alike = (out: Uint8Array) => ImageMagick.read(out, (img) => psnr(as, luma(img))) >= LOOKS_SAME
      let low = 50, high = 95, good = encode(high)
      while (low < high) {
        const mid = (low + high) >> 1, out = encode(mid)
        if (alike(out)) { good = out; high = mid } else low = mid + 1
      }
      return good
    }
    return encode(s.quality)
  })
}
