import { CLEANS_IN_PLACE, format, isClean, type Format } from './formats'
import { run, warm } from './engines/pool'
import { quickMediaFits } from './engines/quick'
import { quickImage } from './engines/quick-image'
import { defaultsFor, type Settings } from './settings'
import { missing, ready, type Part as Converter } from './saved'
import type { Stage } from './engines/fetch'

export interface Output { name: string; blob: Blob; format: Format }
export interface Result { outputs: Output[]; notes: string[] }
type Part = { suffix: string; bytes: Uint8Array }

const stem = (name: string) => name.replace(/\.(tar\.\w+|[^.]+)$/i, '') || name
const text = (b: Uint8Array) => new TextDecoder().decode(b)

/** Browsers draw SVG more faithfully than the image engine does. */
async function drawSvg(file: Blob, width: number): Promise<Uint8Array> {
  let source = await file.text()
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement
  if (svg.nodeName !== 'svg') throw new Error('This SVG file has a mistake in it, so it can’t be drawn.')
  const box = svg.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
  const size = (k: string, i: number) => { const v = svg.getAttribute(k); return v && !v.includes('%') ? parseFloat(v) : box?.[i] ?? 512 }
  const w = size('width', 2), h = size('height', 3)
  if (!box) svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
  const scale = (width || w) / w
  svg.setAttribute('width', String(w * scale))
  svg.setAttribute('height', String(h * scale))
  source = new XMLSerializer().serializeToString(svg)
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => { throw new Error('This SVG could not be drawn. It may rely on files that are not inside it.') })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
    return new Uint8Array(await blob!.arrayBuffer())
  } finally { URL.revokeObjectURL(url) }
}

/** The picture Clean draws again, when a file can't be cleaned in place. */
function redrawn(from: Format, s: Settings): [Format, Settings] {
  const to = format(s.redrawTo !== 'same' ? s.redrawTo : ['jpg', 'png', 'webp', 'avif'].includes(from.id) ? from.id : from.id === 'heic' ? 'jpg' : 'png')
  return [to, { ...defaultsFor(from, to), quality: Number(s.redrawQuality) || 95, smart: s.redrawQuality === 'smart', keepProfile: s.keepProfile, fingerprint: s.fingerprint }]
}

/** The converters this needs, beside what the browser does by itself. It follows the same steps as `convert`. */
export function needs(from: Format, to: Format, s: Settings): Converter[] {
  if (isClean(to)) return CLEANS_IN_PLACE.has(from.id) && !s.redraw ? [] : needs(from, ...redrawn(from, s))
  const draw = (reader: string, writer: string): Converter[] => (quickImage(reader, writer, to.id === 'pdf' ? { ...s, effort: 6 } : s) ? [] : ['image'])
  if (from.family === 'image') {
    const own = from.id === 'gif' || from.id === 'apng'
    if (to.family === 'video' || to.id === 'apng' || (from.id === 'apng' && ['gif', 'webp'].includes(to.id))) return own ? ['video'] : ['image', 'video']
    const reader = from.engine === 'svg' || from.id === 'apng' ? 'PNG' : from.reader
    const jpeg = to.id === 'pdf' && (['jpg', 'heic'].includes(from.id) || s.size !== 'quality')
    const parts = draw(reader, to.family === 'image' ? to.writer : jpeg ? 'JPEG' : 'PNG')
    if (from.id === 'apng') parts.push('video')
    if (to.family !== 'image' && to.id !== 'pdf') parts.push('doc')
    return parts
  }
  if (from.engine === 'pdf') return to.id === 'pdf' ? [] : to.family === 'image' ? draw('PNG', to.writer) : ['doc']
  if (from.engine === 'doc') return to.family === 'image' ? ['doc', 'typeset', ...draw('PNG', to.writer)] : to.id === 'pdf' ? ['doc', 'typeset'] : ['doc']
  if (from.engine === 'sheet' || from.engine === 'data') return to.family === 'data' ? [] : to.id === 'pdf' ? ['doc', 'typeset'] : ['doc']
  if (from.engine === 'archive' || from.engine === 'font') return []
  return quickMediaFits(from.id, to.id, s) ? [] : ['video']
}

