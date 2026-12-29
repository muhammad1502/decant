import { createPandocInstance } from 'pandoc-wasm/core'
import pandocUrl from 'pandoc-wasm/pandoc.wasm?url'
import initTypst, { TypstCompilerBuilder, TypstFontResolverBuilder, type TypstCompiler } from '@myriaddreamin/typst-ts-web-compiler'
import typstUrl from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url'
import serif from '@expo-google-fonts/source-serif-4/400Regular/SourceSerif4_400Regular.ttf?url'
import serifI from '@expo-google-fonts/source-serif-4/400Regular_Italic/SourceSerif4_400Regular_Italic.ttf?url'
import serifB from '@expo-google-fonts/source-serif-4/700Bold/SourceSerif4_700Bold.ttf?url'
import sans from '@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf?url'
import sansI from '@expo-google-fonts/noto-sans/400Regular_Italic/NotoSans_400Regular_Italic.ttf?url'
import sansB from '@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf?url'
import inter from '@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf?url'
import interI from '@expo-google-fonts/inter/400Regular_Italic/Inter_400Regular_Italic.ttf?url'
import interB from '@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf?url'
import mono from '@expo-google-fonts/noto-sans-mono/400Regular/NotoSansMono_400Regular.ttf?url'
import math from '@expo-google-fonts/noto-sans-math/400Regular/NotoSansMath_400Regular.ttf?url'
import arabic from '@expo-google-fonts/noto-naskh-arabic/400Regular/NotoNaskhArabic_400Regular.ttf?url'
import { engineBytes, engineModule, type Stage } from './fetch'
import type { Settings } from '../settings'

type Pandoc = Awaited<ReturnType<typeof createPandocInstance>>
let pandoc: Promise<Pandoc> | undefined
let typst: Promise<TypstCompiler> | undefined

const loadPandoc = (stage: Stage) =>
  (pandoc ??= engineBytes(pandocUrl, 'document', 62515002, stage).then((b) => createPandocInstance(b.buffer)).catch((e) => {
    pandoc = undefined
    // It uses a WebAssembly feature that arrived in Chrome 137.
    throw e instanceof WebAssembly.CompileError ? new Error('Documents need a newer Android System WebView or browser. Update it, then try again. Everything else works.') : e
  }))

const loadTypst = (stage: Stage) =>
  (typst ??= (async () => {
    const fonts = [serif, serifI, serifB, sans, sansI, sansB, inter, interI, interB, mono, math, arabic]
    const [wasm, ...faces] = await Promise.all([
      engineModule(typstUrl, 'PDF', 28325178, stage),
      ...fonts.map((u) => engineBytes(u, 'PDF', 0, () => {})),
    ])
    await initTypst({ module_or_path: wasm })
    const resolver = new TypstFontResolverBuilder()
    for (const f of faces) resolver.add_raw_font(f)
    const builder = new TypstCompilerBuilder()
    builder.set_dummy_access_model()
    const compiler = await builder.build()
    compiler.set_fonts(await resolver.build())
    return compiler
  })())

/** Loads the engines without waiting. Their promises are kept, so a failure reaches the job that needs them. */
export function warmDoc(pdf: boolean, stage: Stage) {
  loadPandoc(stage).catch(() => {})
  if (pdf) loadTypst(() => {}).catch(() => {})
}

const FONT_NAMES: Record<string, string> = { serif: 'Source Serif 4', sans: 'Noto Sans', inter: 'Inter' }
const BINARY_OUT = new Set(['docx', 'odt', 'pptx', 'epub2', 'epub3'])
const EMBEDS = new Set([...BINARY_OUT, 'html5', 'dzslides', 'rtf', 'fodt', 'ipynb', 'fb2'])
const NEEDS_TITLE = new Set(['html5', 'dzslides', 'epub2', 'epub3'])
const TYPST_IMAGES = /\.(png|jpe?g|gif|svg|webp)$/i
const BLANK = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')

export interface DocJob {
  bytes: Uint8Array
  from: string
  to: string
  title: string
  settings: Settings
  /** Pictures the source refers to by name. */
  files?: Record<string, Uint8Array>
}
export interface DocResult { bytes: Uint8Array; media: Record<string, Uint8Array>; notes: string[] }

const escapeHtml = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
const reason = (stderr: string) => stderr.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' ')

function options(job: DocJob, to: string) {
  const s = job.settings
  const metadata: Record<string, unknown> = {}
  if (s.title) metadata.title = s.title
  else if (to.startsWith('epub')) metadata.title = job.title
  else if (NEEDS_TITLE.has(to)) metadata.pagetitle = job.title
  if (s.author) metadata.author = s.author
  if (s.lang) {
    if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(s.lang.trim())) throw new Error('Language needs a short code, such as en, de or pt-BR.')
    metadata.lang = s.lang.trim()
  }
  const o: Record<string, unknown> = {
    from: job.from, to, standalone: true, 'input-files': ['source'], metadata,
    'table-of-contents': !!s.toc, 'toc-depth': s.tocDepth, 'number-sections': !!s.numberSections,
    'shift-heading-level-by': Number(s.shiftHeadings) || 0,
    wrap: s.wrap, columns: s.wrapWidth, 'reference-links': !!s.referenceLinks,
    'syntax-highlighting': s.highlight,
  }
  if (to === 'html5' || to === 'dzslides') o['embed-resources'] = true
  if (to === 'html5') o['html-math-method'] = { method: 'mathml' }
  if (to === 'latex' || to === 'beamer') o.variables = { papersize: s.paper === 'us-letter' ? 'letter' : s.paper, fontsize: `${s.fontSize}pt`, geometry: `margin=${s.margin}mm` }
  return o
}

