// These libraries load files by path at run time, so the files are copied next to the app.
import { cpSync, mkdirSync } from 'node:fs'

for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true })
mkdirSync('public/libarchive', { recursive: true })
for (const f of ['worker-bundle.js', 'libarchive.wasm']) cpSync(`node_modules/libarchive.js/dist/${f}`, `public/libarchive/${f}`)
