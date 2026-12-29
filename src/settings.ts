import { CLEANS_IN_PLACE, RASTER_ANIMATED, format, isClean, type Format } from './formats'

export type Settings = Record<string, any>
type When = (s: Settings) => boolean
interface Base { key: string; label: string; help?: string; when?: When }
export type Control =
  | (Base & { type: 'range'; def: number; min: number; max: number; step?: number; unit?: string })
  | (Base & { type: 'number'; def: number; min: number; max: number; unit?: string; empty?: string })
  | (Base & { type: 'choice' | 'select'; def: string; options: [string, string][] })
  | (Base & { type: 'switch'; def: boolean })
  | (Base & { type: 'text' | 'password'; def: string; placeholder?: string })
  | (Base & { type: 'color'; def: string })
  | (Base & { type: 'time'; def: number })
  /** A file size, kept in KB. */
  | (Base & { type: 'size'; def: number })
export interface Group { title: string; controls: Control[] }

const range = (key: string, label: string, def: number, min: number, max: number, more: Partial<Base> & { step?: number; unit?: string } = {}): Control => ({ type: 'range', key, label, def, min, max, ...more })
const num = (key: string, label: string, max: number, more: Partial<Base> & { def?: number; min?: number; unit?: string; empty?: string } = {}): Control => ({ type: 'number', key, label, def: 0, min: 0, max, empty: 'Auto', ...more })
const choice = (key: string, label: string, options: [string, string][], more: Partial<Base> & { def?: string } = {}): Control => ({ type: 'choice', key, label, def: options[0][0], options, ...more })
const select = (key: string, label: string, options: [string, string][], more: Partial<Base> & { def?: string } = {}): Control => ({ type: 'select', key, label, def: options[0][0], options, ...more })
const toggle = (key: string, label: string, def: boolean, more: Partial<Base> = {}): Control => ({ type: 'switch', key, label, def, ...more })
const words = (key: string, label: string, placeholder = '', more: Partial<Base> = {}): Control => ({ type: 'text', key, label, def: '', placeholder, ...more })
const time = (key: string, label: string, more: Partial<Base> = {}): Control => ({ type: 'time', key, label, def: 0, ...more })

/** The settings most people come for. The rest wait behind "Show all". */
export const MAIN = new Set(['size', 'limitKB', 'shrink', 'quality', 'resize', 'percent', 'width', 'height', 'crop', 'paper', 'picturePaper', 'landscape', 'fontSize', 'pageNumbers', 'pages', 'renderDpi', 'start', 'end', 'at', 'mute', 'audioBitrate', 'sheet', 'sheetName', 'delimiter', 'indent'])

/** How big the finished file may be. "Small" and "Tiny" are ready-made; "Exact" is held to by trying again until it fits. */
const sizeGroup = (more: Control[], shrinks: string, when?: When, help?: string): Group => ({
  title: 'File size', controls: [
    choice('size', 'File size', [['quality', 'Normal'], ['small', 'Small'], ['tiny', 'Tiny'], ['limit', 'Exact']], { when, help }),
    { type: 'size', key: 'limitKB', label: 'Keep under', def: 1000, when: (s) => s.size === 'limit' && (!when || when(s)) },
    ...(shrinks ? [toggle('shrink', shrinks, true, { help: 'Only if the limit can’t be met another way.', when: (s) => s.size === 'limit' && (!when || when(s)) })] : []),
    ...more,
  ],
})
const normal: When = (s) => s.size === 'quality'
/** Formats that can get smaller by dropping colors, and so can meet a limit. */
const SIZED_PICTURES = new Set(['png', 'gif', 'tiff', 'bmp'])

const HAS_QUALITY = new Set(['jpg', 'webp', 'avif', 'jxl', 'jp2', 'j2k', 'jng'])
const HAS_LOSSLESS = new Set(['webp', 'avif', 'jxl'])
const HAS_PROFILE = new Set(['jpg', 'png', 'webp', 'avif', 'tiff', 'psd', 'psb', 'jp2', 'j2k', 'miff'])
const HAS_ALPHA = new Set(['ico', 'cur', 'png', 'webp', 'avif', 'gif', 'tiff', 'jxl', 'psd', 'psb', 'tga', 'dds', 'exr', 'qoi'])
/** Formats with a place to store print resolution. */
const HAS_DPI = new Set(['jpg', 'png', 'tiff', 'psd', 'psb', 'bmp', 'pcx', 'eps', 'ps'])
const OPAQUE = new Set(['jpg', 'heic', 'pdf'])
const PALETTED = new Set(['png', 'gif', 'bmp', 'tiff', 'pcx', 'xpm'])

