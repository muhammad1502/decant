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

/**
 * Downloads an engine that its own library will ask for again, so the wait can be shown. The second request comes from the
 * browser's cache, and that way the browser also keeps the compiled engine for next time.
 */
export async function engineCached(url: string, label: string, bytes: number, stage: Stage) {
  if ('DecantAndroid' in self || await self.caches?.match(url).catch(() => undefined)) return
  const reader = (await fetch(url).catch(() => null))?.body?.getReader()
  let got = 0
  // Whatever goes wrong here goes wrong again in the library, which reports it.
  for (let r = await reader?.read().catch(() => undefined); r?.value; r = await reader!.read().catch(() => undefined)) stage(`Loading the ${label} engine`, Math.min(1, (got += r.value.length) / bytes))
}

/** Like `engineBytes`, but built while it arrives, so a phone never holds the download and the finished engine at once. */
export async function engineModule(url: string, label: string, bytes: number, stage: Stage): Promise<WebAssembly.Module> {
  const res = await fetch(url).catch(() => null)
  const failed = () => new Error(`The ${label} engine could not be loaded. Check your connection and try again.`)
  if (!res?.ok || !res.body) throw failed()
  let got = 0
  const counted = res.body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({ transform(part, out) { got += part.length; stage(`Loading the ${label} engine`, Math.min(1, got / bytes)); out.enqueue(part) } }))
  // Some hosts send the wrong type, which streaming refuses, so it is set here.
  return WebAssembly.compileStreaming(new Response(counted, { headers: { 'content-type': 'application/wasm' } })).catch((e) => { throw got < bytes ? failed() : e })
}
