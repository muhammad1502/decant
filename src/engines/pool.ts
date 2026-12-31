import type { Api } from './worker'
import type { Stage } from './fetch'

type Fn = keyof Api
type Lane = { size: number; idle: Worker[]; busy: number; waiting: (() => void)[] }

const cores = navigator.hardwareConcurrency || 4
/** Phones have many cores but close a page that uses too much memory. */
const most = /Android|iPhone|iPad/.test(navigator.userAgent) ? ((navigator as { deviceMemory?: number }).deviceMemory ?? 4) >= 8 ? 2 : 1 : 4
const lanes: Record<string, Lane> = {}
/** Pictures run side by side. The document engine holds a lot of memory, so it gets one worker. */
const laneFor = (fn: Fn) => {
  const name = fn === 'image' || fn === 'drawImage' ? 'image' : fn === 'doc' ? 'doc' : fn === 'quickMedia' ? 'media' : 'light'
  return (lanes[name] ??= { size: name === 'image' ? Math.max(1, Math.min(most, cores >> 1)) : 1, idle: [], busy: 0, waiting: [] })
}

export const PART_GONE = 'A part of Decant could not be loaded. Check your connection and try again, or reload Decant.'
const spawn = (lane: Lane) => {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  // One that failed to load while it waited would never answer, so no job may get it.
  worker.onerror = () => { lane.idle = lane.idle.filter((w) => w !== worker) }
  return worker
}

/** Starts up to `count` workers loading their engine. A job sent meanwhile waits inside the worker for the same load. */
export function warm(fn: 'image' | 'doc', count: number, pdf = false) {
  const lane = laneFor(fn)
  while (lane.busy + lane.idle.length < Math.min(lane.size, count)) {
    const worker = spawn(lane)
    worker.postMessage({ fn, warm: true, pdf })
    lane.idle.push(worker)
  }
}

export async function run<F extends Fn>(fn: F, job: Parameters<Api[F]>[0], stage: Stage, signal: AbortSignal): Promise<Awaited<ReturnType<Api[F]>>> {
  const lane = laneFor(fn)
  while (lane.busy >= lane.size) await new Promise<void>((r) => lane.waiting.push(r))
  if (signal.aborted) { lane.waiting.shift()?.(); throw signal.reason }
  lane.busy++
  const worker = lane.idle.pop() ?? spawn(lane)
  type Out = Awaited<ReturnType<Api[F]>>
  let healthy = true
  try {
    return await new Promise<Out>((resolve, reject) => {
      // A running WebAssembly call can't be interrupted, so cancelling ends the worker.
      signal.addEventListener('abort', () => { healthy = false; reject(signal.reason) }, { once: true })
      // An error without a message means the worker's own file did not load.
      worker.onerror = (e) => { healthy = false; reject(new Error(e.message ? 'The converter stopped unexpectedly. The file may be too large for this device’s memory.' : PART_GONE)) }
      worker.onmessage = ({ data }) => {
        if ('stage' in data) stage(data.stage, data.fraction)
        else if ('error' in data) {
          if (/could not be loaded|memory|unreachable|RuntimeError|out of bounds/i.test(data.error)) healthy = false
          reject(new Error(data.error))
        } else resolve(data.result)
      }
      worker.postMessage({ fn, job })
    })
  } finally {
    if (healthy) lane.idle.push(worker)
    else worker.terminate()
    lane.busy--
    lane.waiting.shift()?.()
  }
}
