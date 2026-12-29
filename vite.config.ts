import { defineConfig, type Plugin } from 'vite'

// Shared memory, which the multi-core video engine needs, is only allowed with these headers.
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }

const policy = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self'", "img-src 'self' blob: data:", "media-src 'self' blob:",
  "font-src 'self' blob:", "connect-src 'self' blob:", "worker-src 'self' blob:", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ')

/** The policy goes in the page itself so it holds on any host. The dev server needs inline scripts, so it is left out there. */
const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
}

export default defineConfig({
  base: './',
  plugins: [contentPolicy],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  worker: { format: 'es' },
  build: {
    // For phones that never update their web view. On anything older theme-init.js asks for an update.
    target: 'chrome98', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0,
    // Both video engines share a file name. The multi-core one gets its own, so the Android build can leave it out.
    rolldownOptions: { output: { assetFileNames: (a) => `assets/${a.originalFileNames.some((f) => f.includes('core-mt')) ? 'multicore' : '[name]'}-[hash][extname]` } },
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/core', '@ffmpeg/core-mt', '@myriaddreamin/typst-ts-web-compiler', 'pandoc-wasm'],
    include: ['woff2-encoder', '@imagemagick/magick-wasm', 'xlsx', 'xlsx/dist/cpexcel.full.mjs', 'yaml', 'smol-toml', 'fast-xml-parser', 'fflate', '@bjorn3/browser_wasi_shim', 'pdfjs-dist/legacy/build/pdf.mjs', '@cantoo/pdf-lib', 'libarchive.js'],
  },
  server: { headers },
  preview: { headers },
})
