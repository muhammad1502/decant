// Which converters are kept on this device, and downloading them ahead of time.

export type Part = 'image' | 'doc' | 'typeset' | 'video'
export type Kind = 'photos' | 'documents' | 'video'
export const KINDS: { id: Kind; name: string; parts: Part[] }[] = [
  { id: 'photos', name: 'Photos', parts: ['image'] }, { id: 'documents', name: 'Documents', parts: ['doc', 'typeset'] }, { id: 'video', name: 'Video and audio', parts: ['video'] },
]
/** Megabytes over the network, measured on the live site with everything a part needs. Shown before a download starts. */
const MB: Record<Part, number> = { image: 5, doc: 16, typeset: 10, video: 9 }
export const megabytes = (parts: Part[]) => parts.reduce((n, p) => n + MB[p], 0)

type File = [path: string, bytes: number]
type Problem = 'connection' | 'space'
interface State {
  /** Nothing is known in the Android app, which holds everything, or where a browser keeps no files. Then nobody is asked anything. */
  known: boolean
  have: Part[]
  now?: { kind: Kind; got: number; of: number }
  waiting: Kind[]
  failed?: { kind: Kind; why: Problem }
}
let state: State = { known: false, have: [], waiting: [] }
let list: Record<Part, File[]> | undefined
/** Scripts that several converters use. */
let shared: File[] = []
/** Every file of the build, so older ones can be told apart. */
let built = new Set<string>()
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }
export const savedState = () => state
export function onSaved(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }

const CACHE = 'decant-1'
const at = (path: string) => new URL(path, document.baseURI).href
const heavy = ([path]: File) => /\.(wasm|ttf)$/.test(path) && path.startsWith('assets/')
const kept = async (cache: Cache, path: string) => !!(await cache.match(at(path), { ignoreVary: true }))

/** Looks at what is really there, because a browser may delete it. */
export async function refresh() {
  if (!list) return
  const cache = await caches.open(CACHE), have: Part[] = []
  for (const part of Object.keys(list) as Part[]) if ((await Promise.all(list[part].filter(heavy).map(([path]) => kept(cache, path)))).every(Boolean)) have.push(part)
  set({ known: true, have })
}

/** Resolves once it is known what is saved. */
export const ready: Promise<void> = (async () => {
  if ('DecantAndroid' in self || !('caches' in self)) return
  const all = await (await fetch(at('offline.json'))).json() as Record<'shared' | 'image' | 'doc' | 'typeset' | 'multi' | 'single', File[]>
  built = new Set(Object.values(all).flat().map(([path]) => path))
  shared = all.shared
  list = { image: all.image, doc: all.doc, typeset: all.typeset, video: self.crossOriginIsolated ? all.multi : all.single }
  await refresh()
})().catch(() => { list = undefined })

/** What someone already agreed to download by pressing the button for a file. */
const agreed = new Set<Part>()
export const agree = (parts: Part[], yes: boolean) => parts.forEach((p) => (yes ? agreed.add(p) : agreed.delete(p)))
/** The parts that would have to be downloaded first. */
export const missing = (parts: Part[]) => (state.known ? parts.filter((p) => !state.have.includes(p) && !agreed.has(p)) : [])
export const unsaved = () => (state.known ? KINDS.filter((k) => k.parts.some((p) => !state.have.includes(p))) : [])
/** How much a kind still has to download, or its whole size once it is saved. */
export const sizeOfKind = (k: (typeof KINDS)[number]) => megabytes(k.parts.filter((p) => !state.have.includes(p))) || megabytes(k.parts)
/** The room everything takes once it is saved, in bytes. */
export const room = () => (list ? [...shared, ...Object.values(list).flat()].reduce((n, [, bytes]) => n + bytes, 0) : 0)