/** Loads the converters a file needs as soon as that is known, so pressing Convert doesn't have to wait. It never downloads one that isn't saved. */
export async function prepare(from: Format, to: Format, count = 1) {
  // On a connection that is counting bytes, wait until the person really asks.
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
  await ready
  const parts = needs(from, to, defaultsFor(from, to))
  if (missing(parts).length) return
  if (parts.includes('video')) void import('./engines/media').then((m) => m.warmMedia())
  else if (parts.includes('image')) warm('image', count)
  if (parts.includes('doc')) warm('doc', 1, parts.includes('typeset'))
}

export async function convert(file: File, from: Format, to: Format, s: Settings, stage: Stage, signal: AbortSignal): Promise<Result> {
  if (!file.size) throw new Error('This file is empty.')
  if (isClean(to)) {
    // The file keeps its name and format: only the details inside it change.
    stage('Cleaning')
    const clean = await import('./clean')
    const name = (ext: string) => (s.rename ? `${from.family === 'video' ? 'video' : 'photo'}-${crypto.randomUUID().slice(0, 8)}.${ext}` : `${stem(file.name)}.${ext}`)
    if (CLEANS_IN_PLACE.has(from.id) && !s.redraw) {
      const r = await clean.cleanFile(file, from.id, s)
      return { outputs: [{ name: s.rename ? name(file.name.split('.').pop()!.toLowerCase()) : file.name, blob: r.blob, format: from }], notes: r.notes }
    }
    // Drawn again by the picture engine. What was chosen to stay is written into the new file.
    const [target, drawing] = redrawn(from, s)
    const drawn = await convert(file, from, target, drawing, stage, signal)
    const r = await clean.carryOver(file, drawn.outputs[0].blob, s)
    return { outputs: [{ name: name(target.exts[0]), blob: new Blob([r.blob], { type: target.mime }), format: target }], notes: [...drawn.notes, ...r.notes] }
  }
  const bytes = async () => new Uint8Array(await file.arrayBuffer())
  const title = stem(file.name)
  const notes: string[] = []
  const image = async (b: Uint8Array, a: string, z: string, set = s) => (quickImage(a, z, set) && await run('drawImage', { bytes: b, from: a, to: z, settings: set }, stage, signal)) || run('image', { bytes: b, from: a, to: z, settings: set }, stage, signal).catch((e: Error) => {
    // The engine names its own source files in its errors, which helps nobody.
    if (!/ @ (error|fatal)\//.test(e.message)) throw e
    throw new Error(/Header|Corrupt|InsufficientImageData|UnexpectedEndOfFile|NoDecodeDelegate/i.test(e.message) ? `This picture is damaged, or it isn’t really a ${from.label} file.` : `This picture could not be saved as ${to.label}. (${e.message.split(' ')[0]})`)
  })
  const media = async (f: Blob, a: Format, z: Format, set = s) => {
    if (quickMediaFits(a.id, z.id, set)) {
      const quick = await run('quickMedia', { file: f, same: a.id === z.id, to: z.id, settings: set }, stage, signal).catch((e) => { if (signal.aborted || /^The clip /.test(e.message)) throw e; return null })
      if (quick?.length) return [{ suffix: '', bytes: quick }]
    }
    return (await import('./engines/media')).convertMedia(f, a, z, set, stage, signal)
  }
  const done = (parts: Part[], media: Record<string, Uint8Array> = {}): Result => ({
    outputs: [
      ...parts.map((p) => ({ name: `${title}${p.suffix}.${to.exts[0]}`, blob: new Blob([p.bytes as BlobPart], { type: to.mime }), format: to })),
      ...Object.entries(media).map(([name, b]) => ({ name, blob: new Blob([b as BlobPart]), format: to })),
    ], notes,
  })
  const one = (b: Uint8Array) => done([{ suffix: '', bytes: b }])
  const doc = async (b: Uint8Array, a: string, z: string, files?: Record<string, Uint8Array>) => {
    const r = await run('doc', { bytes: b, from: a, to: z, title, settings: s, files }, stage, signal)
    notes.push(...r.notes)
    return r
  }
  const toDocument = async (b: Uint8Array, a: string, files?: Record<string, Uint8Array>) => {
    const r = await doc(b, a, to.writer, files)
    return done([{ suffix: '', bytes: r.bytes }], r.media)
  }
  const pdfToImages = async (pdf: Uint8Array) => {
    const pages = await (await import('./engines/pdf')).pdfToPictures(pdf, s, stage, signal)
    const out: Part[] = []
    for (const p of pages) out.push({ suffix: p.suffix, bytes: await image(p.bytes, 'PNG', to.writer) })
    return done(out)
  }

  if (from.family === 'image') {
    let picture: Uint8Array
    let reader = from.reader
    if (from.engine === 'svg') { picture = await drawSvg(file, s.svgWidth); reader = 'PNG' }
    else picture = await bytes()

    if (to.family === 'video' || to.id === 'apng' || (from.id === 'apng' && ['gif', 'webp'].includes(to.id))) {
      if (from.id === 'gif' || from.id === 'apng') return done(await media(file, from, to))
      const gif = await image(picture, reader, 'GIF', defaultsFor(from, format('gif')))
      return done(await media(new Blob([gif as BlobPart]), format('gif'), to))
    }
    if (from.id === 'apng') {
      picture = (await media(file, from, format('png'), { ...defaultsFor(format('mp4'), format('png')) }))[0].bytes
      reader = 'PNG'
    }
    if (to.family === 'image') return one(await image(picture, reader, to.writer))

    // JPEG keeps photos small inside a PDF; PNG keeps transparency.
    const jpeg = to.id === 'pdf' && (['jpg', 'heic'].includes(from.id) || s.size !== 'quality')
    // The page around the picture takes up to 2 KB of its own.
    const plain = await image(picture, reader, jpeg ? 'JPEG' : 'PNG', { ...s, effort: 6, limitKB: Math.max(1, s.limitKB - 2), asked: s.limitKB })
    if (to.id === 'pdf') return one(await (await import('./engines/pdf')).picturesToPdf([{ bytes: plain, jpeg }], s))
    return toDocument(new TextEncoder().encode('<p><img src="picture.png" alt=""></p>'), 'html', { 'picture.png': plain })
  }
  if (from.engine === 'pdf') {
    const pdf = await import('./engines/pdf')
    if (to.id === 'pdf') { stage('Converting'); return one(await pdf.editPdf(await bytes(), s, stage, signal)) }
    if (to.family === 'image') return pdfToImages(await bytes())
    return toDocument(new TextEncoder().encode(await pdf.pdfToHtml(await bytes(), s, stage, signal)), 'html')
  }
  if (from.engine === 'doc') {
    if (to.family === 'data') {
      const page = await doc(await bytes(), from.reader, 'html5')
      return done(await run('htmlToData', { html: text(page.bytes), to: to.id, settings: s }, stage, signal))
    }
    if (to.family === 'image') return pdfToImages((await doc(await bytes(), from.reader, 'pdf')).bytes)
    if (to.id === 'pdf' && s.size !== 'quality') {
      const made = await doc(await bytes(), from.reader, 'pdf')
      return one(await (await import('./engines/pdf-shrink')).shrinkPdf(made.bytes, s, stage, signal))
    }
    return toDocument(await bytes(), from.reader)
  }
  if (from.engine === 'sheet' || from.engine === 'data') {
    stage('Converting')
    const job = { bytes: await bytes(), from: from.id, to: to.id, settings: s }
    if (to.family === 'data') return done(await run('data', job, stage, signal))
    return toDocument(new TextEncoder().encode(await run('dataToHtml', job, stage, signal)), 'html')
  }
  if (from.engine === 'archive') return one(await (await import('./engines/archive')).convertArchive(file, to, s, stage, signal))
  if (from.engine === 'font') return one(await run('font', { bytes: await bytes(), to: to.id }, stage, signal))

  const parts = await media(file, from, to)
  if (to.id === 'txt') {
    const plain = text(parts[0].bytes).replace(/\r/g, '').split('\n\n')
      .map((c) => c.split('\n').filter((l) => !/^\d+$/.test(l) && !l.includes('-->')).join(' ').replace(/<[^>]+>|\{[^}]+\}/g, '').trim())
      .filter(Boolean).join('\n')
    return one(new TextEncoder().encode(plain + '\n'))
  }
  return done(parts)
}
