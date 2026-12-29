import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { canConvert, candidates, cleanFor, defaultTarget, format, isClean, type Format } from '../formats'
import type { Checked, MetaReport } from '../clean'
import { defaultsFor, groupsFor, type Settings } from '../settings'
import { convert, prepare, type Output } from '../convert'
import { calm } from './liquid'

export interface Job {
  id: string
  file: File
  from: Format
  /** Other formats the file extension could mean. */
  readings: Format[]
  to: Format
  settings: Settings
  status: 'ready' | 'working' | 'done' | 'error'
  stage: string
  progress: number
  outputs: Output[]
  notes: string[]
  error: string
  /** What the original says about where, when and how it was made. Null when the format can't be read. */
  found?: MetaReport | null
  /** Each output read back after it was made, in the same order as `outputs`. */
  checked?: (Checked | null)[]
}

interface State { jobs: Job[]; favourites: string[]; join: boolean; joined: Output | null; toast: string; toastKey: number; undo: (() => void) | null; undoLabel: string }

const read = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') as T } catch { return fallback } }
let state: State = { jobs: [], favourites: read('favourites', []), join: false, joined: null, toast: '', toastKey: 0, undo: null, undoLabel: '' }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }
export const useStore = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => state)

const running = new Map<string, AbortController>()
const patch = (id: string, change: Partial<Job>) => set({ jobs: state.jobs.map((j) => (j.id === id ? { ...j, ...change } : j)) })
const fresh = { status: 'ready' as const, stage: '', progress: 0, outputs: [], notes: [], error: '', checked: undefined }

let toastTimer = 0
export function toast(text: string, undo: (() => void) | null = null, undoLabel = 'Undo') {
  clearTimeout(toastTimer)
  set({ toast: text, toastKey: state.toastKey + 1, undo, undoLabel })
  toastTimer = window.setTimeout(() => set({ toast: '', undo: null }), Math.max(undo ? 8000 : 4000, text.length * 70))
}

const OLD_OFFICE: Record<string, string> = { doc: 'Word 97 to 2004 files (.doc) can’t be read. Save it as .docx first.', ppt: 'PowerPoint 97 to 2004 files (.ppt) can’t be read. Save it as .pptx first.', pages: 'Apple Pages files can’t be read. Export it as Word or PDF first.', key: 'Keynote files can’t be read. Export it as PowerPoint or PDF first.' }

const prepareAll = (jobs: Job[]) => jobs.forEach((j) => prepare(j.from, j.to, jobs.length))

export function addFiles(files: Iterable<File>, wanted?: string) {
  const jobs: Job[] = []
  const refused: string[] = []
  for (const file of files) {
    const readings = candidates(file.name)
    const from = readings[0]
    if (!from || (wanted === 'clean' && !cleanFor(from))) { refused.push(file.name); continue }
    const target = wanted === 'clean' ? cleanFor(from)! : format(wanted && canReach(from, wanted) ? wanted : preferred(from))
    jobs.push({ id: crypto.randomUUID(), file, from, readings, to: target, settings: defaultsFor(from, target), ...fresh })
  }
  const show = () => set({ jobs: [...state.jobs, ...jobs], joined: null })
  let shown: Promise<void> | undefined
  if (jobs.length && !state.jobs.length) shown = travel('push', show)
  else if (jobs.length) show()
  prepareAll(jobs)
  // A small file is read faster than the screen arrives, and what was found needs its row.
  void Promise.resolve(shown).then(() => inspectAll(jobs))
  if (refused.length && wanted === 'clean') toast(`${refused.length > 1 ? `${refused.length} files were` : `“${refused[0]}” was`} skipped. Clean works on photos, and on MP4, MOV and 3GP videos.`)
  else if (refused.length) {
    const ext = refused[0].split('.').pop()!.toLowerCase()
    toast(refused.length > 1 ? `${refused.length} files were skipped, because Decant can’t read their formats.` : OLD_OFFICE[ext] ?? `“${refused[0]}” was skipped, because Decant can’t read .${ext} files.`)
  }
  return jobs
}

