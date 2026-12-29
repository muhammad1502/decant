// Times the production build: node test/speed.mjs. Close other heavy programs first.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
let sent = 0
page.on('response', async (r) => { sent += Number(r.headers()['content-length'] ?? 0) || (await r.body().catch(() => '')).length })
await page.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' })
const paint = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0].startTime)
const load = sent
const photo = Buffer.from(await page.evaluate(async () => {
  const c = Object.assign(document.createElement('canvas'), { width: 4000, height: 3000 }), x = c.getContext('2d')
  for (let i = 0; i < 6000; i++) { x.fillStyle = `hsl(${(i * 37) % 360} 60% ${30 + (i % 50)}%)`; x.beginPath(); x.arc((i * 997) % 4000, (i * 613) % 3000, 20 + (i % 90), 0, 7); x.fill() }
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92))
  return [...new Uint8Array(await b.arrayBuffer())]
}))
const run = async (files, label) => {
  await page.reload(); await page.waitForSelector('h1')
  const times = []
  for (let i = 0; i < 3; i++) {
    await page.locator('input[type=file]').evaluate((e) => { e.value = '' })
    await page.setInputFiles('input[type=file]', files); await page.waitForTimeout(1500)
    const t = await page.evaluate(async () => { const t = performance.now(); [...document.querySelectorAll('.app > .side .foot .button')].at(-1).click(); await new Promise((ok) => { const f = () => (document.querySelector('main').dataset.phase === 'done' ? ok() : requestAnimationFrame(f)); f() }); return performance.now() - t })
    if (t < 5) throw new Error(label + ' did not run')
    times.push(Math.round(t))
  }
  return { label, first: times[0], next: Math.min(...times.slice(1)) }
}
const rows = [await run({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: photo }, '12 megapixel JPEG to PNG'), await run('test/out/fixtures/rich-md.md', 'One-page Markdown to PDF'), await run('test/out/fixtures/docx.docx', 'Word to PDF'), await run('test/out/fixtures/rich-mp4.mp4', '3 second MP4 to WebM'), await run('test/out/fixtures/rich-mp3.mp3', '3 second MP3 to M4A')]
mkdirSync('test/out', { recursive: true })
writeFileSync('test/out/speed.json', JSON.stringify({ paint: Math.round(paint), load, rows }))
console.log({ paint, load }, rows)
await browser.close(); process.exit(0)
