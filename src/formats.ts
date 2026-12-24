export type Family = 'image' | 'document' | 'data' | 'video' | 'audio' | 'archive' | 'font'
export type Engine = 'image' | 'svg' | 'doc' | 'pdf' | 'sheet' | 'data' | 'media' | 'subs' | 'archive' | 'font'

export interface Format {
  id: string
  label: string
  family: Family
  engine: Engine
  exts: string[]
  mime: string
  read: boolean
  write: boolean
  /** The engine's own name when reading and writing. */
  reader: string
  writer: string
  group: string
}

export const FAMILIES: { id: Family; label: string; plural: string }[] = [
  { id: 'image', label: 'Image', plural: 'Images' },
  { id: 'data', label: 'Data', plural: 'Data' },
  { id: 'document', label: 'Document', plural: 'Documents' },
  { id: 'video', label: 'Video', plural: 'Video' },
  { id: 'audio', label: 'Audio', plural: 'Audio' },
  { id: 'archive', label: 'Archive', plural: 'Archives' },
  { id: 'font', label: 'Font', plural: 'Fonts' },
]

const list: Format[] = []

/** `spec` lines: id | label | extensions | mode (r, w, rw) | reader | writer | mime */
function add(family: Family, engine: Engine, group: string, spec: string) {
  for (const line of spec.trim().split('\n')) {
    const [id, label, exts, mode = 'rw', reader = '', writer = '', mime = ''] = line.split('|').map((s) => s.trim())
    list.push({
      id, label, family, engine, group,
      exts: exts.split(' '),
      read: mode.includes('r'),
      write: mode.includes('w'),
      reader: reader || id,
      writer: writer || reader || id,
      mime: mime || 'application/octet-stream',
    })
  }
}

add('image', 'image', 'Everyday', `
jpg | JPEG | jpg jpeg jpe jfif | rw | JPEG | | image/jpeg
png | PNG | png | rw | PNG | | image/png
webp | WebP | webp | rw | WEBP | | image/webp
avif | AVIF | avif | rw | AVIF | | image/avif
gif | GIF | gif | rw | GIF | | image/gif
heic | HEIC | heic heif hif | r | HEIC | | image/heic
tiff | TIFF | tif tiff | rw | TIFF | | image/tiff
bmp | BMP | bmp dib | rw | BMP | | image/bmp
ico | Windows icon | ico | rw | ICO | | image/x-icon
jxl | JPEG XL | jxl | rw | JXL | | image/jxl`)
add('image', 'svg', 'Everyday', `svg | SVG | svg | r | SVG | | image/svg+xml`)
add('image', 'media', 'Everyday', `apng | Animated PNG | apng | rw | apng | apng | image/apng`)
add('image', 'image', 'Design and 3D', `
psd | Photoshop | psd | rw | PSD
psb | Photoshop large | psb | rw | PSB
xcf | GIMP | xcf | r | XCF
tga | Targa | tga vda icb vst | rw | TGA
dds | DirectDraw | dds | rw | DDS
exr | OpenEXR | exr | rw | EXR
hdr | Radiance HDR | hdr | rw | HDR
qoi | QOI | qoi | rw | QOI
jp2 | JPEG 2000 | jp2 | rw | JP2 | | image/jp2
j2k | JPEG 2000 stream | j2k j2c jpc | rw | J2K
eps | Encapsulated PostScript | eps | w | EPS | | application/postscript
ps | PostScript | ps | w | PS | | application/postscript
cur | Windows cursor | cur | rw | CUR
dpx | Digital film | dpx | rw | DPX
cin | Cineon | cin | rw | CIN`)
add('image', 'image', 'Camera RAW', `
dng | Adobe DNG | dng | r | DNG
cr2 | Canon CR2 | cr2 | r | CR2
cr3 | Canon CR3 | cr3 | r | CR3
nef | Nikon NEF | nef | r | NEF
arw | Sony ARW | arw | r | ARW
raf | Fujifilm RAF | raf | r | RAF
orf | Olympus ORF | orf | r | ORF
rw2 | Panasonic RW2 | rw2 | r | RW2
pef | Pentax PEF | pef | r | PEF
srw | Samsung SRW | srw | r | SRW`)
add('image', 'image', 'Specialist', `
ppm | Portable pixmap | ppm | rw | PPM
pgm | Portable graymap | pgm | rw | PGM
pbm | Portable bitmap | pbm | rw | PBM
pnm | Portable anymap | pnm | rw | PNM
pam | Portable arbitrary map | pam | rw | PAM
pfm | Portable float map | pfm | rw | PFM
pcx | PC Paintbrush | pcx | rw | PCX
dcx | Multi-page PCX | dcx | rw | DCX
sgi | Silicon Graphics | sgi | rw | SGI
ras | Sun raster | ras sun | rw | SUN
xbm | X bitmap | xbm | rw | XBM
xpm | X pixmap | xpm | rw | XPM
pict | Apple PICT | pict pct | rw | PICT
wbmp | Wireless bitmap | wbmp | rw | WBMP
fits | FITS astronomy | fits fit fts | rw | FITS
ff | Farbfeld | ff | rw | FARBFELD
miff | ImageMagick | miff | rw | MIFF
mng | Animated MNG | mng | rw | MNG
jng | JPEG network | jng | rw | JNG
viff | Khoros | viff xv | rw | VIFF
palm | Palm pixmap | palm | rw | PALM
otb | Nokia bitmap | otb | rw | OTB
avs | AVS X image | avs | rw | AVS
mtv | MTV raytracer | mtv | rw | MTV
vicar | VICAR | vicar vic | rw | VICAR
dcm | DICOM scan | dcm | r | DCM`)

