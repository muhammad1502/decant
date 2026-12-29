/** Functions the PDF engine calls that Chrome 98 to 118 don't have. Loaded before it, in the page and in its worker. */
Promise.withResolvers ??= function <T>() {
  let resolve!: (v: T | PromiseLike<T>) => void, reject!: (e?: unknown) => void
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b })
  return { promise, resolve, reject }
} as typeof Promise.withResolvers

AbortSignal.any ??= (signals) => {
  const control = new AbortController()
  for (const s of signals) {
    if (s.aborted) { control.abort(s.reason); break }
    s.addEventListener('abort', () => control.abort(s.reason), { signal: control.signal })
  }
  return control.signal
}