function imageGroups(from: Format, to: Format): Group[] {
  const id = to.id
  // A drawn page or vector has no camera data left in it.
  const camera = !['pdf', 'svg', 'gif'].includes(from.id) && from.engine !== 'pdf'
  const output: Control[] = []
  const amount: Control[] = []
  if (HAS_LOSSLESS.has(id)) amount.push(toggle('lossless', 'Lossless', false, { help: 'Every pixel stays the same. Files are larger.', when: normal }))
  if (HAS_QUALITY.has(id)) amount.push(range('quality', 'Quality', 82, 1, 100, { unit: '%', when: (s) => normal(s) && !s.lossless }))
  if (id === 'jpg') output.push(
    select('chroma', 'Color detail', [['420', 'Standard (4:2:0)'], ['422', 'High (4:2:2)'], ['444', 'Full (4:4:4)']], { help: 'Full keeps red text and fine color edges sharp.' }),
  )
  if (id === 'jpg' || id === 'png') output.push(toggle('progressive', 'Progressive', false, { help: 'Shows a rough picture first while a page loads.' }))
  if (['png', 'webp', 'avif', 'jxl'].includes(id)) output.push(range('effort', 'Compression effort', id === 'avif' ? 4 : 6, 1, 9, { help: 'Higher takes longer and makes a smaller file.' }))
  if (PALETTED.has(id)) output.push(
    select('colors', 'Colors', [['0', 'All'], ['256', '256'], ['128', '128'], ['64', '64'], ['32', '32'], ['16', '16'], ['8', '8'], ['2', '2']], { help: 'Fewer colors make a much smaller file.' }),
    toggle('dither', 'Dither', true, { help: 'Hides banding when colors are reduced.', when: (s) => s.colors !== '0' }),
  )
  if (id === 'ico') output.push(choice('iconSizes', 'Sizes inside', [['all', 'All (16 to 256)'], ['one', 'One']]))
  if (RASTER_ANIMATED.has(from.id) || from.id === 'tiff') output.push(
    choice('frames', from.id === 'tiff' ? 'Pages' : 'Frames', [['all', 'Keep all'], ['one', 'Pick one']], { help: 'Formats that hold one picture use the frame you pick.' }),
    num('frameNumber', 'Number', 9999, { def: 1, min: 1, when: (s) => s.frames === 'one' || !RASTER_ANIMATED.has(to.id) }),
  )
  const groups: Group[] = []
  if (HAS_QUALITY.has(id) || SIZED_PICTURES.has(id)) groups.push(sizeGroup(amount, 'May make the picture smaller'))
  if (output.length) groups.push({ title: 'Output', controls: output })
  if (from.id === 'svg') groups.push({ title: 'Drawing', controls: [num('svgWidth', 'Draw at width', 16000, { unit: 'px', empty: 'Own size', help: 'SVG has no fixed size, so it stays sharp at any width.' })] })
  groups.push(
    {
      title: 'Size and shape', controls: [
        select('resize', 'Resize', [['none', 'Keep size'], ['percent', 'By percent'], ['fit', 'Fit inside'], ['fill', 'Fill and crop'], ['stretch', 'Stretch']]),
        range('percent', 'Scale', 50, 1, 400, { unit: '%', when: (s) => s.resize === 'percent' }),
        num('width', 'Width', 16000, { unit: 'px', when: (s) => ['fit', 'fill', 'stretch'].includes(s.resize) }),
        num('height', 'Height', 16000, { unit: 'px', when: (s) => ['fit', 'fill', 'stretch'].includes(s.resize) }),
        toggle('noUpscale', 'Never enlarge', true, { when: (s) => s.resize === 'fit' }),
        select('filter', 'Resampling', [['lanczos', 'Sharp (Lanczos)'], ['mitchell', 'Smooth (Mitchell)'], ['point', 'Pixel art (nearest)']], { when: (s) => s.resize !== 'none' }),
        select('crop', 'Crop to', [['none', 'No crop'], ['1:1', 'Square 1:1'], ['4:5', 'Portrait 4:5'], ['3:4', 'Portrait 3:4'], ['9:16', 'Story 9:16'], ['4:3', 'Classic 4:3'], ['3:2', 'Photo 3:2'], ['16:9', 'Wide 16:9']]),
        choice('rotate', 'Rotate', [['0', '0°'], ['90', '90°'], ['180', '180°'], ['270', '270°']]),
        toggle('flipH', 'Mirror', false),
        toggle('flipV', 'Flip upside down', false),
        toggle('trimEdges', 'Trim plain edges', false),
        ...(camera ? [toggle('autoOrient', 'Use camera rotation', true)] : []),
      ],
    },
    {
      title: 'Color and detail', controls: [
        toggle('autoLevel', 'Auto levels', false),
        range('brightness', 'Brightness', 0, -100, 100),
        range('contrast', 'Contrast', 0, -100, 100),
        range('saturation', 'Saturation', 100, 0, 200, { unit: '%' }),
        range('hue', 'Hue', 0, -180, 180, { unit: '°' }),
        select('look', 'Look', [['none', 'Original'], ['grey', 'Greyscale'], ['sepia', 'Sepia'], ['negative', 'Negative']]),
        range('sharpen', 'Sharpen', 0, 0, 5, { step: 0.1 }),
        range('blur', 'Blur', 0, 0, 20, { step: 0.5 }),
        ...(HAS_ALPHA.has(id) && !OPAQUE.has(from.id) ? [toggle('flatten', 'Fill transparency', false)] : []),
        ...(OPAQUE.has(from.id) ? [] : [{ type: 'color', key: 'background', label: 'Background', def: '#ffffff', when: (s: Settings) => !HAS_ALPHA.has(id) || s.flatten } as Control]),
      ],
    },
    {
      title: 'File details', controls: [
        ...(camera ? [toggle('stripMeta', 'Remove metadata', true, { help: 'Location, camera, dates and thumbnails.' }), ...(HAS_PROFILE.has(id) ? [toggle('keepProfile', 'Keep color profile', true, { when: (s) => s.stripMeta })] : [])] : []),
        ...(HAS_DPI.has(id) ? [num('dpi', 'Print resolution', 2400, { unit: 'DPI', empty: 'Keep' })] : []),
      ],
    },
  )
  return groups.filter((g) => g.controls.length)
}