add('document', 'pdf', 'Everyday', `pdf | PDF | pdf | rw | pdf | pdf | application/pdf`)
add('document', 'doc', 'Everyday', `
docx | Word | docx docm | rw | docx | | application/vnd.openxmlformats-officedocument.wordprocessingml.document
odt | OpenDocument text | odt | rw | odt | | application/vnd.oasis.opendocument.text
rtf | Rich text | rtf | rw | rtf | | application/rtf
pptx | PowerPoint | pptx | rw | pptx | | application/vnd.openxmlformats-officedocument.presentationml.presentation
html | Web page | html htm xhtml | rw | html | html5 | text/html
txt | Plain text | txt text log | rw | txt | plain | text/plain
epub | EPUB 3 | epub | rw | epub | epub3 | application/epub+zip
epub2 | EPUB 2 | epub | w | | epub2 | application/epub+zip
fb2 | FictionBook | fb2 | rw | fb2 | | application/xml`)
add('document', 'doc', 'Markdown and markup', `
md | Markdown | md markdown mdown mkd | rw | markdown | | text/markdown
gfm | GitHub Markdown | md | rw | gfm | | text/markdown
commonmark | CommonMark | md | rw | commonmark_x | | text/markdown
mmd | MultiMarkdown | mmd md | rw | markdown_mmd | | text/markdown
phpmd | Markdown Extra | md | rw | markdown_phpextra | | text/markdown
markua | Markua | markua | w | | markua | text/plain
rst | reStructuredText | rst | rw | rst | | text/x-rst
adoc | AsciiDoc | adoc asciidoc asc | rw | asciidoc | | text/plain
org | Org mode | org | rw | org | | text/plain
textile | Textile | textile | rw | textile | | text/plain
djot | Djot | dj djot | rw | djot | | text/plain
muse | Emacs Muse | muse | rw | muse | | text/plain
t2t | txt2tags | t2t | rw | t2t | | text/plain
bbcode | BBCode | bbcode | w | | bbcode | text/plain`)
add('document', 'doc', 'Academic and publishing', `
tex | LaTeX | tex latex ltx | rw | latex | | application/x-tex
beamer | Beamer slides | tex | w | | beamer | application/x-tex
context | ConTeXt | tex | w | | context | application/x-tex
typ | Typst | typ | rw | typst | | text/plain
ipynb | Jupyter notebook | ipynb | rw | ipynb | | application/x-ipynb+json
docbook | DocBook 5 | dbk docbook | rw | docbook | docbook5 | application/xml
docbook4 | DocBook 4 | dbk | w | | docbook4 | application/xml
jats | JATS article | jats | rw | jats | | application/xml
tei | TEI | tei | w | | tei | application/xml
icml | InDesign story | icml | w | | icml | application/xml
opml | OPML outline | opml | rw | opml | | text/x-opml
fodt | Flat OpenDocument | fodt | rw | fodt | | application/xml
texi | Texinfo | texi | w | | texinfo | text/plain
slides | HTML slides | html | w | | dzslides | text/html`)
add('document', 'doc', 'Wiki and manual', `
mediawiki | MediaWiki | wiki mediawiki | rw | mediawiki | | text/plain
dokuwiki | DokuWiki | dokuwiki | rw | dokuwiki | | text/plain
jira | Jira wiki | jira | rw | jira | | text/plain
tikiwiki | Tiki wiki | tikiwiki | r | tikiwiki
twiki | TWiki | twiki | r | twiki
vimwiki | Vimwiki | vimwiki | r | vimwiki
creole | Creole | creole | r | creole
xwiki | XWiki | xwiki | w | | xwiki | text/plain
zimwiki | Zim wiki | zim | w | | zimwiki | text/plain
man | Man page | man 1 7 | rw | man | | text/plain
ms | Roff ms | ms | w | | ms | text/plain
pod | Perl POD | pod | r | pod
haddock | Haddock | haddock | rw | haddock | | text/plain
vimdoc | Vim help | vimdoc | w | | vimdoc | text/plain`)