/** One file at a time, so a long list doesn't read everything into memory at once. */
async function inspectAll(jobs: Job[]) {
  for (const j of jobs) {
    let found: MetaReport | null = null
    try { found = await (await import('../clean')).inspectFile(j.file, j.from.id) } catch { found = null }
    if (state.jobs.some((x) => x.id === j.id)) patch(j.id, { found })
  }
}

/**
 * Reads every finished picture and video back. Anything that should have gone but is still there is
 * taken out without re-encoding, and what is left is reported.
 */
async function checkOutputs(job: Job, outputs: Output[]) {
  const clean = isClean(job.to)
  if (!clean && job.settings.stripMeta !== true) return { outputs, checked: undefined }
  const { checkOutput, removeSet } = await import('../clean')
  const remove = clean ? removeSet(job.settings) : removeSet({ remove: 'all' })
  const keepIcc = job.settings.keepProfile !== false
  const checked: (Checked | null)[] = []
  const out: Output[] = []
  for (const o of outputs) {
    let r = null
    try { r = await checkOutput(o.blob, o.format.id, remove, keepIcc) } catch { r = null }
    out.push(r ? { ...o, blob: r.blob } : o)
    checked.push(r ? r.checked : null)
  }
  return { outputs: out, checked }
}

/** Every file here is being cleaned, not converted. */
export const onlyCleaning = (jobs: Job[]) => jobs.length > 0 && jobs.every((j) => isClean(j.to))

const canReach = (from: Format, to: string) => canConvert(from, format(to))
const preferred = (from: Format) => state.favourites.find((id) => id !== from.id && format(id) && format(id).family === from.family && canReach(from, id)) ?? defaultTarget(from)

