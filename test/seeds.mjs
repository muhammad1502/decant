// Makes the sample files every test starts from. Nothing here is downloaded.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import createCore from '../node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js'
import { zipSync, strToU8 } from 'fflate'

const out = 'test/out/fixtures/'
mkdirSync(out, { recursive: true })
const put = (name, data) => writeFileSync(out + name, data)

put('svg.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64"><rect width="96" height="64" fill="#86E2CB"/><circle cx="48" cy="32" r="24" fill="#F68B79"/></svg>')
put('md.md', `# Decant sample

A paragraph with **bold**, *italic*, a [link](https://example.com) and \`code\`.

## Second heading

- first item
- second item

| Name | Amount |
|------|--------|
| Ada  | 12     |
| Lin  | 7      |

\`\`\`js
let answer = 42
\`\`\`

---

Closing words.
`)
put('tikiwiki.tikiwiki', '! Decant sample\nA paragraph with __bold__.\n* first\n* second\n\n||Name|Amount\nAda|12||\n')
put('twiki.twiki', '---+ Decant sample\nA paragraph with *bold*.\n   * first\n   * second\n\n| *Name* | *Amount* |\n| Ada | 12 |\n')
put('vimwiki.vimwiki', '= Decant sample =\nA paragraph with *bold*.\n* first\n* second\n\n| Name | Amount |\n|------|--------|\n| Ada  | 12     |\n')
put('creole.creole', '= Decant sample =\nA paragraph with **bold**.\n* first\n* second\n\n|=Name|=Amount|\n|Ada|12|\n')
put('pod.pod', '=head1 Decant sample\n\nA paragraph with B<bold>.\n\n=over\n\n=item * first\n\n=back\n\n=cut\n')
put('csv.csv', 'name,amount,joined\nAda Lovelace,12.5,2026-01-15\nLin Müller,7,2026-02-20\n')
put('srt.srt', '1\n00:00:00,100 --> 00:00:00,500\nDecant sample line one\n\n2\n00:00:00,600 --> 00:00:00,900\nLine two\n')
put('zip.zip', zipSync({ 'Decant/readme.txt': strToU8('Decant sample\n'), 'Decant/deep/two.txt': strToU8('second file\n') }))
const font = readFileSync('node_modules/@expo-google-fonts/noto-sans-mono/400Regular/NotoSansMono_400Regular.ttf')
put('ttf.ttf', font)
put('otf.otf', font) // OpenType files may hold TrueType outlines

const dir = process.cwd().replaceAll('\\', '/') + '/node_modules/@ffmpeg/core/dist/esm/'
const ff = await createCore({ wasmBinary: readFileSync(dir + 'ffmpeg-core.wasm'), locateFile: (p) => dir + p })
let log = []
ff.setLogger((d) => log.push(d.message))
async function make(name, ...args) {
  log = []
  await ff.exec('-y', ...args, name)
  const code = ff.ret
  ff.reset()
  if (code) throw new Error(`${name}: ${log.slice(-4).join(' ')}`)
  put(name, ff.FS.readFile(name))
}
const picture = ['-f', 'lavfi', '-i', 'testsrc=size=96x64:rate=10:duration=1']
const sound = ['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=1']
await make('png.png', '-f', 'lavfi', '-i', 'testsrc=size=96x64:rate=1:duration=1', '-frames:v', '1')
await make('gif.gif', ...picture)
await make('apng.apng', ...picture, '-plays', '0')
await make('wav.wav', ...sound)
await make('mp4.mp4', '-f', 'lavfi', '-i', 'testsrc=size=176x144:rate=25:duration=1', ...sound, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest')
ff.FS.writeFile('s.srt', readFileSync(out + 'srt.srt'))
await make('subs.mkv', '-f', 'lavfi', '-i', 'testsrc=size=176x144:rate=25:duration=1', ...sound, '-i', 's.srt', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-c:s', 'srt', '-shortest')
console.log('Seeds ready')
process.exit(0)