const PAPER: [string, string][] = [['a4', 'A4'], ['us-letter', 'US Letter'], ['us-legal', 'US Legal'], ['a3', 'A3'], ['a5', 'A5'], ['iso-b5', 'B5']]
const TEXT_MARKUP = new Set(['md', 'gfm', 'commonmark', 'mmd', 'phpmd', 'markua', 'rst', 'adoc', 'org', 'textile', 'djot', 'muse', 'txt', 'tex', 'typ', 'mediawiki', 'texi', 'man'])

// Formats whose writers leave these out, found by converting with each setting on and off (test/structure.mjs).
const NO_TOC = new Set(['fb2', 'adoc', 'org', 'textile', 'djot', 'muse', 'bbcode', 'docbook', 'docbook4', 'jats', 'tei', 'icml', 'opml', 'jira', 'man', 'haddock'])
const NO_LANG = new Set(['txt', 'rtf', 'phpmd', 'markua', 'rst', 'adoc', 'org', 'textile', 'djot', 't2t', 'bbcode', 'docbook4', 'jats', 'icml', 'opml', 'texi', 'mediawiki', 'dokuwiki', 'jira', 'xwiki', 'zimwiki', 'man', 'ms', 'haddock', 'vimdoc'])
const NO_TITLE = new Set(['phpmd', 'markua', 'textile', 'bbcode', 'icml', 'mediawiki', 'dokuwiki', 'jira', 'xwiki', 'zimwiki', 'haddock'])
const NUMBERED = new Set(['html', 'slides', 'epub', 'epub2', 'docx', 'tex', 'typ'])

