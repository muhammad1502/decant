export type Stage = (text: string, fraction?: number) => void

/** Downloads an engine and reports how far along it is. `bytes` is its exact size, or 0 for small files that need no progress. */
export async function engineBytes(url: string, label: string, bytes: number, stage: Stage): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(url).catch(() => null)
  if (!res?.ok || !res.body) throw new Error(`The ${label} engine could not be loaded. Check your connection and try again.`)
  if (!bytes) return new Uint8Array(await res.arrayBuffer())
  // Written straight into place: joining pieces at the end would need twice the memory.
  const out = new Uint8Array(bytes)
  let got = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return out
    out.set(value, got)
    got += value.length
    stage(`Loading the ${label} engine`, got / bytes)
  }
}