add('data', 'sheet', 'Spreadsheets', `
xlsx | Excel | xlsx | rw | xlsx | | application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
xls | Excel 97 to 2004 | xls | rw | xls | biff8 | application/vnd.ms-excel
xlsm | Excel with macros | xlsm | rw | xlsm
xlsb | Excel binary | xlsb | rw | xlsb
ods | OpenDocument sheet | ods | rw | ods | | application/vnd.oasis.opendocument.spreadsheet
fods | Flat OpenDocument sheet | fods | rw | fods | | application/xml
csv | CSV | csv | rw | csv | | text/csv
tsv | TSV | tsv tab | rw | tsv | | text/tab-separated-values
dbf | dBASE | dbf | rw | dbf
dif | Data interchange | dif | rw | dif | | text/plain
slk | SYLK | slk sylk | rw | sylk | | text/plain
numbers | Apple Numbers | numbers | r | numbers`)
add('data', 'data', 'Structured data', `
json | JSON | json | rw | json | | application/json
ndjson | JSON Lines | ndjson jsonl | rw | ndjson | | application/x-ndjson
yaml | YAML | yaml yml | rw | yaml | | application/yaml
toml | TOML | toml | rw | toml | | application/toml
xml | XML | xml | rw | xml | | application/xml`)
add('data', 'subs', 'Subtitles', `
srt | SubRip | srt | rw | srt | srt | application/x-subrip
vtt | WebVTT | vtt | rw | webvtt | webvtt | text/vtt
ass | Advanced SubStation | ass ssa | rw | ass | ass | text/x-ssa
lrc | Lyrics | lrc | rw | lrc | lrc | text/plain
ttml | TTML | ttml dfxp | w | | ttml | application/ttml+xml`)

add('video', 'media', 'Everyday', `
mp4 | MP4 | mp4 | rw | mp4 | mp4 | video/mp4
mov | QuickTime | mov qt | rw | mov | mov | video/quicktime
webm | WebM | webm | rw | webm | webm | video/webm
mkv | Matroska | mkv | rw | matroska | matroska | video/x-matroska
avi | AVI | avi | rw | avi | avi | video/x-msvideo
m4v | M4V | m4v | rw | mp4 | ipod | video/x-m4v
wmv | Windows Media | wmv | rw | asf | asf | video/x-ms-wmv`)
add('video', 'media', 'Broadcast and older', `
mpg | MPEG | mpg mpeg m2v | rw | mpeg | mpeg | video/mpeg
ts | Transport stream | ts mts m2ts | rw | mpegts | mpegts | video/mp2t
vob | DVD video | vob | rw | mpeg | vob | video/dvd
mxf | MXF | mxf | rw | mxf | mxf | application/mxf
flv | Flash video | flv | rw | flv | flv | video/x-flv
f4v | Flash MP4 | f4v | rw | mp4 | f4v | video/mp4
3gp | 3GPP | 3gp | rw | 3gp | 3gp | video/3gpp
3g2 | 3GPP2 | 3g2 | rw | 3g2 | 3g2 | video/3gpp2
ogv | Ogg video | ogv | rw | ogg | ogv | video/ogg
asf | ASF | asf | rw | asf | asf | video/x-ms-asf`)

