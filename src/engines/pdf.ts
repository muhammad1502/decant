import './older'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from './pdf-worker?worker&url'
import { PDFDocument, degrees } from '@cantoo/pdf-lib'
import { pageList } from './pages'
import { shrinkPdf } from './pdf-shrink'
import type { Settings } from '../settings'
import type { Stage } from './fetch'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const base = new URL(import.meta.env.BASE_URL + 'pdfjs/', location.href).href

let shared: pdfjs.PDFWorker | undefined

async function open(bytes: Uint8Array) {
  // Starting a worker takes longer than drawing a page, so every file uses the same one.
  shared ??= new pdfjs.PDFWorker()
  try {
    return await pdfjs.getDocument({
      worker: shared, data: bytes.slice(), cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/',
    }).promise
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new Error('This PDF is locked with a password. Unlock it first, then add it again.')
    throw new Error('This PDF could not be opened. It may be damaged.')
  }
}

export async function pdfToPictures(bytes: Uint8Array, s: Settings, stage: Stage, signal: AbortSignal): Promise<{ suffix: string; bytes: Uint8Array }[]> {
  const doc = await open(bytes)
  const pages = pageList(s.pages, doc.numPages)
  const out = []
  for (const [i, n] of pages.entries()) {
    signal.throwIfAborted()
    stage('Drawing pages', i / pages.length)
    const page = await doc.getPage(n)
    const viewport = page.getViewport({ scale: s.renderDpi / 72 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    if (canvas.width * canvas.height > 200e6) throw new Error('These pages are too large at this resolution. Lower the DPI.')
    // The "display" intent waits for animation frames, which stop when the tab is in the background.
    // Every page is read back straight away, so drawing in memory is quicker than on the graphics card.
    const canvasContext = canvas.getContext('2d', { willReadFrequently: true })!
    await page.render({ canvas: null, canvasContext, viewport, intent: 'print', background: s.transparentPage ? 'rgba(0,0,0,0)' : '#ffffff' }).promise
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
    if (!blob) throw new Error('This device ran out of memory drawing the page. Lower the DPI.')
    out.push({ suffix: pages.length > 1 ? ` ${n}` : '', bytes: new Uint8Array(await blob.arrayBuffer()) })
    page.cleanup()
  }
  await doc.loadingTask.destroy()
  return out
}

interface Line { text: string; size: number; x: number; y: number; end: number; page: number; bold: boolean }
const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

/** Rebuilds headings, paragraphs and lists from where the text sits on each page. */
export async function pdfToHtml(bytes: Uint8Array, s: Settings, stage: Stage, signal: AbortSignal): Promise<string> {
  const doc = await open(bytes)
  const pages = pageList(s.pages, doc.numPages)
  const lines: Line[] = []
  for (const [i, n] of pages.entries()) {
    signal.throwIfAborted()
    stage('Reading pages', i / pages.length)
    const content = await (await doc.getPage(n)).getTextContent()
    let line: Line | undefined
    for (const item of content.items) {
      if (!('str' in item)) continue
      const [, , c, d, x, y] = item.transform as number[]
      const size = Math.hypot(c, d)
      if (line && line.page === n && Math.abs(line.y - y) < Math.max(2, size * 0.4) && x >= line.x) {
        if (x - line.end > size * 0.2 && !line.text.endsWith(' ') && item.str.trim()) line.text += ' '
        line.text += item.str
        line.end = x + item.width
        if (item.str.trim()) line.size = Math.max(line.size, size)
      } else if (item.str.trim()) {
        line = { text: item.str, size, x, y, end: x + item.width, page: n, bold: /bold|black|heavy/i.test(item.fontName) }
        lines.push(line)
      }
    }
  }
  await doc.loadingTask.destroy()
  if (!lines.length) throw new Error('This PDF has no text in it, so it is probably a scan. Convert it to an image instead.')

  const weight = new Map<number, number>()
  for (const l of lines) { const k = Math.round(l.size * 2) / 2; weight.set(k, (weight.get(k) ?? 0) + l.text.length) }
  const body = [...weight].sort((a, b) => b[1] - a[1])[0][0]
  const larger = [...weight.keys()].filter((k) => k > body * 1.12).sort((a, b) => b - a).slice(0, 4)
  const level = (l: Line) => { const i = larger.findIndex((k) => Math.round(l.size * 2) / 2 >= k); return l.text.length < 200 && i >= 0 ? i + 1 : 0 }

  const html: string[] = []
  let para = ''
  let list = false
  const flush = () => { if (para) html.push(list ? `<ul><li>${para}</li></ul>` : `<p>${para}</p>`); para = ''; list = false }
  lines.forEach((l, i) => {
    const text = esc(l.text.trim())
    const prev = lines[i - 1]
    const h = level(l)
    if (h) { flush(); html.push(`<h${h}>${text}</h${h}>`); return }
    const bullet = /^[•▪◦‣–]\s*/.exec(text)
    const gap = prev && prev.page === l.page ? prev.y - l.y : 0
    if (!s.joinLines || bullet || !prev || level(prev) || gap > l.size * 1.75 || gap < 0 || (prev.page !== l.page && /[.!?:]$/.test(prev.text.trim()))) flush()
    if (bullet) { list = true; para = text.slice(bullet[0].length); return }
    para = para.endsWith('-') && /^[a-z]/.test(text) ? para.slice(0, -1) + text : para ? `${para} ${text}` : text
  })
  flush()
  return html.join('\n').replace(/<\/ul>\n<ul>/g, '\n')
}

export async function editPdf(bytes: Uint8Array, s: Settings, stage: Stage, signal: AbortSignal): Promise<Uint8Array> {
  let src: PDFDocument
  try { src = await PDFDocument.load(bytes, { updateMetadata: false }) } catch (e) {
    throw new Error(/encrypt/i.test(String(e)) ? 'This PDF is locked with a password. Unlock it first, then add it again.' : 'This PDF could not be opened. It may be damaged.')
  }
  const pages = pageList(s.pages, src.getPageCount())
  const out = await PDFDocument.create({ updateMetadata: false })
  for (const p of await out.copyPages(src, pages.map((n) => n - 1))) {
    if (Number(s.pdfRotate)) p.setRotation(degrees((p.getRotation().angle + Number(s.pdfRotate)) % 360))
    out.addPage(p)
  }
  if (!s.stripMeta) {
    const title = src.getTitle(), author = src.getAuthor()
    if (title) out.setTitle(title)
    if (author) out.setAuthor(author)
  }
  if (!s.password) return shrinkPdf(await out.save(), s, stage, signal)
  // Locking adds a little to every part, so the limit leaves room for it.
  const locked = s.size === 'quality' ? out : await PDFDocument.load(await shrinkPdf(await out.save(), { ...s, limitKB: s.limitKB * 0.95 - 2, asked: s.limitKB }, stage, signal), { updateMetadata: false })
  locked.encrypt({ userPassword: s.password, ownerPassword: s.password })
  return locked.save()
}

const PAPER: Record<string, [number, number]> = { a4: [595.28, 841.89], 'us-letter': [612, 792], 'us-legal': [612, 1008], a3: [841.89, 1190.55], a5: [419.53, 595.28], 'iso-b5': [498.9, 708.66] }

/** Each picture on its own page. Pictures arrive as JPEG or PNG. */
export async function picturesToPdf(pictures: { bytes: Uint8Array; jpeg: boolean }[], s: Settings): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const m = (s.pictureMargin * 72) / 25.4
  for (const p of pictures) {
    const img = p.jpeg ? await doc.embedJpg(p.bytes) : await doc.embedPng(p.bytes)
    let [w, h] = PAPER[s.picturePaper] ?? [img.width * 0.75 + m * 2, img.height * 0.75 + m * 2]
    if (s.landscape && PAPER[s.picturePaper]) [w, h] = [h, w]
    const k = Math.min((w - m * 2) / img.width, (h - m * 2) / img.height)
    doc.addPage([w, h]).drawImage(img, { x: (w - img.width * k) / 2, y: (h - img.height * k) / 2, width: img.width * k, height: img.height * k })
  }
  return doc.save()
}

export async function joinPdfs(files: Uint8Array[]): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  for (const f of files) {
    const src = await PDFDocument.load(f)
    for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p)
  }
  return out.save()
}
