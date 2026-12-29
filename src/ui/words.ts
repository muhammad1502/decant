import { FORMATS, isClean, type Format } from '../formats'
import { bytes, type Job } from './store'

/** The name people see on the file itself, or the full name where several formats share an ending. */
export const short = (f: Format) => {
  const [ext] = f.exts
  return f.id === 'tiff' ? 'TIFF' : ext.length <= 5 && FORMATS.find((o) => o.exts[0] === ext) === f ? ext.toUpperCase() : f.label
}
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
export const sizeOf = (jobs: Job[]) => jobs.flatMap((j) => j.outputs).reduce((n, o) => n + o.blob.size, 0)

/** "34% smaller", said the same way when the news is bad. */
export function change(from: number, to: number) {
  const by = Math.round(Math.abs(1 - to / from) * 100)
  return !by ? 'same size' : to > from ? (to >= from * 2 ? `${(to / from).toFixed(to < from * 9.95 ? 1 : 0)}× larger` : `${by}% larger`) : `${by}% smaller`
}

/** "AI generation data, Content Credentials (C2PA), location": names that are written with capitals keep them. */
export const listed = (titles: string[], start = true) => titles.map((t, i) => ((i || !start) && !/^(AI|XMP|Content|Photoshop)/.test(t) ? t.toLowerCase() : t)).join(', ')
/** What stayed in the finished files because the person chose to keep it. The color profile says nothing about anyone. */
export const keptIn = (job: Job) => [...new Set((job.checked ?? []).flatMap((c) => c?.report.groups.filter((g) => g.key !== 'icc' && !c.left.includes(g.title)).map((g) => g.title) ?? []))]
export const leftIn = (job: Job) => [...new Set((job.checked ?? []).flatMap((c) => c?.left ?? []))]
export const foundIn = (jobs: Job[]) => jobs.reduce((n, j) => n + (j.found?.count ?? 0), 0)
export const removedFrom = (jobs: Job[]) => Math.max(0, foundIn(jobs) - jobs.reduce((n, j) => n + (j.checked ?? []).reduce((m, c) => m + (c?.report.count ?? 0), 0), 0))

const GIVES: [string, string][] = [['gps', 'location'], ['ai', 'AI details'], ['c2pa', 'Content Credentials'], ['camera', 'camera details'], ['author', 'author']]
/** What a file gives away, in a few words, for the row under its name. */
function gives(job: Job) {
  if (job.found === undefined) return 'Looking inside'
  if (job.found === null) return 'Details can’t be listed'
  const flags = job.found.flags
  const words = GIVES.filter(([f]) => flags.includes(f)).map(([, w]) => w).slice(0, 2)
  return words.length ? `Has ${words.join(', ')}` : job.found.count ? plural(job.found.count, 'hidden detail') : 'Nothing found'
}

const ENGINES: Record<string, string> = { image: 'picture', document: 'document', PDF: 'PDF', video: 'video' }
/** What is going on with a file that is being worked on. `loading` is the part of a converter that has arrived. */
export function doing(job: Job): { text: string; loading?: number } {
  const engine = /^Loading the (\w+) engine/.exec(job.stage)?.[1]
  if (engine) return { text: `Getting the ${ENGINES[engine] ?? engine} converter`, loading: Math.min(1, job.progress / 0.3) }
  if (job.stage && !['Waiting', 'Converting', 'Reading', 'Cleaning'].includes(job.stage)) return { text: job.stage }
  return { text: isClean(job.to) ? 'Cleaning' : `Converting to ${short(job.to)}` }
}

/** The line under a file's name in a list. */
export function about(job: Job) {
  const cleaning = isClean(job.to)
  if (job.status === 'error') return job.error
  if (job.status === 'working') return job.stage === 'Waiting' ? 'Waiting' : `${doing(job).loading !== undefined ? 'Getting ready' : cleaning ? 'Cleaning' : 'Converting'}, ${Math.round(job.progress * 100)}%`
  if (job.status === 'done') {
    const size = bytes(sizeOf([job])), note = job.notes.length ? `. ${job.notes[0]}` : ''
    if (!cleaning) return `${size}, ${change(job.file.size, sizeOf([job]))}${job.outputs.length > 1 ? `, ${job.outputs.length} files` : ''}${note}`
    const left = leftIn(job), kept = keptIn(job), gone = removedFrom([job])
    return `${size}. ${left.length ? `Still has ${listed(left, false)}` : gone ? `${plural(gone, 'detail')} removed` : job.found ? 'Nothing to remove' : 'Cleaned'}${kept.length ? `. Kept ${listed(kept, false)}` : ''}${note}`
  }
  if (cleaning) return `${bytes(job.file.size)}. ${gives(job)}`
  const huge = job.from.engine === 'media' && job.from.family === 'video' && job.file.size > 200e6
  return `${bytes(job.file.size)}${job.file.size > 1.9e9 ? '. Too large to convert' : huge ? '. Large video, this can take several minutes' : ''}`
}
/** A finished file can get a new name, and that is the one to look for afterwards. */
export const nameOf = (j: Job) => (j.status === 'done' && j.outputs.length === 1 ? j.outputs[0].name : j.file.name)
