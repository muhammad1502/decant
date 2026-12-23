import { unzlibSync, zlibSync } from 'fflate'
import { compress, decompress } from 'woff2-encoder'

const WOFF = 0x774f4646, WOFF2 = 0x774f4632, OTTO = 0x4f54544f
const pad4 = (n: number) => (n + 3) & ~3

function unwrap(woff: Uint8Array): Uint8Array {
  const v = new DataView(woff.buffer, woff.byteOffset, woff.byteLength)
  const count = v.getUint16(12)
  const tables = Array.from({ length: count }, (_, i) => {
    const at = 44 + i * 20
    const start = v.getUint32(at + 4), packed = v.getUint32(at + 8), size = v.getUint32(at + 12)
    const raw = woff.subarray(start, start + packed)
    return { tag: v.getUint32(at), sum: v.getUint32(at + 16), data: packed < size ? unzlibSync(raw) : raw }
  })
  let offset = 12 + count * 16
  const out = new Uint8Array(tables.reduce((n, t) => n + pad4(t.data.length), offset))
  const o = new DataView(out.buffer)
  const power = Math.floor(Math.log2(count))
  o.setUint32(0, v.getUint32(4))
  o.setUint16(4, count)
  o.setUint16(6, 16 << power)
  o.setUint16(8, power)
  o.setUint16(10, count * 16 - (16 << power))
  tables.forEach((t, i) => {
    const at = 12 + i * 16
    o.setUint32(at, t.tag); o.setUint32(at + 4, t.sum); o.setUint32(at + 8, offset); o.setUint32(at + 12, t.data.length)
    out.set(t.data, offset)
    offset += pad4(t.data.length)
  })
  return out
}

function wrap(sfnt: Uint8Array): Uint8Array {
  const v = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength)
  const count = v.getUint16(4)
  let offset = 44 + count * 20
  const tables = Array.from({ length: count }, (_, i) => {
    const at = 12 + i * 16
    const size = v.getUint32(at + 12), start = v.getUint32(at + 8)
    const raw = sfnt.subarray(start, start + size)
    const small = zlibSync(raw, { level: 9 })
    const data = small.length < size ? small : raw
    const t = { tag: v.getUint32(at), sum: v.getUint32(at + 4), size, data, offset }
    offset += pad4(data.length)
    return t
  })
  const out = new Uint8Array(offset)
  const o = new DataView(out.buffer)
  o.setUint32(0, WOFF)
  o.setUint32(4, v.getUint32(0))
  o.setUint32(8, offset)
  o.setUint16(12, count)
  o.setUint32(16, tables.reduce((n, t) => n + pad4(t.size), 12 + count * 16))
  o.setUint16(20, 1)
  tables.forEach((t, i) => {
    const at = 44 + i * 20
    o.setUint32(at, t.tag); o.setUint32(at + 4, t.offset); o.setUint32(at + 8, t.data.length); o.setUint32(at + 12, t.size); o.setUint32(at + 16, t.sum)
    out.set(t.data, t.offset)
  })
  return out
}

export async function convertFont(bytes: Uint8Array, to: string): Promise<Uint8Array> {
  const kind = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0)
  const sfnt = kind === WOFF ? unwrap(bytes) : kind === WOFF2 ? new Uint8Array(await decompress(bytes)) : bytes
  const outlines = new DataView(sfnt.buffer, sfnt.byteOffset, 4).getUint32(0)
  if (![OTTO, 0x00010000, 0x74727565].includes(outlines)) throw new Error('This file is not a font Decant can read. It may be damaged.')
  if (to === 'ttf' && outlines === OTTO) throw new Error('This font uses PostScript outlines, which TrueType files cannot hold. Choose OpenType instead.')
  if (to === 'woff') return wrap(sfnt)
  if (to === 'woff2') return new Uint8Array(await compress(sfnt))
  return sfnt
}