function docGroups(to: Format): Group[] {
  const page = to.id === 'pdf' || to.family === 'image'
  const groups: Group[] = []
  if (page) groups.push({
    title: 'Page', controls: [
      select('paper', 'Paper', PAPER),
      toggle('landscape', 'Landscape', false),
      range('margin', 'Margins', 25, 5, 60, { unit: 'mm' }),
      choice('columns', 'Columns', [['1', '1'], ['2', '2'], ['3', '3']]),
      toggle('pageNumbers', 'Page numbers', true),
    ],
  }, {
    title: 'Type', controls: [
      choice('font', 'Font', [['serif', 'Source Serif'], ['sans', 'Noto Sans'], ['inter', 'Inter']]),
      range('fontSize', 'Text size', 11, 7, 20, { step: 0.5, unit: 'pt' }),
      range('lineHeight', 'Line spacing', 1.2, 0.8, 2.4, { step: 0.05, unit: '×' }),
      toggle('justify', 'Justify text', false),
      toggle('linkColor', 'Color links', true),
    ],
  })
  if (to.id === 'tex' || to.id === 'beamer') groups.push({ title: 'Page', controls: [...(to.id === 'tex' ? [select('paper', 'Paper', PAPER.slice(0, 2))] : []), range('margin', 'Margins', 25, 5, 60, { unit: 'mm' }), range('fontSize', 'Text size', 11, 10, 12, { unit: 'pt' })] })
  const structure: Control[] = [
    ...(NO_TOC.has(to.id) ? [] : [toggle('toc', 'Table of contents', false), range('tocDepth', 'Contents depth', 3, 1, 6, { when: (s) => s.toc })]),
    ...(NUMBERED.has(to.id) || page ? [toggle('numberSections', 'Number headings', false)] : []),
    select('shiftHeadings', 'Heading levels', [['0', 'Keep'], ['1', 'One smaller'], ['2', 'Two smaller'], ['-1', 'One larger']]),
  ]
  if (['html', 'slides', 'epub', 'epub2', 'docx', 'pdf', 'pptx'].includes(to.id) || page) structure.push(
    select('highlight', 'Code colors', [['pygments', 'Pygments'], ['tango', 'Tango'], ['kate', 'Kate'], ['haddock', 'Haddock'], ['breezedark', 'Breeze Dark'], ['espresso', 'Espresso'], ['zenburn', 'Zenburn'], ['monochrome', 'Monochrome']]),
  )
  if (TEXT_MARKUP.has(to.id)) structure.push(
    select('wrap', 'Line breaks', [['none', 'One line per paragraph'], ['auto', 'Wrap at a width'], ['preserve', 'Keep from source']]),
    range('wrapWidth', 'Wrap width', 80, 40, 160, { unit: 'characters', when: (s) => s.wrap === 'auto' }),
  )
  if (to.exts.includes('md')) structure.push(toggle('referenceLinks', 'Links as footnotes', false, { help: 'Moves web addresses to the end of the file.' }))
  groups.push({ title: 'Structure', controls: structure })
  groups.push({ title: 'File details', controls: [
    ...(NO_TITLE.has(to.id) ? [] : [words('title', 'Title', 'From the document')]), ...(NO_TITLE.has(to.id) || to.id === 'rst' ? [] : [words('author', 'Author', 'From the document')]), ...(NO_LANG.has(to.id) ? [] : [words('lang', 'Language', 'en-GB')]),
  ] })
  return groups.filter((g) => g.controls.length)
}

const pageRange = words('pages', 'Pages', 'All, or 1-3, 5')
const pdfToImage: Group = { title: 'Pages', controls: [pageRange, range('renderDpi', 'Resolution', 150, 36, 600, { unit: 'DPI', step: 1 }), toggle('transparentPage', 'See-through paper', false)] }

const PDF_FILE: Group = {
  title: 'PDF', controls: [
    pageRange,
    choice('pdfRotate', 'Rotate pages', [['0', '0°'], ['90', '90°'], ['180', '180°'], ['270', '270°']]),
    toggle('stripMeta', 'Remove metadata', false, { help: 'Title, author, dates and the app that made it.' }),
    { type: 'password', key: 'password', label: 'Lock with password', def: '', placeholder: 'None' },
  ],
}
const PICTURE_PAGE: Group = {
  title: 'Page', controls: [
    select('picturePaper', 'Paper', [['fit', 'Match the picture'], ...PAPER]),
    toggle('landscape', 'Landscape', false, { when: (s) => s.picturePaper !== 'fit' }),
    range('pictureMargin', 'Margins', 0, 0, 60, { unit: 'mm' }),
  ],
}
const pictureQuality = range('quality', 'Picture quality', 88, 10, 100, { unit: '%', when: normal })
const pdfSize = sizeGroup([], '', undefined, 'Packs the pictures inside. Words stay sharp.')

function dataGroups(from: Format, to: Format): Group[] {
  const groups: Group[] = []
  const read: Control[] = []
  if (from.engine === 'sheet') {
    if (from.id === 'csv') read.push(select('inDelimiter', 'Separated by', [['auto', 'Work it out'], ['comma', 'Comma'], ['semicolon', 'Semicolon'], ['tab', 'Tab'], ['pipe', 'Pipe']]))
    else if (!['tsv', 'dbf', 'dif', 'slk'].includes(from.id)) read.push(
      choice('sheet', 'Sheets', [['all', 'All'], ['first', 'First'], ['named', 'By name']]),
      words('sheetName', 'Sheet name', 'First sheet', { when: (s) => s.sheet === 'named' }),
    )
    if (to.engine === 'data') read.push(toggle('header', 'First row is headings', true))
    if (to.family === 'data' && (to.engine === 'data' || ['csv', 'tsv'].includes(from.id))) read.push(toggle('typed', 'Recognize numbers and dates', true, { help: 'Turn off to keep codes like 00123 as they are.' }))
  }
  if (read.length) groups.push({ title: 'Reading', controls: read })
  const write: Control[] = []
  if (to.id === 'csv') write.push(
    choice('delimiter', 'Separate with', [['comma', 'Comma'], ['semicolon', 'Semicolon'], ['pipe', 'Pipe']]),
    toggle('bom', 'Mark as Unicode for Excel', false, { help: 'Fixes accented letters when Excel opens the file.' }),
  )
  if (to.id === 'csv' || to.id === 'tsv') write.push(toggle('quoteAll', 'Quote every value', false), toggle('skipBlank', 'Skip blank rows', true))
  if (['xlsx', 'xls', 'xlsm', 'xlsb', 'ods', 'fods'].includes(to.id)) write.push(toggle('fitColumns', 'Fit column widths', true))
  if (to.engine === 'data') {
    if (to.id !== 'ndjson' && to.id !== 'toml') write.push(choice('indent', 'Indent', [['2', '2 spaces'], ['4', '4 spaces'], ...(to.id === 'yaml' ? [] : [['tab', 'Tab'], ['0', 'None']] as [string, string][])]))
    write.push(toggle('sortKeys', 'Sort keys', false))
    if (to.id === 'xml') write.push(words('rootName', 'Outer element', 'root'))
    if (to.id === 'xml' || to.id === 'toml') write.push(words('rowName', 'Row element', 'row'))
  }
  if (write.length) groups.push({ title: 'Writing', controls: write })
  return groups
}

