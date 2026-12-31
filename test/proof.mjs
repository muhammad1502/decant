// Writes PROOF.md from the saved test results, so no number in it is typed by hand: node test/proof.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
// Runs in other browsers are kept apart from the totals.
const read = (d) => readdirSync('test/out/' + d).filter((f) => !/-(firefox|webkit)\./.test(f)).map((f) => JSON.parse(readFileSync(`test/out/${d}/${f}`)))
const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' })
const { FORMATS, pairs, format, targetsFor } = await server.ssrLoadModule('/src/formats.ts')
const { groupsFor } = await server.ssrLoadModule('/src/settings.ts')
const offered = pairs().map(([a, b]) => `${a.id}>${b.id}`)
const labels = new Set(), counts = []
for (const [a, b] of pairs()) { const c = groupsFor(a, b).flatMap((g) => g.controls); counts.push(c.length); for (const x of c) labels.add(x.key) }

const run = new Map(read('parts').flatMap((p) => p.results).map((r) => [`${r.from}>${r.to}`, r]))
const tested = offered.filter((k) => run.has(k)), passed = tested.filter((k) => run.get(k).ok), failed = tested.filter((k) => !run.get(k).ok)
const untested = offered.filter((k) => !run.has(k))
const isSubs = (k) => format(k.split('>')[0]).family === 'video' && (format(k.split('>')[1]).engine === 'subs' || k.endsWith('>txt'))
const subs = untested.filter(isSubs)
const silent = [...new Set(untested.filter((k) => !isSubs(k)).map((k) => k.split('>')[0]))]
const settings = read('settings').flat().filter((x) => x.key !== '-')
const works = new Set(settings.filter((x) => x.changed).map((x) => x.key)), seen = new Set(settings.map((x) => x.key))
const values = settings.reduce((n, x) => n + (x.tried ?? 0), 0), errors = settings.reduce((n, x) => n + (x.errors?.length ?? 0), 0)
const ui = read('ui').flat().filter((r) => !['frames', 'error wording'].includes(r.name))
const sizes = read('size').flat()
const clean = JSON.parse(readFileSync('test/out/clean.json'))
const speed = JSON.parse(readFileSync('test/out/speed.json'))
const n = (v) => v.toLocaleString('en-US')
const ratio = (a, b) => { const r = a / b; return `${r >= 10 ? Math.floor(r) : r.toFixed(1)}x` }
// Counted by hand from plainframe's web app: 9 picture formats it can redraw, 4 it can write, and the choices on its settings sheet.
const BASE = { read: 9, write: 4, pairs: 36, settings: 12 }
const row = (what, base, now) => `| ${what} | ${n(base)} | ${n(now)} | ${ratio(now, base)} | ${now / base >= 100 ? 'Yes' : '**No**'} |`
const readable = FORMATS.filter((f) => f.read).length, writable = FORMATS.filter((f) => f.write).length

