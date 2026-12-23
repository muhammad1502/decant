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
- Shown to change the result in at least one conversion: 111 of 113
- Tested here with no visible change: keepProfile, openWith. (`openWith` is the password for a locked archive. The interface tests cover it.)
- Not tested: track

## File size

- Held to an exact limit: 36 of 36 tries came out under it, from a 12 megapixel picture, a PDF of scans, a report with a picture, 8 seconds of 720p film and 30 seconds of sound.
- "Small" was smaller than "Normal", and "Tiny" smaller again, in 21 of 21 kinds of conversion.
- A PDF of only words can't be made much smaller. When a limit can't be met, the app says so and names the smallest size it reached.
- The samples were made by the test itself. Real photos and films pack differently.

## Interface

- Checks passed: 215 of 215, on the production build. They cover both themes, widths from 320 to 1920 pixels, sideways scrolling, text size, one-line buttons, focus, all nine transitions, downloads, errors, stopping, and working offline.
- Accessibility: axe reported 0 pages with problems out of 12. No screen reader user has tried it.
- Frames: hero 60 fps, converting 59 fps. Measured on a 4-core cloud computer with no graphics card.
- Requests to other servers during the tests: none

## Speed

First page: 404 KB before compression, drawn after 153 ms from a local server.

| Conversion | First time | After that |
|---|---|---|
| 12 megapixel JPEG to PNG | 0.5 s | 0.3 s |
| One-page Markdown to PDF | 1.4 s | 0.1 s |
| Word to PDF | 0.5 s | 0.1 s |
| 3 second MP4 to WebM | 0.6 s | 0.1 s |
| 3 second MP3 to M4A | 0.1 s | 0.0 s |

These were not compared with another app. On a real connection the first use also downloads the converter, which is 16 to 91 MB before compression.

## Not tested at all

- Safari, Firefox, and real phones. Everything here ran in desktop Chrome.
- Files near the 2 GB limit, and long videos
- Whether anyone finds it easier, faster or nicer than another converter