/** Takes files off the list, and offers them back for a few seconds. */
function drop(ids: string[], said: string) {
  const before = state.jobs, { join, joined } = state
  ids.forEach((id) => running.get(id)?.abort(new Error('Removed')))
  const go = () => set({ jobs: before.filter((j) => !ids.includes(j.id)), joined: null, join: join && ids.length < before.length })
  if (ids.length === before.length) void travel('pop', go)
  else go()
  toast(said, () => {
    const now = state.jobs
    const back = before.map((b) => now.find((j) => j.id === b.id) ?? (b.status === 'working' ? { ...b, ...fresh } : b))
    const added = now.filter((j) => !before.some((b) => b.id === j.id))
    const show = () => set({ jobs: [...back, ...added], join, joined: added.length || back.some((j) => j.status !== 'done') ? null : joined, toast: '', undo: null })
    if (now.length) show()
    else void travel('push', show)
  })
}
export const removeJob = (id: string) => drop([id], `Removed “${state.jobs.find((j) => j.id === id)?.file.name}”.`)
export const clearJobs = () => drop(state.jobs.map((j) => j.id), state.jobs.length === 1 ? 'Cleared 1 file.' : `Cleared ${state.jobs.length} files.`)
export function moveJob(id: string, to: number) {
  const jobs = state.jobs.filter((j) => j.id !== id)
  jobs.splice(Math.max(0, Math.min(jobs.length, to)), 0, state.jobs.find((j) => j.id === id)!)
  set({ jobs, joined: null })
}
/** Defaults for the new format, but a size already asked for stays asked for. */
function settingsFor(j: Job, from: Format, to: Format): Settings {
  const fresh = defaultsFor(from, to)
  for (const c of groupsFor(from, to).flatMap((g) => g.controls)) if (['size', 'limitKB', 'shrink'].includes(c.key)) fresh[c.key] = j.settings[c.key]
  return fresh
}
export function setTarget(id: string, to: string) {
  const j = state.jobs.find((x) => x.id === id)!
  patch(id, { ...fresh, to: format(to), settings: settingsFor(j, j.from, format(to)) })
  prepare(j.from, format(to))
  set({ joined: null })
}
export function setReading(id: string, from: string) {
  const j = state.jobs.find((x) => x.id === id)!
  const f = format(from)
  const to = canConvert(f, j.to) ? j.to : format(defaultTarget(f))
  patch(id, { ...fresh, from: f, to, settings: settingsFor(j, f, to) })
  prepare(f, to)
}
export function setAllTargets(to: string) {
  set({ joined: null, jobs: state.jobs.map((j) => (canReach(j.from, to) && j.to.id !== to ? { ...j, ...fresh, to: format(to), settings: settingsFor(j, j.from, format(to)) } : j)) })
  prepareAll(state.jobs)
}
/** Changes one setting on every file that has it. */
export function setEverywhere(key: string, value: unknown) {
  set({ joined: null, jobs: state.jobs.map((j) => (groupsFor(j.from, j.to).some((g) => g.controls.some((c) => c.key === key)) ? { ...j, ...fresh, settings: { ...j.settings, [key]: value } } : j)) })
}
export function setSettings(id: string, settings: Settings) { patch(id, { ...fresh, settings }); set({ joined: null }) }
/** Copies settings to every file going to the same format. Returns how many changed. */
export function shareSettings(id: string) {
  const src = state.jobs.find((j) => j.id === id)!
  let count = 0
  set({
    joined: null,
    jobs: state.jobs.map((j) => {
      if (j.id === id || j.to.id !== src.to.id || j.from.family !== src.from.family) return j
      count++
      const own = new Set(groupsFor(j.from, j.to).flatMap((g) => g.controls.map((c) => c.key)))
      return { ...j, ...fresh, settings: { ...j.settings, ...Object.fromEntries(Object.entries(src.settings).filter(([k]) => own.has(k))) } }
    }),
  })
  return count
}
export function toggleFavourite(id: string) {
  const favourites = state.favourites.includes(id) ? state.favourites.filter((f) => f !== id) : [...state.favourites, id]
  try { localStorage.setItem('favourites', JSON.stringify(favourites)) } catch { /* private window */ }
  set({ favourites })
}
export const setJoin = (join: boolean) => set({ join, joined: null })

/** What the preview already made with exactly these settings, so pressing Convert does not make it again. */
export const previewed = new WeakMap<Settings, { file: File; from: Format; to: Format; result: Awaited<ReturnType<typeof convert>> }>()

async function runJob(id: string) {
  const job = state.jobs.find((j) => j.id === id)
  if (!job) return
  const control = new AbortController()
  running.set(id, control)
  patch(id, { ...fresh, status: 'working', stage: 'Waiting' })
  let shown = 0
  try {
    const made = previewed.get(job.settings)
    const r = made?.file === job.file && made.from === job.from && made.to === job.to ? made.result : await convert(job.file, job.from, job.to, job.settings, (stage, fraction = 0) => {
      // Progress arrives far faster than anyone can see.
      const now = performance.now()
      if (now - shown < 50 && fraction && fraction < 1) return
      shown = now
      patch(id, { stage, progress: stage.startsWith('Loading') ? fraction * 0.3 : 0.3 + fraction * 0.65 })
    }, control.signal)
    const read = await checkOutputs(job, r.outputs)
    if (control.signal.aborted) throw control.signal.reason
    patch(id, { status: 'done', progress: 1, stage: '', outputs: read.outputs, notes: r.notes, checked: read.checked })
  } catch (e) {
    if (control.signal.aborted) patch(id, fresh)
    else patch(id, { status: 'error', progress: 0, stage: '', error: e instanceof Error ? e.message : String(e) })
  } finally { if (running.get(id) === control) running.delete(id) }
}

