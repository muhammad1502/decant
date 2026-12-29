import type { DocJob } from './doc'
import type { ImageJob } from './image'
import type { DataJob } from './data'
import type { Stage } from './fetch'
import type { Settings } from '../settings'

// Each engine is a separate download, fetched the first time it is needed.
const api = {
  drawImage: async (job: ImageJob) => (await import('./quick-image')).drawImage(job).catch(() => null),
  quickMedia: async (job: Parameters<typeof import('./quick-media').quickMedia>[0], stage: Stage) => (await import('./quick-media')).quickMedia(job, stage),
  image: async (job: ImageJob, stage: Stage) => (await import('./image')).convertImage(job, stage),
  doc: async (job: DocJob, stage: Stage) => (await import('./doc')).convertDoc(job, stage),
  data: async (job: DataJob) => (await import('./data')).convertData(job),
  dataToHtml: async (job: DataJob) => (await import('./data')).dataToHtml(job),
  htmlToData: async (job: { html: string; to: string; settings: Settings }) => (await import('./data')).htmlToData(job.html, job.to, job.settings),
  font: async (job: { bytes: Uint8Array; to: string }) => (await import('./font')).convertFont(job.bytes, job.to),
}
export type Api = typeof api

self.onmessage = async (e: MessageEvent<{ fn: keyof Api; job: never; warm?: boolean; pdf?: boolean }>) => {
  if (e.data.warm) {
    // A failure here is kept, and reported by the first job that needs the engine.
    const report: Stage = (text, fraction) => self.postMessage({ stage: text, fraction })
    if (e.data.fn === 'image') (await import('./image')).load(report).catch(() => {})
    else (await import('./doc')).warmDoc(e.data.pdf!, report)
    return
  }
  try {
    const result = await api[e.data.fn](e.data.job, (text, fraction) => self.postMessage({ stage: text, fraction }))
    // Handed over, not copied: a film can be larger than what is left of a phone's memory.
    self.postMessage({ result }, { transfer: result instanceof Uint8Array && result.buffer instanceof ArrayBuffer ? [result.buffer] : [] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