export const VIDEO_CODECS: Record<string, [string[], string[]]> = {
  mp4: [['h264', 'mpeg4'], ['aac', 'mp3', 'ac3']], m4v: [['h264', 'mpeg4'], ['aac', 'ac3']], mov: [['h264', 'prores', 'mjpeg', 'mpeg4'], ['aac', 'alac', 'pcm']],
  webm: [['vp9', 'vp8'], ['opus', 'vorbis']], mkv: [['h264', 'vp9', 'vp8', 'mpeg4', 'ffv1'], ['aac', 'opus', 'vorbis', 'mp3', 'flac', 'ac3']],
  avi: [['mpeg4', 'h264', 'mjpeg'], ['mp3', 'ac3', 'pcm']], wmv: [['wmv2', 'wmv1'], ['wmav2']], asf: [['wmv2', 'wmv1'], ['wmav2']],
  mpg: [['mpeg2', 'mpeg1'], ['mp2']], vob: [['mpeg2'], ['ac3', 'mp2']], ts: [['h264', 'mpeg2'], ['aac', 'mp2', 'ac3']], mxf: [['mpeg2'], ['pcm']],
  flv: [['h264', 'flv1'], ['aac', 'mp3']], f4v: [['h264'], ['aac']], '3gp': [['h264', 'mpeg4'], ['aac']], '3g2': [['h264', 'mpeg4'], ['aac']], ogv: [['theora'], ['vorbis']],
}
const CODEC_NAMES: Record<string, string> = {
  h264: 'H.264', mpeg4: 'MPEG-4', vp9: 'VP9', vp8: 'VP8', prores: 'ProRes', mjpeg: 'Motion JPEG', ffv1: 'FFV1 (lossless)', mpeg2: 'MPEG-2', mpeg1: 'MPEG-1', wmv2: 'WMV 8', wmv1: 'WMV 7', flv1: 'Sorenson', theora: 'Theora',
  aac: 'AAC', mp3: 'MP3', ac3: 'Dolby Digital', alac: 'Apple Lossless', pcm: 'Uncompressed', opus: 'Opus', vorbis: 'Vorbis', flac: 'FLAC', wmav2: 'WMA', mp2: 'MP2',
}
const named = (ids: string[]): [string, string][] => ids.map((id) => [id, CODEC_NAMES[id]])
const BITRATES: [string, string][] = [['64', '64 kbps'], ['96', '96 kbps'], ['128', '128 kbps'], ['160', '160 kbps'], ['192', '192 kbps'], ['256', '256 kbps'], ['320', '320 kbps']]
const LOSSLESS_AUDIO = new Set(['wav', 'flac', 'aiff', 'alac', 'caf', 'au', 'wv', 'tta', 'w64', 'voc'])

