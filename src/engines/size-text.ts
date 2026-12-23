/** Rounded up, so an error never names a limit that would fail again. */
export function sizeText(bytes: number) {
  return bytes < 1e6 ? `${Math.ceil(bytes / 1000)} KB` : `${(Math.ceil(bytes / 1e5) / 10).toLocaleString('en-US')} MB`
}
