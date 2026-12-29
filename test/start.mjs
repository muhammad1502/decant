// How fast the page starts on a weak phone, 6 times slower than this computer with a slow 4G line: node test/start.mjs [other build folders]. Build first.
import { chromium } from 'playwright-core'
import { preview } from 'vite'
const browser = await chromium.launch({ channel: 'chrome' })
for (const outDir of ['dist', ...process.argv.slice(2)]) {
  const server = await preview({ build: { outDir }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' }), runs = []
  for (let i = 0; i < 5; i++) {
    const context = await browser.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), page = await context.newPage(), cdp = await context.newCDPSession(page)
    let bytes = 0
    await cdp.send('Network.enable'); cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8 })
    await page.addInitScript(() => { window.busy = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.busy += e.duration - 50 }).observe({ type: 'longtask', buffered: true }) })
    await page.goto(server.resolvedUrls.local[0], { waitUntil: 'load' }); await page.waitForSelector('h1'); await page.waitForTimeout(800)
    runs.push(await page.evaluate(() => [performance.getEntriesByName('first-contentful-paint')[0].startTime, window.busy]).then(([paint, busy]) => ({ paint, busy, kB: bytes / 1000 })))
    await context.close()
  }
  const middle = (k) => Math.round(runs.map((r) => r[k]).sort((a, b) => a - b)[2])
  console.log(outDir, { 'first paint ms': middle('paint'), 'blocked ms': middle('busy'), 'downloaded kB': middle('kB') })
  await server.close()
}
await browser.close(); process.exit(0)
