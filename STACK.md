# Why Decant is built this way

Every number here was measured on December 29, 2026 with the scripts in `test/`, in desktop Chrome on Windows. "Weak phone" is an imitation: a processor slowed down 6 times and a slow 4G line, or an engine limited to one core. No real phone was timed.

## What changed

| Part | Before | Now | Effect |
|---|---|---|---|
| Interface library | React 19 | Preact 11 | Main script 127 kB to 50 kB, compressed |
| Styles | 12.5 kB | 6.7 kB, compressed | One plain file, no motion library. Movement is `src/ui/motion.ts`, on the browser's own Web Animations |
| Interface fonts | Two web fonts, 88 kB | The font of the device | Nothing to download |
| JPG, PNG and WebP | ImageMagick | The browser's own codecs, where the result is the same kind of picture | No 16 MB engine, 2 to 4 times faster |
| Common video and sound | FFmpeg | Mediabunny with WebCodecs, where the browser can | No 33 MB engine |
| ImageMagick and Typst | Downloaded, then compiled | Compiled while they download | No second copy in memory |
| FFmpeg | No progress while it downloads | Real progress | A slow line no longer looks stuck |

Start on the imitated weak phone (`node test/start.mjs`): 232 kB to 60 kB downloaded, first paint 2,347 ms to 1,938 ms, main thread blocked 932 ms to 847 ms.

## Conversions

From `node test/bench.mjs phone`. Both times are for the second run, so no download is counted. The engine had one core.

| Job | Browser | Engine |
|---|---|---|
| 12 MP photo, JPG to PNG | 0.30 s, 10.0 MB | 0.96 s, 7.0 MB |
| 12 MP photo, JPG to WebP | 0.53 s | 1.12 s |
| 12 MP photo, PNG to JPG | 0.15 s | 0.39 s |
| 12 MP photo, JPG to PDF | 0.13 s | 0.58 s |
| 6 s film, MOV to MP4, streams copied | 0.06 s | 3.18 s |
| 6 s film, turned | 1.19 s | 3.43 s |
| 6 s film, MOV to WebM | 2.69 s | 7.42 s |
| 3 minute song, WAV to MP3 | 1.02 s | 1.08 s |
| 3 minute song, WAV to M4A | 0.69 s | 2.44 s |

Two costs are known. PNG files from the browser are about 40% larger. On a desktop with many cores, FFmpeg encodes a changed film about twice as fast as the browser does, but only after its download.

## When the engines still run

The browser's codecs are used only when they give what was asked. Anything else falls back to the full engine:

- Pictures with an unusual color profile, more than 8 bits a color, CMYK or animation.
- Films with HDR, or in a format the browser can't read or write.
- Every exact file size, and every setting beyond quality and size. Films can also be cut, turned, made smaller or given another frame rate.
- Browsers without WebCodecs, or ones that change canvas pixels to stop tracking.

## Tried and left out

- **Smaller WebAssembly with `wasm-opt -Oz`:** pandoc and Typst came out the same size once compressed.
- **Compiling pandoc while it downloads:** no faster, and its wrapper needs the whole file.
- **HEIC with Safari's own decoder:** it could save the download on an iPhone, but it can't be tested here.
- **Svelte or Solid:** they could save a few kB more, and every screen would have to be written in another language. The engines weigh hundreds of times more than the interface.
- **A server that converts:** faster for weak phones, but files would leave the device.

## Android app or website

Timed on December 29, 2026 with `test/android.mjs`, on an Android 15 emulator with four cores and Chrome 124. The app was a debug build. Seconds, first run and then the average of two repeats:

| Job | App | Website |
|---|---|---|
| JPG to PNG | 1.1, then 0.8 | 1.9, then 0.9 |
| JPG to TIFF | 0.8, then 0.8 | 2.6, then 0.8 |
| MOV to MP4 | 0.2, then 0.2 | 0.7, then 0.4 |
| WAV to MP3 | 2.9, then 2.9 | 3.2, then 3.0 |
| MOV to AVI | 4.5, then 4.3 | 7.5, then 3.1 |

The website waits once per converter, for a download of 4 to 12 MB, and is then level or faster, because only it can use more than one core. The app is a download of more than 50 MB. So the site does not offer it. Real phones were not timed.

## Oldest browser

Chrome 98. The whole interface and ten kinds of conversion were run in Chromium 98 with `test/old.mjs`. Word to PDF needs Chrome 137 and says so.

## Sources

- [Mediabunny](https://mediabunny.dev/) and its guide to [converting media files](https://mediabunny.dev/guide/converting-media-files)
- [What WebCodecs can and can't do](https://www.remotion.dev/docs/webcodecs/misconceptions), by Remotion
- Browser support for [WebCodecs](https://caniuse.com/webcodecs) and [AudioEncoder](https://caniuse.com/mdn-api_audioencoder)
- [Choosing codecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection), MDN
- [Code caching for WebAssembly](https://v8.dev/blog/wasm-code-caching), V8
- [jSquash](https://github.com/jamsinclair/jSquash), smaller picture codecs in WebAssembly
- [SolidJS, Svelte 5 and React compared](https://www.pkgpulse.com/guides/solidjs-vs-svelte-5-vs-react-reactivity-2026)