/** In pandoc's Typst template the fallback rule is content, but it is called as a function, so files with a rule fail to compile. */
const repairTypst = (source: string) => source.replace('else { horizontalRule }', 'else { () => horizontalRule }')

async function runPandoc(job: DocJob, to: string, extra: Record<string, unknown>, stage: Stage) {
  const engine = await loadPandoc(stage)
  stage('Converting')
  let { bytes, from } = job
  if (from === 'txt') {
    const text = new TextDecoder().decode(bytes)
    bytes = new TextEncoder().encode(text.split(/\r?\n\s*\r?\n/).map((p) => `<p>${escapeHtml(p).replace(/\r?\n/g, '<br>')}</p>`).join('\n'))
    from = 'html'
  }
  const files: Record<string, Blob> = { source: new Blob([bytes as BlobPart]) }
  for (const [name, data] of Object.entries(job.files ?? {})) files[name] = new Blob([data as BlobPart])
  const r = await engine.convert({ ...options({ ...job, from }, to), ...extra }, null, files)
  const media: Record<string, Uint8Array> = {}
  for (const [name, blob] of Object.entries(r.mediaFiles)) media[name] = new Uint8Array(await (blob as Blob).arrayBuffer())
  const lost = (r.warnings as { type?: string }[]).filter((w) => w.type === 'CouldNotFetchResource').length
  const notes = lost ? [`${lost} linked ${lost === 1 ? 'picture was' : 'pictures were'} left out, because Decant never goes online for files.`] : []
  return { r, media, notes }
}

export async function convertDoc(job: DocJob, stage: Stage): Promise<DocResult> {
  if (job.to === 'pdf') return typeset(job, stage)
  const binary = BINARY_OUT.has(job.to)
  const embeds = EMBEDS.has(job.to)
  const { r, media, notes } = await runPandoc(job, job.to, {
    ...(binary ? { 'output-file': 'result' } : {}),
    ...(embeds ? {} : { 'extract-media': 'media' }),
  }, stage)
  const bytes: Uint8Array | undefined = binary
    ? r.files.result ? new Uint8Array(await (r.files.result as Blob).arrayBuffer()) : undefined
    : new TextEncoder().encode(job.to === 'typst' ? repairTypst(r.stdout) : r.stdout)
  if (!bytes?.length) throw new Error(reason(r.stderr) || 'This document is empty, so there was nothing to convert.')
  return { bytes, media: embeds ? {} : media, notes }
}

async function typeset(job: DocJob, stage: Stage): Promise<DocResult> {
  const s = job.settings
  if (job.from !== 'typst') warmDoc(true, stage)
  let source: string
  let media: Record<string, Uint8Array> = {}
  let notes: string[] = []
  if (job.from === 'typst') source = new TextDecoder().decode(job.bytes)
  else {
    const out = await runPandoc(job, 'typst', {
      'extract-media': 'media',
      variables: {
        papersize: s.paper, margin: { x: `${s.margin}mm`, y: `${s.margin}mm` },
        mainfont: FONT_NAMES[s.font], mathfont: 'Noto Sans Math', codefont: 'Noto Sans Mono',
        fontsize: `${s.fontSize}pt`, linestretch: s.lineHeight, columns: Number(s.columns),
        ...(s.numberSections ? { 'section-numbering': '1.1.1' } : {}),
        ...(s.linkColor ? { linkcolor: '0b6b5b' } : {}),
      },
    }, stage)
    if (!out.r.stdout) throw new Error(reason(out.r.stderr) || 'This document could not be read.')
    ;({ media, notes } = out)
    // The template has no variables for these, so its defaults are swapped directly.
    source = out.r.stdout
      .replace('paper: paper,', `paper: paper, flipped: ${s.landscape ? 'true' : 'false'},`)
      .replace('justify: true,', `justify: ${s.justify ? 'true' : 'false'},`)
    if (!s.pageNumbers) source = source.replace('numbering: pagenumbering,', 'numbering: none,')
  }
  source = repairTypst(source)
  const compiler = await loadTypst(stage)
  stage('Typesetting')
  compiler.reset()
  compiler.reset_shadow()
  let skipped = 0
  const names = new Set(Object.keys(media))
  source = source.replace(/image\("((?:[^"\\]|\\.)*)"/g, (all, path: string) => {
    const clean = path.replace(/^\.?\//, '')
    if (names.has(clean) && TYPST_IMAGES.test(clean)) return all
    skipped++
    return 'image("/blank.svg"'
  })
  compiler.map_shadow('/blank.svg', BLANK)
  for (const [name, data] of Object.entries(media)) compiler.map_shadow('/' + name, data)
  compiler.add_source('/main.typ', source)
  if (skipped) notes = [`${skipped} ${skipped === 1 ? 'picture' : 'pictures'} could not be placed in the PDF.`]
  let out: { result?: Uint8Array; diagnostics?: unknown }
  try {
    out = compiler.compile('/main.typ', null, 'pdf', 1)
  } catch (e) {
    out = { diagnostics: String(e) }
  }
  if (!out.result) {
    const d = JSON.stringify(out.diagnostics ?? '')
    throw new Error(`The PDF could not be typeset. ${/message[\\":\s]+([^"\\]+)/.exec(d)?.[1] ?? d.slice(0, 160)}`)
  }
  return { bytes: new Uint8Array(out.result), media: {}, notes }
}