add('audio', 'media', 'Everyday', `
mp3 | MP3 | mp3 | rw | mp3 | mp3 | audio/mpeg
m4a | M4A | m4a | rw | mp4 | ipod | audio/mp4
wav | WAV | wav | rw | wav | wav | audio/wav
flac | FLAC | flac | rw | flac | flac | audio/flac
ogg | Ogg Vorbis | ogg oga | rw | ogg | ogg | audio/ogg
opus | Opus | opus | rw | opus | opus | audio/ogg
aac | AAC | aac | rw | aac | adts | audio/aac
m4r | iPhone ringtone | m4r | rw | mp4 | ipod | audio/mp4`)
add('audio', 'media', 'Studio and older', `
aiff | AIFF | aiff aif | rw | aiff | aiff | audio/aiff
alac | Apple Lossless | m4a | w | | ipod | audio/mp4
wma | Windows Media Audio | wma | rw | asf | asf | audio/x-ms-wma
ac3 | Dolby Digital | ac3 | rw | ac3 | ac3 | audio/ac3
eac3 | Dolby Digital Plus | eac3 | rw | eac3 | eac3 | audio/eac3
mp2 | MP2 | mp2 | rw | mp2 | mp2 | audio/mpeg
caf | Core Audio | caf | rw | caf | caf | audio/x-caf
au | Sun audio | au snd | rw | au | au | audio/basic
wv | WavPack | wv | rw | wv | wv | audio/x-wavpack
tta | True Audio | tta | rw | tta | tta | audio/x-tta
w64 | Wave64 | w64 | rw | w64 | w64 | audio/x-w64
voc | Creative Voice | voc | rw | voc | voc | audio/x-voc
mka | Matroska audio | mka | rw | matroska | matroska | audio/x-matroska
amr | AMR voice | amr | r | amr`)

add('archive', 'archive', 'Archives', `
zip | ZIP | zip | rw | zip | zip:none | application/zip
7z | 7-Zip | 7z | rw | 7z | 7zip:none | application/x-7z-compressed
tar | TAR | tar | rw | tar | ustar:none | application/x-tar
tgz | TAR gzip | tar.gz tgz | rw | tgz | ustar:gzip | application/gzip
tbz | TAR bzip2 | tar.bz2 tbz2 tbz | rw | tbz | ustar:bzip2 | application/x-bzip2
txz | TAR xz | tar.xz txz | rw | txz | ustar:xz | application/x-xz
cpio | CPIO | cpio | rw | cpio | cpio:none | application/x-cpio
rar | RAR | rar | r | rar
iso | ISO disc image | iso | r | iso
cab | Windows cabinet | cab | r | cab`)

add('font', 'font', 'Fonts', `
ttf | TrueType | ttf | rw | ttf | ttf | font/ttf
otf | OpenType | otf | rw | otf | otf | font/otf
woff | WOFF | woff | rw | woff | woff | font/woff
woff2 | WOFF2 | woff2 | rw | woff2 | woff2 | font/woff2`)

export const FORMATS: readonly Format[] = list

