# Decant

Converts documents, images, video, audio, spreadsheets, archives and fonts in your browser. Files are never uploaded: the converters run on your own device, and the page's content policy blocks every connection to another server. Most pictures, PDFs, videos and sounds can be held under a file size you choose.

![A fan of file pictures beside the name Decant](public/og.png)

## Run it

```sh
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`. Any static host works. `vercel.json` sets the headers that let video use every processor core; on hosts that can't set headers, the service worker adds them after the first visit.

## Android

[Download the APK](https://github.com/muhammad1502/decant/raw/android-apk/Decant-1.6.3.apk). It needs Android 10 or newer. Every converter is inside, it asks for no permissions, not even the internet, and results are saved to your Downloads folder or sent on with Share. Files can come from the Share menu of any app, and a long press on the icon offers cleaning a photo and four common conversions. Photos and videos also get “Clean with Decant” in the Share menu. It runs from Android System WebView 98, and documents need 137 or newer. The Play Store keeps it up to date.

To build it, run `npm run build`, then `gradle assembleRelease` in `android/` with the Android SDK installed. Put your signing key's `storeFile`, `password` and `alias` in `android/key.properties`; without it the APK is unsigned.

## What it does

- 190 formats. The list, and what each one can become, is on the page and in [`src/formats.ts`](src/formats.ts).
- Settings for each conversion, with a live preview, the real output size, and a before and after slider for pictures.
- Many files at once, each to its own format, saved together as a ZIP. Pictures and documents can be joined into one PDF.
- Clean, a place of its own, shows what a photo or video says about where, when and how it was made, and takes it out: location, camera, dates, names, AI data and Content Credentials. JPEG, PNG, WebP, GIF, MP4 and MOV keep every pixel. HEIC, AVIF, TIFF, BMP and ICO are saved again as new pictures. Each finished file is read back to check. It comes from [plainframe](https://github.com/muhammad1502/plainframe).
- Works offline once each converter has been used.
- Light and dark themes, keyboard control, and reduced motion.

How much of this is tested, and what is not, is in [`PROOF.md`](PROOF.md).

## Limits

- The first conversion of each kind downloads its converter, 16 to 91 MB before compression.
- Old Word and PowerPoint files (`.doc`, `.ppt`), Apple Pages and Keynote can't be read.
- PDF to Word rebuilds the text, not the page layout. Scanned pages have no text to rebuild, because there is no text recognition.
- Files over about 2 GB don't fit in a browser's memory. Long videos take much longer than in a desktop app.
- Clean can't take out what the picture itself shows, or watermarks hidden in its pixels, such as Google SynthID.
- JPEG XL files are saved without a color profile, so wide color photos can look slightly different.

## How it is built

React and plain CSS, with these converters compiled to WebAssembly or JavaScript:

| Part | Used for | License |
|---|---|---|
| [ImageMagick](https://github.com/dlemstra/magick-wasm) | Images | Apache-2.0 |
| [FFmpeg](https://github.com/ffmpegwasm/ffmpeg.wasm) | Video and audio | GPL-2.0-or-later |
| [pandoc](https://pandoc.org) | Documents | GPL-2.0-or-later |
| [Typst](https://github.com/Myriad-Dreamin/typst.ts) | Typesetting PDFs | Apache-2.0 |
| [PDF.js](https://github.com/mozilla/pdf.js) and [pdf-lib](https://github.com/cantoo-scribe/pdf-lib) | Reading and editing PDFs | Apache-2.0, MIT |
| [SheetJS](https://sheetjs.com) | Spreadsheets | Apache-2.0 |
| [libarchive.js](https://github.com/nika-begiashvili/libarchivejs) and [zip.js](https://github.com/gildas-lormeau/zip.js) | Archives | MIT, BSD-3-Clause |
| [woff2-encoder](https://www.npmjs.com/package/woff2-encoder) | Fonts | MIT |
| Inter, JetBrains Mono, Noto, Source Serif | Type | OFL-1.1 |

## Tests

The tests drive an installed copy of Chrome. `sh test/all.sh` runs everything and rewrites `PROOF.md`.

## License

GPL-3.0-or-later, because FFmpeg and pandoc are GPL. See [`LICENSE`](LICENSE).