let going: ViewTransition | undefined
/** Moves to another screen of the app: into the files, back out of them, or on to converting. */
function travel(how: 'push' | 'pop' | 'start', change: () => void): Promise<void> {
  if (!isApp || calm() || !document.startViewTransition || document.hidden || 'light' in document.documentElement.dataset || 'still' in document.documentElement.dataset) { change(); return Promise.resolve() }
  const root = document.documentElement
  root.dataset.travel = how
  const t = going = document.startViewTransition(() => flushSync(change))
  t.ready.catch(() => {})
  t.finished.finally(() => { if (going === t) delete root.dataset.travel })
  return t.updateCallbackDone
}

export async function convertAll() {
  const todo = state.jobs.filter((j) => j.status !== 'done' && j.status !== 'working').map((j) => j.id)
  // Marked first, so the button and every row change together.
  await travel('start', () => todo.forEach((id) => patch(id, { ...fresh, status: 'working', stage: 'Waiting' })))
  const queue = [...todo]
  await Promise.all(Array.from({ length: 4 }, async () => { for (let id; (id = queue.shift());) if (state.jobs.find((j) => j.id === id)?.status === 'working') await runJob(id) }))
  const pdfs = state.jobs.filter((j) => j.status === 'done' && j.to.id === 'pdf')
  if (state.join && pdfs.length > 1 && pdfs.length === state.jobs.length) {
    try {
      const { joinPdfs } = await import('../engines/pdf')
      const whole = await joinPdfs(await Promise.all(pdfs.map(async (j) => new Uint8Array(await j.outputs[0].blob.arrayBuffer()))))
      // An exact limit is for the file that comes out, and here that is the joined one.
      const lead = pdfs[0].settings
      const bytes = lead.size === 'limit' ? await (await import('../engines/pdf-shrink')).shrinkPdf(whole, lead, () => {}, new AbortController().signal) : whole
      set({ joined: { name: 'Joined.pdf', blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), format: format('pdf') } })
    } catch (e) { toast(e instanceof Error && e.message.startsWith('This PDF can’t get under') ? `Joined file: ${e.message}` : 'The PDFs could not be joined. Files locked with a password can’t be combined.') }
  }
}
export const convertOne = (id: string) => runJob(id)
export function stopAll() {
  running.forEach((c) => c.abort(new Error('Stopped')))
  set({ jobs: state.jobs.map((j) => (j.status === 'working' ? { ...j, ...fresh } : j)) })
}

/** What the Android app does for the page. See android/app/src/main/java. */
interface Android {
  create(name: string, share: boolean): string
  write(file: string, base64: string): boolean
  finish(file: string, good: boolean): boolean
  open(file: string): void
  /** Opens the phone's share sheet with a JSON list of files. */
  share(files: string): void
  /** Files other apps sent here, as JSON. Each is handed out once. */
  received(): string
  feel(kind: string): void
  awake(on: boolean): void
  /** What the Back gesture will close: a sheet, a screen, or nothing. */
  back(kind: string): void
  version(): string
}
export const android = (window as { DecantAndroid?: Android }).DecantAndroid
export const isAndroidApp = !!android
/** Also true for the site installed on a home screen. Set in public/theme-init.js. */
export const isApp = 'app' in document.documentElement.dataset
export const SAVE = isAndroidApp ? 'Save' : 'Download'
/** A short buzz through Android, which skips it when the person turned touch feedback off. */
export const feel = (kind: 'tick' | 'good' | 'bad') => android?.feel(kind)

/** Hands a file to Android in pieces, and returns its address there, or nothing if that failed. */
async function handOver(blob: Blob, name: string, share = false) {
  const file = android!.create(name, share)
  let good = !!file
  const step = 3 << 20
  try {
    for (let at = 0; good && at < blob.size; at += step) {
      const url = await new Promise<string>((ok, no) => {
        const reader = new FileReader()
        reader.onload = () => ok(reader.result as string)
        reader.onerror = () => no(reader.error)
        reader.readAsDataURL(blob.slice(at, at + step))
      })
      good = android!.write(file, url.slice(url.indexOf(',') + 1))
    }
  } catch { good = false }
  if (file) good = android!.finish(file, good)
  return good ? file : ''
}
const FULL = 'The file could not be saved. Your phone may be out of space.'
async function saveOnAndroid(blob: Blob, name: string) {
  const file = await handOver(blob, name)
  if (file) toast('Saved to your Downloads folder.', () => android!.open(file), 'Open')
  else toast(FULL)
}