async function saveFile(cache: Cache, [path, bytes]: File, signal: AbortSignal, got: (n: number) => void) {
  // The header tells the service worker to stay out of it, or stopping would leave its own copy of the download running.
  const res = await fetch(at(path), { signal, headers: { 'x-save': '1' } })
  if (!res.ok || !res.body) throw new Error('No answer')
  const parts: Uint8Array<ArrayBuffer>[] = [], reader = res.body.getReader()
  let size = 0
  for (let r = await reader.read(); !r.done; r = await reader.read()) { parts.push(r.value); size += r.value.length; got(r.value.length) }
  if (size !== bytes) throw new Error('Cut short')
  await cache.put(at(path), new Response(new Blob(parts), { headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream' } }))
}
async function saveAll(files: File[], signal: AbortSignal, progress: (part: number) => void) {
  const cache = await caches.open(CACHE), todo: File[] = []
  for (const f of files) if (!(await kept(cache, f[0]))) todo.push(f)
  // Smallest first: the converter itself comes last, so once that is there, all it needs is there too.
  todo.sort((a, b) => a[1] - b[1])
  const total = todo.reduce((n, [, bytes]) => n + bytes, 0)
  let got = 0
  await Promise.all(Array.from({ length: 4 }, async () => { for (let f; (f = todo.shift());) await saveFile(cache, f, signal, (n) => progress((got += n) / total)) }))
}

/** Deletes what an older version of Decant left behind. Only a page of this same build knows what is old. */
async function prune() {
  if (!built.has(`assets/${import.meta.url.split('/').pop()}`)) return
  const cache = await caches.open(CACHE), base = at('.')
  for (const req of await cache.keys()) { const path = req.url.replace(base, ''); if (/^assets\/.*\.(js|wasm|ttf)$/.test(path) && !built.has(path)) await cache.delete(req) }
}

let control: AbortController | undefined
export const stop = () => { set({ waiting: [] }); control?.abort() }
/** Saves these kinds, one after the other. */
export async function download(kinds: Kind[]) {
  if (!list) return
  const more = kinds.filter((k) => k !== state.now?.kind && !state.waiting.includes(k))
  set({ failed: undefined, waiting: KINDS.map((k) => k.id).filter((k) => state.waiting.includes(k) || more.includes(k)) })
  if (control) return
  const mine = control = new AbortController()
  // Asks the browser not to clear these files when space runs low.
  void navigator.storage?.persist?.().catch(() => {})
  // A phone that goes to sleep stops the download.
  const awake = await navigator.wakeLock?.request('screen').catch(() => undefined)
  let kind: Kind | undefined
  try {
    while ((kind = state.waiting[0]) && !mine.signal.aborted) {
      const k = KINDS.find((x) => x.id === kind)!, of = sizeOfKind(k)
      set({ now: { kind, got: 0, of }, waiting: state.waiting.slice(1) })
      await saveAll([...shared, ...k.parts.flatMap((p) => list![p])], mine.signal, (part) => { const got = Math.round(part * of * 10) / 10; if (got !== state.now?.got) set({ now: { kind: k.id, got, of } }) })
      await refresh()
    }
    if (!mine.signal.aborted) await topUp()
  } catch (e) {
    mine.abort()
    if (kind && !(e instanceof DOMException && e.name === 'AbortError')) set({ failed: { kind, why: e instanceof DOMException && e.name === 'QuotaExceededError' ? 'space' : 'connection' } })
  } finally {
    control = undefined
    void awake?.release().catch(() => {})
    set({ now: undefined, waiting: [] })
    await refresh()
  }
}

/** Gets the small files of saved converters without asking, so they work offline: after a first use, and after a new version of Decant. */
export async function topUp() {
  await ready
  if (!list || !state.have.length || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
  await saveAll([...shared, ...state.have.flatMap((p) => list![p])], new AbortController().signal, () => {}).then(prune).catch(() => {})
}

/** The room saved converters take. With `remove` they are deleted. The page itself stays, so it still opens offline. */
export async function roomTaken(remove = false) {
  if (!('caches' in window) || !(await caches.has(CACHE))) return 0
  const cache = await caches.open(CACHE)
  let size = 0
  for (const req of await cache.keys()) {
    if (!/\.(wasm|ttf)$/.test(new URL(req.url).pathname)) continue
    if (remove) await cache.delete(req)
    else size += (await (await cache.match(req))!.blob()).size
  }
  if (remove) { agreed.clear(); await refresh() }
  return size
}