const clip: Group = { title: 'Clip', controls: [time('start', 'Start'), time('end', 'End', { help: 'Leave at zero to keep the rest.' }), range('speed', 'Speed', 1, 0.25, 4, { step: 0.05, unit: '×' })] }
const sound = (more: Control[] = []): Control[] => [
  range('volume', 'Volume', 100, 0, 300, { unit: '%' }),
  toggle('normalize', 'Even out loudness', false, { help: 'Matches the level streaming services use.' }),
  ...more,
]
const picture: Control[] = [
  select('height', 'Resolution', [['0', 'Keep'], ['2160', '4K (2160p)'], ['1440', '1440p'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p'], ['240', '240p']]),
  select('fps', 'Frame rate', [['0', 'Keep'], ['60', '60'], ['50', '50'], ['30', '30'], ['25', '25'], ['24', '24'], ['15', '15']]),
  select('crop', 'Crop to', [['none', 'No crop'], ['16:9', 'Wide 16:9'], ['9:16', 'Story 9:16'], ['1:1', 'Square 1:1'], ['4:5', 'Portrait 4:5'], ['4:3', 'Classic 4:3']]),
  choice('rotate', 'Rotate', [['0', '0°'], ['90', '90°'], ['180', '180°'], ['270', '270°']]),
  toggle('flipH', 'Mirror', false),
  toggle('deinterlace', 'Remove interlacing', false, { help: 'For old TV and camcorder footage.' }),
  toggle('denoise', 'Reduce grain', false),
]

function mediaGroups(from: Format, to: Format): Group[] {
  if (to.engine === 'subs') return [{ title: 'Track', controls: [num('track', 'Subtitle track', 50, { def: 1, min: 1 })] }]
  if (to.family === 'video') {
    const [video, audio] = VIDEO_CODECS[to.id]
    const encodes: When = (s) => s.videoCodec !== 'copy'
    // These three keep nearly everything on purpose, so they can't be held to a size.
    const holds: When = (s) => !['copy', 'ffv1', 'prores', 'mjpeg'].includes(s.videoCodec)
    return [
      sizeGroup([range('quality', 'Quality', 75, 1, 100, { unit: '%', when: (s) => encodes(s) && (normal(s) || !holds(s)) })], 'May lower the resolution', holds),
      {
        title: 'Video', controls: [
          select('videoCodec', 'Codec', [...named(video), ['copy', 'Keep original (instant)']], { help: 'Keeping the original changes only the container.' }),
          choice('pace', 'Encoding', [['fast', 'Fast'], ['balanced', 'Balanced'], ['small', 'Smallest']], { when: (s) => encodes(s) && ['h264', 'vp9', 'vp8'].includes(s.videoCodec) }),
        ],
      },
      { title: 'Picture', controls: picture.map((c) => ({ ...c, when: encodes })) },
      clip,
      {
        title: 'Sound', controls: [
          toggle('mute', 'Remove sound', false),
          ...[select('audioCodec', 'Codec', [...named(audio), ['copy', 'Keep original']]), select('audioBitrate', 'Bitrate', BITRATES, { def: '160' }), ...sound()].map((c) => ({ ...c, when: (s: Settings) => !s.mute && (c.key !== 'audioBitrate' || normal(s) || !holds(s)) })),
        ],
      },
      { title: 'Finish', controls: [range('fadeIn', 'Fade in', 0, 0, 10, { step: 0.5, unit: 's', when: encodes }), range('fadeOut', 'Fade out', 0, 0, 10, { step: 0.5, unit: 's', when: encodes }), toggle('stripMeta', 'Remove metadata', true, { help: 'Location, device and dates.' }), ...(['mp4', 'mov', 'm4v'].includes(to.id) ? [toggle('faststart', 'Start before it has loaded', true, { help: 'For video on web pages.' })] : [])] },
    ]
  }
  if (to.family === 'image') {
    const moving = to.id !== 'jpg' && to.id !== 'png'
    if (!moving) return [
      { title: 'Frames', controls: [choice('grab', 'Save', [['one', 'One frame'], ['every', 'Every few seconds']]), time('at', 'Frame at', { when: (s) => s.grab === 'one' }), range('interval', 'Every', 5, 0.5, 60, { step: 0.5, unit: 's', when: (s) => s.grab === 'every' }), ...(to.id === 'jpg' ? [range('quality', 'Quality', 85, 1, 100, { unit: '%' })] : [])] },
      { title: 'Picture', controls: picture.filter((c) => c.key !== 'fps') },
    ]
    return [
      ...(to.id === 'apng' ? [] : [sizeGroup(to.id === 'webp' ? [range('quality', 'Quality', 75, 1, 100, { unit: '%', when: normal })] : [], '')]),
      {
        title: 'Animation', controls: [
          select('height', 'Height', [['0', 'Keep'], ['720', '720 px'], ['480', '480 px'], ['360', '360 px'], ['240', '240 px'], ['160', '160 px']], { def: '360' }),
          select('fps', 'Frame rate', [['0', 'Keep'], ['30', '30'], ['24', '24'], ['15', '15'], ['10', '10']], { def: '15' }),
          ...(to.id === 'gif' ? [select('colors', 'Colors', [['256', '256'], ['128', '128'], ['64', '64'], ['32', '32']]), select('ditherKind', 'Dither', [['sierra2_4a', 'Smooth'], ['bayer', 'Pattern (smaller)'], ['none', 'None']])] : []),
          toggle('loop', 'Loop forever', true),
          toggle('reverse', 'Play backwards', false),
        ],
      },
      clip,
      { title: 'Picture', controls: picture.filter((c) => c.key !== 'fps' && c.key !== 'height') },
    ]
  }
  const lossless = LOSSLESS_AUDIO.has(to.id)
  return [
    ...(lossless ? [] : [sizeGroup([select('audioBitrate', 'Bitrate', BITRATES, { def: '192', when: normal })], '')]),
    {
      title: 'Audio', controls: [
        ...(['wav', 'flac', 'aiff', 'alac', 'caf', 'w64', 'wv'].includes(to.id) ? [choice('bits', 'Bit depth', [['16', '16-bit'], ['24', '24-bit']])] : []),
        select('sampleRate', 'Sample rate', [['0', 'Keep'], ...(to.id === 'opus' ? [] : [['44100', '44.1 kHz']] as [string, string][]), ['48000', '48 kHz'], ...(lossless ? [['22050', '22 kHz (half the size)']] as [string, string][] : []), ...(lossless && to.id !== 'voc' ? [['96000', '96 kHz']] as [string, string][] : [])]),
        choice('channels', 'Channels', [['0', 'Keep'], ['1', 'Mono'], ['2', 'Stereo']]),
      ],
    },
    clip,
    { title: 'Sound', controls: sound([range('bass', 'Bass', 0, -20, 20, { unit: 'dB' }), range('treble', 'Treble', 0, -20, 20, { unit: 'dB' }), toggle('trimSilence', 'Cut silence at the start', false), range('fadeIn', 'Fade in', 0, 0, 10, { step: 0.5, unit: 's' }), range('fadeOut', 'Fade out', 0, 0, 10, { step: 0.5, unit: 's' })]) },
    { title: 'File details', controls: [toggle('stripMeta', 'Remove metadata', false, { help: 'Title, artist and album.' }), ...(['mp3', 'm4a', 'flac'].includes(to.id) && ['mp3', 'm4a', 'flac'].includes(from.id) ? [toggle('keepCover', 'Keep cover art', true)] : [])] },
  ]
}

const choosing: When = (s) => s.remove === 'custom'
/** Clean's settings. A switch that is on means that kind of detail is taken out. */
function cleanGroups(from: Format): Group[] {
  const inPlace = CLEANS_IN_PLACE.has(from.id), drawn: When = (s) => !inPlace || s.redraw
  return [{
    title: 'Remove', controls: [
      choice('remove', 'Take out', [['all', 'Everything'], ['location', 'Location'], ['custom', 'Choose']], { help: 'Content Credentials, hidden thumbnails and maker notes always go: they can hold your location.' }),
      toggle('rm_location', 'Location', true, { when: choosing }),
      toggle('rm_camera', from.family === 'video' ? 'Device' : 'Camera and device', true, { when: choosing }),
      toggle('rm_dates', 'Dates and times', true, { when: choosing }),
      toggle('rm_author', 'Author and captions', true, { when: choosing }),
      ...(from.family === 'video' ? [] : [toggle('rm_ai', 'AI prompts and settings', true, { when: choosing }), toggle('keepProfile', 'Keep color profile', true, { help: 'Stops colors shifting on wide-gamut photos.' })]),
      toggle('rename', 'Random file name', false, { help: 'Names like IMG_2041 can give things away too.' }),
    ],
  }, ...(from.family === 'video' || from.id === 'apng' ? [] : [{
    title: 'New picture', controls: [
      ...(inPlace ? [toggle('redraw', 'Draw the picture again', false, { help: from.id === 'gif' ? 'Makes a brand-new file. Only the first frame is kept.' : 'Makes a brand-new file, so nothing old can come along.' })] : []),
      select('redrawTo', 'Save as', [['same', from.id === 'heic' ? 'JPG' : ['jpg', 'png', 'webp', 'avif'].includes(from.id) ? 'Same format' : 'PNG'], ...(from.id === 'heic' ? [] : [['jpg', 'JPG'] as [string, string]]), ['png', 'PNG'], ['webp', 'WebP']], { when: drawn }),
      choice('redrawQuality', 'Quality', [['smart', 'Smart'], ['90', '90%'], ['70', '70%'], ['50', '50%']], { when: drawn, help: 'Smart finds the smallest file that still looks the same. PNG always keeps every pixel.' }),
      toggle('fingerprint', 'Change the fingerprint', false, { when: drawn, help: 'A tiny turn, resize and some grain, so copies are harder to match.' }),
    ],
  }])]
}

export function groupsFor(from: Format, to: Format): Group[] {
  if (isClean(to)) return cleanGroups(from)
  if (from.engine === 'media' && from.family !== 'image') return mediaGroups(from, to)
  if (from.family === 'image') {
    if (to.family === 'video' || to.id === 'apng') return mediaGroups(from, to).filter((g) => g.title !== 'Sound').map((g) => ({ ...g, controls: g.controls.filter((c) => c.key !== 'stripMeta') }))
    if (to.id === 'pdf') return [sizeGroup(['jpg', 'heic'].includes(from.id) ? [pictureQuality] : [], 'May make the picture smaller'), PICTURE_PAGE, ...imageGroups(from, format('png')).filter((g) => !['File size', 'Output', 'File details'].includes(g.title))]
    if (to.family === 'document') return [{ title: 'File details', controls: [words('title', 'Title', 'File name'), words('author', 'Author')] }]
    return imageGroups(from, to)
  }
  if (from.engine === 'pdf') {
    if (to.id === 'pdf') return [pdfSize, PDF_FILE]
    if (to.family === 'image') return [pdfToImage, ...imageGroups(from, to)]
    return [{ title: 'Reading', controls: [pageRange, toggle('joinLines', 'Join broken lines', true, { help: 'Rebuilds paragraphs from the lines on the page.' })] }, ...docGroups(to).map((g) => ({ ...g, controls: g.controls.filter((c) => c.key !== 'highlight') }))]
  }
  if (from.engine === 'doc') {
    if (to.family === 'data') return [{ title: 'Tables', controls: [choice('sheet', 'Tables', [['all', 'All'], ['first', 'First']])] }, ...dataGroups(from, to)]
    if (to.family === 'image') return [...docGroups(to), pdfToImage, ...imageGroups(from, to).filter((g) => g.title === 'Output' || g.title === 'File size')]
    return to.id === 'pdf' ? [pdfSize, ...docGroups(to)] : docGroups(to)
  }
  if (from.engine === 'sheet' || from.engine === 'data') {
    if (to.family !== 'document') return dataGroups(from, to)
    // The page holds only tables, so settings for running text would do nothing.
    const prose = ['lineHeight', 'justify', 'linkColor']
    return [...dataGroups(from, to), ...docGroups(to).filter((g) => g.title !== 'Structure').map((g) => ({ ...g, controls: g.controls.filter((c) => !prose.includes(c.key)) }))]
  }
  if (from.engine === 'subs') return [{ title: 'Timing', controls: [range('shift', 'Shift', 0, -60, 60, { step: 0.1, unit: 's', help: 'Moves every line earlier or later.' })] }]
  if (from.engine === 'archive') return [{ title: 'Password', controls: [{ type: 'password', key: 'openWith', label: 'To open', def: '', placeholder: 'If it is locked' }, ...(to.id === 'zip' ? [{ type: 'password', key: 'password', label: 'Lock with password', def: '', placeholder: 'None', help: 'Uses AES-256. Some older unzip tools can’t open it.' } as Control] : [])] }]
  return []
}

/** Every control's default, so engines can read any key without checking the format pair. */
const BASE: Settings = {
  quality: 82, effort: 6, colors: '0', dither: true, iconSizes: 'all', frames: 'all', frameNumber: 1, resize: 'none', percent: 50, width: 0, height: 0,
  noUpscale: true, filter: 'lanczos', crop: 'none', rotate: '0', autoOrient: true, brightness: 0, contrast: 0, saturation: 100, hue: 0, look: 'none', sharpen: 0, blur: 0,
  remove: 'all', rm_location: true, rm_camera: true, rm_dates: true, rm_author: true, rm_ai: true, rename: false, redraw: false, redrawTo: 'same', redrawQuality: 'smart', fingerprint: false,
  background: '#ffffff', stripMeta: true, keepProfile: true, dpi: 0, size: 'quality', limitKB: 1000, shrink: true, chroma: '420',
  paper: 'a4', margin: 25, columns: '1', pageNumbers: true, font: 'serif', fontSize: 11, lineHeight: 1.2, linkColor: true, tocDepth: 3, shiftHeadings: '0', highlight: 'pygments', wrap: 'none', wrapWidth: 80,
  pages: '', renderDpi: 150, pdfRotate: '0', picturePaper: 'fit', pictureMargin: 0, joinLines: true,
  sheet: 'all', header: true, typed: true, delimiter: 'comma', inDelimiter: 'auto', skipBlank: true, fitColumns: true, indent: '2',
  pace: 'fast', start: 0, end: 0, speed: 1, volume: 100, audioBitrate: '192', sampleRate: '0', channels: '0', bits: '16', fps: '0', loop: true, bass: 0, treble: 0, fadeIn: 0, fadeOut: 0, track: 1, shift: 0, at: 0, interval: 5, grab: 'one', ditherKind: 'sierra2_4a',
}

export function defaultsFor(from: Format, to: Format): Settings {
  const s = { ...BASE }
  for (const g of groupsFor(from, to)) for (const c of g.controls) s[c.key] = c.def
  return s
}