/** Sends the results to another app, without leaving a copy in Downloads. */
export async function shareOutputs(outputs: Output[]) {
  const files: string[] = []
  for (const o of outputs) {
    const file = await handOver(o.blob, o.name.split('/').pop()!, true)
    if (!file) return toast(FULL)
    files.push(file)
  }
  android!.share(JSON.stringify(files))
}

/** Takes in what other apps shared, and what was picked from a shortcut on the app's icon. */
export async function receive() {
  const { files, to } = JSON.parse(android!.received()) as { files: { path: string; name: string; type: string }[]; to?: string }
  const got = await Promise.all(files.map(async (f) => {
    try {
      const r = await fetch(f.path)
      return r.ok ? new File([await r.blob()], f.name, { type: f.type }) : null
    } catch { return null }
  }))
  const good = got.filter((f) => f !== null)
  if (good.length) addFiles(good, to || undefined)
  if (good.length < files.length) toast(files.length === 1 ? 'That file could not be opened. The other app may have taken it back.' : `${files.length - good.length} files could not be opened.`)
}

export function save(blob: Blob, name: string) {
  if (android) { void saveOnAndroid(blob, name.split('/').pop()!); return }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name.split('/').pop()!
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

export async function saveOutputs(outputs: Output[], name: string) {
  if (outputs.length === 1) return save(outputs[0].blob, outputs[0].name)
  const used = new Set<string>()
  const files: { name: string; blob: Blob }[] = []
  for (const o of outputs) {
    let n = o.name
    for (let i = 2; used.has(n.toLowerCase()); i++) n = o.name.replace(/(\.[^.]+)?$/, ` (${i})$1`)
    used.add(n.toLowerCase())
    files.push({ name: n, blob: o.blob })
  }
  // The archive points at the files instead of copying them, so a large batch never sits in memory twice.
  try {
    const { makeZip } = await import('../clean/zip')
    save(await makeZip(files), `${name}.zip`)
  } catch (e) { toast(e instanceof Error ? e.message : 'The ZIP could not be made.') }
}

/** On Android photos are wanted one by one, in the gallery. */
export async function saveEach(outputs: Output[]) {
  let good = 0
  for (const o of outputs) if (await handOver(o.blob, o.name.split('/').pop()!)) good++
  toast(good === outputs.length ? `Saved ${good} files to your Downloads folder.` : good ? `Saved ${good} of ${outputs.length} files. ${FULL}` : FULL)
}

/** Files shared to the installed website. The service worker keeps them until the page is there. */
export async function receiveShared() {
  if (!new URLSearchParams(location.search).has('shared') || !('caches' in window)) return
  history.replaceState(null, '', location.pathname)
  const files: File[] = []
  try {
    const cache = await caches.open('decant-shared')
    for (const req of await cache.keys()) {
      const res = (await cache.match(req))!
      files.push(new File([await res.blob()], decodeURIComponent(res.headers.get('x-name') ?? 'shared'), { type: res.headers.get('content-type') ?? '' }))
      await cache.delete(req)
    }
  } catch { toast('The shared files could not be read.') }
  if (files.length) addFiles(files)
}

export const allOutputs = () => (state.joined ? [state.joined] : state.jobs.flatMap((j) => j.outputs))

export function bytes(n: number) {
  if (n < 1000) return `${n} B`
  const units = ['KB', 'MB', 'GB']
  let v = n, i = -1
  do { v /= 1000; i++ } while (v >= 999.5 && i < 2)
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}
