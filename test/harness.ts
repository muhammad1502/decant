import { convert } from '../src/convert'
import { canConvert, format, pairs, FORMATS } from '../src/formats'
import { defaultsFor, groupsFor } from '../src/settings'

Object.assign(window, {
  formats: FORMATS, pairs, canConvert, groupsFor: (a: string, b: string) => groupsFor(format(a), format(b)),
  async go(name: string, bytes: number[] | Uint8Array, from: string, to: string, more = {}) {
    const a = format(from), b = format(to)
    const r = await convert(new File([new Uint8Array(bytes)], name), a, b, { ...defaultsFor(a, b), ...more }, () => {}, new AbortController().signal)
    return { notes: r.notes, files: await Promise.all(r.outputs.map(async (o) => ({ name: o.name, bytes: new Uint8Array(await o.blob.arrayBuffer()) }))) }
  },
})