/** Clean: the same file and format, with the details about where, when and how it was made taken out. */
const cleanAs = (family: Family): Format => ({ id: family === 'video' ? 'clean-video' : 'clean', label: 'Clean', family, engine: 'image', exts: ['clean'], mime: '', read: false, write: true, reader: '', writer: '', group: 'Privacy' })
export const CLEAN = cleanAs('image'), CLEAN_VIDEO = cleanAs('video')
export const isClean = (f: Format) => f === CLEAN || f === CLEAN_VIDEO
/** Formats Clean can take details out of without touching the picture or the video. Kept in step with src/clean/index.ts. */
export const CLEANS_IN_PLACE = new Set(['jpg', 'png', 'webp', 'gif', 'apng', 'mp4', 'mov', 'm4v', '3gp', '3g2'])
/** The rest are drawn again as a new picture, which leaves the old details behind. */
const CLEANS = new Set([...CLEANS_IN_PLACE, 'heic', 'avif', 'tiff', 'bmp', 'ico'])
export const cleanFor = (from: Format) => (CLEANS.has(from.id) ? (from.family === 'video' ? CLEAN_VIDEO : CLEAN) : null)

const byId = new Map([...list, CLEAN, CLEAN_VIDEO].map((f) => [f.id, f]))
export const format = (id: string) => byId.get(id)!

/** Formats a file name could be, best guess first. */
export function candidates(name: string): Format[] {
  const lower = name.toLowerCase()
  const readable = list.filter((f) => f.read)
  const double = readable.filter((f) => f.exts.some((e) => e.includes('.') && lower.endsWith('.' + e)))
  if (double.length) return double
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : ''
  return readable.filter((f) => f.exts.includes(ext))
}

export const RASTER_ANIMATED = new Set(['gif', 'webp', 'apng', 'mng'])
const HOLDS_PICTURE = new Set(['pdf', 'docx', 'odt', 'pptx', 'epub', 'html'])
/** Formats that cannot hold a table. */
const NO_TABLES = new Set(['txt', 'fb2', 't2t', 'pod'])
const SHEET_FROM_DOC = new Set(['xlsx', 'ods', 'csv', 'tsv', 'xls'])

/** Whether Decant can turn `from` into `to`. The picker, the tests and the format list all use this. */
export function canConvert(from: Format, to: Format): boolean {
  if (isClean(to)) return cleanFor(from) === to
  if (!from.read || !to.write) return false
  const f = from.engine
  const picture = from.family === 'image'
  if (picture) {
    if (from.id === 'apng') return to.family === 'image' || to.family === 'video' || HOLDS_PICTURE.has(to.id)
    if (to.id === 'apng') return RASTER_ANIMATED.has(from.id) && from.id !== 'mng'
    if (to.family === 'image') return true
    if (to.family === 'video') return RASTER_ANIMATED.has(from.id)
    return HOLDS_PICTURE.has(to.id)
  }
  if (f === 'pdf') return to.family === 'document' || (to.family === 'image' && to.id !== 'apng')
  if (to.id === 'opml' && (from.id === 'txt' || from.id === 'ipynb')) return false
  if (f === 'doc') return to.family === 'document' || (to.family === 'image' && to.id !== 'apng') || (SHEET_FROM_DOC.has(to.id) && !NO_TABLES.has(from.id))
  // OPML is an outline of headings, so a table has nowhere to go in it.
  if (f === 'sheet' || f === 'data') return to.engine === 'sheet' || to.engine === 'data' || (to.family === 'document' && to.id !== 'opml')
  if (f === 'subs') return to.engine === 'subs' || to.id === 'txt'
  if (from.family === 'video') return to.family === 'video' || to.family === 'audio' || ['gif', 'webp', 'apng', 'jpg', 'png'].includes(to.id) || (to.engine === 'subs')
  if (from.family === 'audio') return to.family === 'audio'
  if (f === 'archive') return to.family === 'archive'
  if (f === 'font') return to.family === 'font' && (from.id !== 'ttf' || to.id !== 'otf') && (from.id !== 'otf' || to.id !== 'ttf')
  return false
}

export const targetsFor = (from: Format) => { const c = cleanFor(from); return [...list.filter((to) => canConvert(from, to)), ...(c ? [c] : [])] }

