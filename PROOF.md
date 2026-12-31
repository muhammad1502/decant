# Was 100x reached?

**Only for conversions.** Decant passes 240x as many conversions as plainframe offers. Formats and settings grew far less than 100x, and "100x more premium" is an opinion that no test can prove.

The baseline is [plainframe](https://github.com/muhammad1502/plainframe), an earlier project with a different main job: it removes metadata and only converts between picture formats along the way. A comparison with a dedicated converter would give much smaller numbers.

This page is written by `test/proof.mjs` from saved test results. To check it, run `sh test/all.sh`.

## Compared with plainframe

| | plainframe | Decant | Ratio | 100x? |
|---|---|---|---|---|
| Conversions that passed a test | 36 | 8,671 | 240x | Yes |
| Formats it can open | 9 | 172 | 19x | **No** |
| Formats it can save | 4 | 166 | 41x | **No** |
| Different settings | 12 | 114 | 9.5x | **No** |
| Quality, polish and feel | | | Not measurable | **Not proven** |

The conversion count multiplies formats by formats, so it grows much faster than the number of formats. 166 saved formats is the plainer measure of what was added.

## Conversions

- Offered: 9,557
- Run in Chrome with a real file: 8,671
- Passed: 8,671
- Failed: 0
- Never run: 886. 806 of them start from a format with no sample file: HEIC, GIMP, Adobe DNG, Canon CR2, Canon CR3, Nikon NEF, Sony ARW, Fujifilm RAF, Olympus ORF, Panasonic RW2, Pentax PEF, Samsung SRW, DICOM scan, Apple Numbers, AMR voice, RAR, ISO disc image, Windows cabinet. The other 80 take subtitles out of a video; only MKV had a sample with subtitles in it.

Passing means the file was made, is not empty, and starts with the right signature for its format. Text formats must also still contain words from the original. It does not mean every result was compared by eye, and the samples are small and simple. A complicated Word document or spreadsheet will lose some of its layout.

154 formats were read. Many of those samples were written by Decant itself, so files from other programs may contain things these tests never met.

## Settings

- Different settings: 114. One conversion shows between 0 and 34 of them.
- Tested: 113 different settings, in 915 places across 61 conversions, with 1,745 values tried
- Errors: 0
- Shown to change the result in at least one conversion: 112 of 113
- Tested here with no visible change: openWith. (`openWith` is the password for a locked archive. The interface tests cover it.)
- Not tested: track

## File size

- Held to an exact limit: 36 of 36 tries came out under it, from a 12 megapixel picture, a PDF of scans, a report with a picture, 8 seconds of 720p film and 30 seconds of sound.
- "Small" was smaller than "Normal", and "Tiny" smaller again, in 21 of 21 kinds of conversion.
- A PDF of only words can't be made much smaller. When a limit can't be met, the app says so and names the smallest size it reached.
- The samples were made by the test itself. Real photos and films pack differently.

## Clean

- Checks passed: 33 of 33. Samples with location, camera, dates, names, AI settings and Content Credentials added are cleaned in Chrome, then read again to see that nothing is left.
- A cleaned JPEG holds the same picture data byte for byte, and a cleaned MP4 the same video data.
- Pictures drawn again: AVIF, TIFF, BMP and ICO in these checks, and one 12 megapixel HEIC by hand. That HEIC was a plain test picture, not a photo from a phone.
- The same code reads the file before and after, so a kind of detail it doesn't know would not be reported either.
- Watermarks in the pixels, such as Google SynthID, stay. "Change the fingerprint" was checked for its looks and size, not against any service that matches pictures.

## Interface

- Checks passed: 979 of 979, on the production build. They cover both themes, phones from 320 pixels wide, a tablet and a desktop, sideways scrolling, text size, cut words, downloads, errors, stopping, touch, and working offline.
- Accessibility: axe reported 0 pages with problems out of 103. No screen reader user has tried it.
- Requests to other servers during the tests: none. The tests run a local copy. The hosted one also contacts Cloudflare's visit counter, and test/counter.mjs checks what it sends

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

First page: 165 KB before compression, drawn after 292 ms from a local server.

| Conversion | First time | After that |
|---|---|---|
| 12 megapixel JPEG to PNG | 0.3 s | 0.2 s |
| One-page Markdown to PDF | 0.6 s | 0.0 s |
| Word to PDF | 0.5 s | 0.1 s |
| 3 second MP4 to WebM | 0.2 s | 0.1 s |
| 3 second MP3 to M4A | 0.1 s | 0.0 s |

These were not compared with another app. On a real connection the first use also downloads the converter, which is 16 to 91 MB before compression.

## Not tested at all

- Real phones, and Safari itself. The totals here are from desktop Chrome. The Back, everyday and movement checks also pass in Firefox and in WebKit, the engine of Safari.
- Files near the 2 GB limit, and long videos
- Whether anyone finds it easier, faster or nicer than another converter
