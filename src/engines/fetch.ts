export type Stage = (text: string, fraction?: number) => void

const cache = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()

/** Downloads an engine once per worker and reports how far along it is. */
export function engineBytes(url: string, label: string, bytes: number, stage: Stage) {
  let hit = cache.get(url)
  if (!hit) {
    hit = (async () => {
      const res = await fetch(url)
      if (!res.ok || !res.body) throw new Error(`The ${label} engine could not be loaded. Check your connection and try again.`)
      const chunks: Uint8Array[] = []
      let got = 0
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        got += value.length
        stage(`Loading the ${label} engine`, Math.min(got / bytes, 1))
      }
      const out = new Uint8Array(got)
      let at = 0
      for (const c of chunks) { out.set(c, at); at += c.length }
      return out
    })()
    hit.catch(() => cache.delete(url))
    cache.set(url, hit)
  }
  return hit
}