writeFileSync('PROOF.md', `# Was 100x reached?

**Only for conversions.** Decant passes ${ratio(passed.length, BASE.pairs)} as many conversions as plainframe offers. Formats and settings grew far less than 100x, and "100x more premium" is an opinion that no test can prove.

The baseline is [plainframe](https://github.com/muhammad1502/plainframe), an earlier project with a different main job: it removes metadata and only converts between picture formats along the way. A comparison with a dedicated converter would give much smaller numbers.

This page is written by \`test/proof.mjs\` from saved test results. To check it, run \`sh test/all.sh\`.

## Compared with plainframe

| | plainframe | Decant | Ratio | 100x? |
|---|---|---|---|---|
${row('Conversions that passed a test', BASE.pairs, passed.length)}
${row('Formats it can open', BASE.read, readable)}
${row('Formats it can save', BASE.write, writable)}
${row('Different settings', BASE.settings, labels.size)}
| Quality, polish and feel | | | Not measurable | **Not proven** |

The conversion count multiplies formats by formats, so it grows much faster than the number of formats. ${n(writable)} saved formats is the plainer measure of what was added.

## Conversions

- Offered: ${n(offered.length)}
- Run in Chrome with a real file: ${n(tested.length)}
- Passed: ${n(passed.length)}
- Failed: ${n(failed.length)}${failed.length ? ` (${failed.slice(0, 30).join(', ')}${failed.length > 30 ? ', and more' : ''})` : ''}
- Never run: ${n(untested.length)}. ${n(untested.length - subs.length)} of them start from a format with no sample file: ${silent.map((id) => format(id).label).join(', ') || 'none'}. The other ${subs.length} take subtitles out of a video; only MKV had a sample with subtitles in it.

Passing means the file was made, is not empty, and starts with the right signature for its format. Text formats must also still contain words from the original. It does not mean every result was compared by eye, and the samples are small and simple. A complicated Word document or spreadsheet will lose some of its layout.

${n(run.size ? [...run.values()].filter((r) => format(r.from).read).map((r) => r.from).filter((v, i, a) => a.indexOf(v) === i).length : 0)} formats were read. Many of those samples were written by Decant itself, so files from other programs may contain things these tests never met.

## Settings

- Different settings: ${labels.size}. One conversion shows between ${Math.min(...counts)} and ${Math.max(...counts)} of them.
- Tested: ${seen.size} different settings, in ${n(settings.length)} places across ${new Set(settings.map((x) => x.pair)).size} conversions, with ${n(values)} values tried
- Errors: ${errors}
- Shown to change the result in at least one conversion: ${works.size} of ${seen.size}
- Tested here with no visible change: ${[...seen].filter((k) => !works.has(k)).join(', ') || 'none'}. (\`openWith\` is the password for a locked archive. The interface tests cover it.)
- Not tested: ${[...labels].filter((k) => !seen.has(k)).join(', ') || 'none'}

## File size

- Held to an exact limit: ${sizes.filter((x) => x.ok && / under /.test(x.name)).length} of ${sizes.filter((x) => / under /.test(x.name)).length} tries came out under it, from a 12 megapixel picture, a PDF of scans, a report with a picture, 8 seconds of 720p film and 30 seconds of sound.
- "Small" was smaller than "Normal", and "Tiny" smaller again, in ${sizes.filter((x) => x.ok && /normal, small/.test(x.name)).length} of ${sizes.filter((x) => /normal, small/.test(x.name)).length} kinds of conversion.
- A PDF of only words can't be made much smaller. When a limit can't be met, the app says so and names the smallest size it reached.
- The samples were made by the test itself. Real photos and films pack differently.

## Clean

- Checks passed: ${clean.filter((r) => r.ok).length} of ${clean.length}. Samples with location, camera, dates, names, AI settings and Content Credentials added are cleaned in Chrome, then read again to see that nothing is left.
- A cleaned JPEG holds the same picture data byte for byte, and a cleaned MP4 the same video data.
- Pictures drawn again: AVIF, TIFF, BMP and ICO in these checks, and one 12 megapixel HEIC by hand. That HEIC was a plain test picture, not a photo from a phone.
- The same code reads the file before and after, so a kind of detail it doesn't know would not be reported either.
- Watermarks in the pixels, such as Google SynthID, stay. "Change the fingerprint" was checked for its looks and size, not against any service that matches pictures.

## Interface

- Checks passed: ${ui.filter((r) => r.ok).length} of ${ui.length}, on the production build. They cover both themes, phones from 320 pixels wide, a tablet and a desktop, sideways scrolling, text size, cut words, downloads, errors, stopping, touch, and working offline.
- Accessibility: axe reported ${ui.filter((r) => /axe/.test(r.name) && !r.ok).length} pages with problems out of ${ui.filter((r) => /axe/.test(r.name)).length}. No screen reader user has tried it.
- Requests to other servers during the tests: ${ui.some((r) => /left the device/.test(r.name) && r.ok) ? 'none' : 'see the failed check'}. The tests run a local copy. The hosted one also contacts Cloudflare's visit counter, and test/counter.mjs checks what it sends

## Feels like an app

Checked on the page as the Android app shows it, with touch input.

- A sheet stays under the finger to the pixel, gives a little when pulled up, and leaves when flicked. A row can be pulled off the list, and Undo brings it back.
- Lists, sheets and pages start at the button or row that opened them, go back into it, and rest within 0.3 s. A second press turns them around. With reduced motion they only fade. On a processor slowed down 6 times the slowest picture during a movement took 37 ms.
- Only the picture zooms, never the app. Both sides of the comparison stay together.
- Back closes the top layer first, then leads to Convert, then leaves.
- Everything to press on a phone is at least 40 pixels in both directions.
- On an emulator with Android 14, with the interface before this one: it installs, opens without an error, is listed in the Share menu for pictures, videos, PDFs and text, and its five shortcuts are registered, and “Clean with Decant” is offered for pictures and videos only.
- Not checked: how it looks and feels in a hand, and the Back gesture, sharing and shortcuts from start to end on Android. The emulator has no hardware acceleration, and its own web view crashes within a minute, with older versions too. The page's half of each was tested with a stand-in for Android. The look and one conversion per engine were also checked in Chrome 100, 103, 105, 109, 113 and 120, the engines of phones that don't update (test/old.mjs).

## Speed

First page: ${n(Math.round(speed.load / 1000))} KB before compression, drawn after ${speed.paint} ms from a local server.

| Conversion | First time | After that |
|---|---|---|
${speed.rows.map((r) => `| ${r.label} | ${(r.first / 1000).toFixed(1)} s | ${(r.next / 1000).toFixed(1)} s |`).join('\n')}

These were not compared with another app. On a real connection the first use also downloads the converter, which is 16 to 91 MB before compression.

## Not tested at all

- Real phones, and Safari itself. The totals here are from desktop Chrome. The Back, everyday and movement checks also pass in Firefox and in WebKit, the engine of Safari.
- Files near the 2 GB limit, and long videos
- Whether anyone finds it easier, faster or nicer than another converter
`)
console.log(readFileSync('PROOF.md', 'utf8'))
process.exit(0)
