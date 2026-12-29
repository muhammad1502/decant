// Which pictures the browser's own codecs may take, and which need the full engine: node test/quick.mjs
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' })
const { canvasFor } = await server.ssrLoadModule('/src/engines/quick-image.ts')
const text = (s) => [...Buffer.from(s, 'latin1')], be = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255], le = (n) => be(n).reverse()
const part = (kind, body) => [0xff, kind, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]
const jpeg = ({ bits = 8, channels = 3, icc } = {}) => new Uint8Array([0xff, 0xd8, ...(icc ? part(0xe2, [...text('ICC_PROFILE\0'), 1, 1, ...text(icc)]) : []), ...part(0xc0, [bits, 0, 9, 0, 9, channels, ...Array(channels * 3).fill(0)]), ...part(0xda, Array(12).fill(0))])
const block = (kind, body) => [...be(body.length), ...text(kind), ...body, 0, 0, 0, 0]
const png = (bits, ...more) => new Uint8Array([...Array(8).fill(0), ...block('IHDR', [...be(9), ...be(9), bits, 2, 0, 0, 0]), ...more.flatMap((k) => block(k, [1, 2, 3])), ...block('IDAT', [0, 0, 0, 0])])
const webp = (...parts) => new Uint8Array([...text('RIFF'), 0, 0, 0, 0, ...text('WEBP'), ...parts.flatMap(([k, s]) => [...text(k), ...le(s.length), ...text(s), ...(s.length % 2 ? [0] : [])])])
const wide = 'Display P3'.split('').join('\0')
for (const [name, picture, from, want] of [
  ['plain JPEG', jpeg(), 'JPEG', 'srgb'], ['wide color JPEG', jpeg({ icc: wide }), 'JPEG', 'display-p3'], ['JPEG with another profile', jpeg({ icc: 'Adobe RGB (1998)' }), 'JPEG', null],
  ['print color JPEG', jpeg({ channels: 4 }), 'JPEG', null], ['12 bit JPEG', jpeg({ bits: 12 }), 'JPEG', null], ['broken JPEG', new Uint8Array([0xff, 0xd8, ...Array(40).fill(7)]), 'JPEG', null],
  ['plain PNG', png(8), 'PNG', 'srgb'], ['16 bit PNG', png(16), 'PNG', null], ['PNG with a profile', png(8, 'iCCP'), 'PNG', null], ['moving PNG', png(8, 'acTL'), 'PNG', null],
  ['plain WebP', webp(['VP8 ', 'abc']), 'WEBP', 'srgb'], ['moving WebP', webp(['VP8X', 'abcdefghij'], ['ANIM', 'abcdef']), 'WEBP', null], ['wide color WebP', webp(['ICCP', 'x Display P3'], ['VP8 ', 'ab']), 'WEBP', 'display-p3'],
]) assert.equal(canvasFor(picture, from), want, name)
console.log('quick: 13/13'); process.exit(0)
