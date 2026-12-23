// One-off checks in real Chrome: node test/try.mjs "<expression using go(), sample()>"
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const server = await createServer({ server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
await page.route('**/samples/*', (r) => r.fulfill({ body: readFileSync('test/out/fixtures/' + r.request().url().split('/').pop()), contentType: 'application/octet-stream' }))
page.on('console', (m) => { if (process.env.LOG) console.log(m.text().slice(0, 400)) })
await page.goto(server.resolvedUrls.local[0] + 'test/harness.html')
await page.waitForFunction(() => 'go' in window)
await page.evaluate(() => { window.sample = async (n) => new Uint8Array(await (await fetch('/samples/' + n)).arrayBuffer()); window.words = (b) => new TextDecoder().decode(b) })
for (const code of process.argv.slice(2)) console.log(await page.evaluate(async (c) => { try { return await (0, eval)(`(async () => { ${c} })()`) } catch (e) { return 'ERROR ' + (e?.message ?? e) } }, code))
await browser.close(); await server.close(); process.exit(0)