/** What most people want first, per kind of file. */
const DEFAULTS: Record<string, string> = {
  heic: 'jpg', png: 'jpg', jpg: 'pdf', svg: 'png', pdf: 'docx', docx: 'pdf', xlsx: 'pdf', csv: 'xlsx', json: 'xlsx',
  mp4: 'mp3', wav: 'mp3', mp3: 'wav', zip: '7z', ttf: 'woff2', otf: 'woff2', srt: 'vtt', gif: 'mp4',
}
const FAMILY_DEFAULTS: Record<Family, string> = {
  image: 'jpg', document: 'pdf', data: 'xlsx', video: 'mp4', audio: 'mp3', archive: 'zip', font: 'ttf',
}
export function defaultTarget(from: Format): string {
  const wanted = [DEFAULTS[from.id], FAMILY_DEFAULTS[from.family], 'vtt', 'woff2']
  const targets = targetsFor(from)
  return (wanted.map((id) => targets.find((t) => t.id === id && id !== from.id)).find(Boolean) ?? targets[0]).id
}

/** The formats most people need, in the order they are offered. */
const POPULAR: Record<Family, string[]> = {
  image: ['pdf', 'jpg', 'png', 'webp', 'gif', 'tiff'],
  document: ['pdf', 'docx', 'jpg', 'txt', 'html', 'epub'],
  data: ['pdf', 'xlsx', 'csv', 'docx', 'json', 'html'],
  video: ['mp4', 'mp3', 'gif', 'mov', 'webm', 'wav'],
  audio: ['mp3', 'wav', 'm4a', 'flac', 'ogg'],
  archive: ['zip', '7z', 'tgz', 'tar'],
  font: ['woff2', 'ttf', 'otf', 'woff'],
}
/** A short list out of `targets`, so nobody has to read all of them. `chosen` is always in it. */
export function popular(targets: Format[], from: Format[], count: number, chosen?: Format): Format[] {
  const wanted = POPULAR[from[0].family].map((id) => targets.find((t) => t.id === id)).filter((t) => t !== undefined)
  const list = [...new Set([...wanted, ...targets])].filter((t) => from.some((f) => f.id !== t.id)).slice(0, count)
  return chosen && !list.includes(chosen) ? [...list.slice(0, count - 1), chosen] : list
}

/** What a format is good for, for people who don't know its name. */
export const REASONS: Record<string, string> = {
  clean: 'The same picture, without its location, camera and AI details.', 'clean-video': 'The same video, without its location, device and dates.',
  pdf: 'Looks the same on every phone and computer.', docx: 'Opens in Word, so you can edit it.', txt: 'Only the words, with no styling.',
  html: 'Opens in any web browser.', epub: 'For e-readers and book apps.', md: 'Plain text with simple marks for styling.',
  jpg: 'Opens everywhere. Best for photos.', png: 'Keeps every detail, in a larger file.', webp: 'Small pictures for websites.', gif: 'Short silent clips and simple pictures.', tiff: 'For printing and scans. Large files.',
  xlsx: 'Opens in Excel and Google Sheets.', csv: 'A plain table that any spreadsheet can open.', json: 'Data for apps and programmers.',
  mp4: 'Plays on almost every device.', mov: 'Made for Apple video apps.', webm: 'Small video for websites.',
  mp3: 'Sound that plays on any device.', wav: 'Full quality sound, in a large file.', m4a: 'Small sound files, made for Apple devices.', flac: 'Full quality sound, smaller than WAV.', ogg: 'Small sound files for games and open software.',
  zip: 'Opens on any computer.', '7z': 'Smaller than ZIP, but needs an app to open.', tgz: 'Common on Linux and Mac.', tar: 'Packs files together without shrinking them.',
  woff2: 'The smallest font file, for websites.', woff: 'For older websites.', ttf: 'Installs on Windows and Mac.', otf: 'Installs on Windows and Mac.',
  srt: 'Subtitles that nearly every player reads.', vtt: 'Subtitles for web video.',
}

export function pairs() {
  const out: [Format, Format][] = []
  for (const a of list) if (a.read) for (const b of list) if (canConvert(a, b)) out.push([a, b])
  return out
}
