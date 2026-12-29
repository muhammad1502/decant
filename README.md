# Decant

Converts documents, images, video, audio, spreadsheets, archives and fonts in your browser. Files are never uploaded: the converters run on your own device, and the page's content policy blocks every connection to another server. The one exception is the hosted site, which may also reach Cloudflare Web Analytics to count visits, without cookies. It also keeps daily totals of what is used, such as how many PNG files became WEBP. No total says anything about one person or holds a file name. Most pictures, PDFs, videos and sounds can be held under a file size you choose.

**[Open Decant](https://decant.mabddullah.workers.dev)**

![A finished PDF of a contract, on a computer](docs/desktop.png)

<img src="docs/phone.png" width="300" alt="The first screen on a phone: six shortcuts and an Add files button" />

## Run it

```sh
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`. Any static host works. `vercel.json` sets the headers that let video use every processor core; on hosts that can't set headers, the service worker adds them after the first visit.

The site runs on Cloudflare at [decant.mabddullah.workers.dev](https://decant.mabddullah.workers.dev). To update it, sign in with `cf auth login`, then:

```sh
npm run build && node scripts/cloudflare.mjs && cf deploy --prebuilt
node test/live.mjs https://decant.mabddullah.workers.dev/
```

`node scripts/stats.mjs` prints the usage totals: devices, countries, files finished, formats, options and failures. `scripts/counts.sql` made their table. Visits and page speed are in the Cloudflare dashboard, under Web Analytics. Test browsers, and people whose browser sends Global Privacy Control, are left out of the usage totals. The Android app and other hosts count nothing.

## Android

The website works on a phone and is as fast as the app for most files, so start there. [STACK.md](STACK.md#android-app-or-website) has the timings. The app is for converting with no internet at all, and for the Share menu.

[Download the APK](https://github.com/muhammad1502/decant/raw/android-apk/Decant-1.6.3.apk). It is version 1.6.3, which still has the design from before the redesign. It needs Android 10 or newer. Every converter is inside, it asks for no permissions, not even the internet, and results are saved to your Downloads folder or sent on with Share. Files can come from the Share menu of any app, and a long press on the icon offers cleaning a photo and four common conversions. Photos and videos also get “Clean with Decant” in the Share menu. It runs from Android System WebView 98, and documents need 137 or newer. The Play Store keeps it up to date.

To build it, run `npm run build`, then `gradle assembleRelease` in `android/` with the Android SDK installed. Put your signing key's `storeFile`, `password` and `alias` in `android/key.properties`; without it the APK is unsigned.

## What it does

- 190 formats. The list, and what each one can become, is on the page and in [`src/formats.ts`](src/formats.ts).
- Settings for each conversion, with a live preview, the real output size, and a before and after slider for pictures.
- Many files at once, each to its own format, saved together as a ZIP. Pictures and documents can be joined into one PDF.
- On a phone, Decant offers to go on the home screen once a file is done. Settings has the same button, also on a computer.
- Clean, a place of its own, shows what a photo or video says about where, when and how it was made, and takes it out: location, camera, dates, names, AI data and Content Credentials. JPEG, PNG, WebP, GIF, MP4 and MOV keep every pixel. HEIC, AVIF, TIFF, BMP and ICO are saved again as new pictures. Each finished file is read back to check. It comes from [plainframe](https://github.com/muhammad1502/plainframe).
- Opens offline after one visit. A converter works offline once it is saved: by using it, or ahead of time in Settings, where photos are 5 MB, documents 26 MB, and video and audio 9 MB.
- Says so before it downloads a converter. The installed app asks on its first open, and the start screen keeps a reminder until all are saved.
- Light and dark themes, keyboard control, and reduced motion.

How much of this is tested, and what is not, is in [`PROOF.md`](PROOF.md).

## Limits

- The first conversion of most kinds downloads its converter, 16 to 91 MB before compression. JPG, PNG and WebP pictures, and most MP4, MOV, WebM, MP3, M4A and WAV files, need no such download in a current Chrome or Edge.
- A few JPG, PNG, WebP, film and sound files turn out to need the full converter only once they are opened. That download starts without a notice, and its progress is shown.
- Safari may delete saved converters after seven days of use without a visit. Decant asks the browser to keep them, and the reminder comes back if they are gone.
- Old Word and PowerPoint files (`.doc`, `.ppt`), Apple Pages and Keynote can't be read.
- PDF to Word rebuilds the text, not the page layout. Scanned pages have no text to rebuild, because there is no text recognition.
- Files over about 2 GB don't fit in a browser's memory. Long videos take much longer than in a desktop app.
- Clean can't take out what the picture itself shows, or watermarks hidden in its pixels, such as Google SynthID.
- JPEG XL files are saved without a color profile, so wide color photos can look slightly different.

## How it is built

[Preact](https://preactjs.com) and plain CSS. Common picture, video and sound conversions use the codecs already in the browser, and everything else uses these converters, compiled to WebAssembly or JavaScript. [`STACK.md`](STACK.md) has the measurements behind each choice.

| Part | Used for | License |
|---|---|---|
| [ImageMagick](https://github.com/dlemstra/magick-wasm) | Images | Apache-2.0 |
| [Mediabunny](https://mediabunny.dev) | Video and audio with the browser's codecs | MPL-2.0 |
| [LAME](https://lame.sourceforge.io), in Mediabunny's MP3 encoder | MP3 | LGPL-2.0-or-later |
| [FFmpeg](https://github.com/ffmpegwasm/ffmpeg.wasm) | Video and audio | GPL-2.0-or-later |
| [pandoc](https://pandoc.org) | Documents | GPL-2.0-or-later |
| [Typst](https://github.com/Myriad-Dreamin/typst.ts) | Typesetting PDFs | Apache-2.0 |
| [PDF.js](https://github.com/mozilla/pdf.js) and [pdf-lib](https://github.com/cantoo-scribe/pdf-lib) | Reading and editing PDFs | Apache-2.0, MIT |
| [SheetJS](https://sheetjs.com) | Spreadsheets | Apache-2.0 |
| [libarchive.js](https://github.com/nika-begiashvili/libarchivejs) and [zip.js](https://github.com/gildas-lormeau/zip.js) | Archives | MIT, BSD-3-Clause |
| [woff2-encoder](https://www.npmjs.com/package/woff2-encoder) | Fonts | MIT |
| Inter, Noto, Source Serif | Type in PDFs | OFL-1.1 |

## Tests

The tests drive an installed copy of Chrome. `sh test/all.sh` runs everything and rewrites `PROOF.md`.

## Design

The design is in Figma. [`figma.md`](figma.md) says where each part is and how new work is laid out.

## License

GPL-3.0-or-later, because FFmpeg and pandoc are GPL. See [`LICENSE`](LICENSE).
