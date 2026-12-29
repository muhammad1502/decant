// What the visit counter on the hosted copy sends, while a file is converted: node test/counter.mjs https://address
// The app's own counts are caught before they leave, so a test never spoils the totals. Add --real to let them through once.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const url = process.argv[2], browser = await chromium.launch({ channel: 'chrome', args: ['--disable-blink-features=AutomationControlled'] }), page = await browser.newPage(), sent = [], problems = [], elsewhere = new Set()
page.on('console', (m) => m.type() === 'error' && problems.push(m.text())); page.on('pageerror', (e) => problems.push(e.message))
page.on('response', async (r) => { const at = new URL(r.url()); if (at.protocol === 'https:' && at.origin !== new URL(url).origin) { elsewhere.add(at.host); if (r.request().method() === 'POST') sent.push([r.status(), r.request().postData()]) } })
const counts = []
await page.context().route('**/count', async (r) => { counts.push(...JSON.parse(r.request().postData())); if (process.argv[3] === '--real') { const a = await r.fetch(); console.log('count', a.status()); return r.fulfill({ response: a }) } return r.fulfill({ status: 204 }) })
await page.goto(url); await page.waitForSelector('h1')
await page.setInputFiles('input[type=file]', { name: 'secret-name.png', mimeType: 'image/png', buffer: readFileSync('test/out/fixtures/png.png') })
await page.locator('.chip', { hasText: 'WEBP' }).first().click(); await page.locator('.foot .button').last().click()
await page.waitForSelector('main[data-phase=done]', { timeout: 60000 })
await page.goto(url + '#settings'); await page.waitForTimeout(500)
const text = await page.locator('main').textContent()
await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })) })
await page.waitForTimeout(2000)
const cookies = await page.context().cookies()
for (const [status, body] of sent) console.log(status, body)
console.log(counts.map((c) => c.join(' ')).join('\n'))
const checks = {
  'the conversion was counted': counts.some(([n, d, a]) => n === 'convert' && d === 'png>webp' && a > 0), 'the visit was counted once': counts.filter(([n]) => n === 'person').length === 1, 'no count holds a name': !JSON.stringify(counts).includes('secret'),
  'a visit was counted': sent.some(([s]) => s >= 200 && s < 300), 'no file name was sent': sent.every(([, b]) => !b?.includes('secret-name')), 'no cookies': !cookies.length,
  'only the counter was contacted': [...elsewhere].every((h) => /^(static\.)?cloudflareinsights\.com$/.test(h)), 'settings say so': /Usage counts/.test(text) && !/No tracking/.test(text), 'no errors': !problems.length,
}
for (const [name, ok] of Object.entries(checks)) console.log(ok ? 'ok  ' : 'FAIL', name)
if (problems.length) console.log(problems.join('\n'))
await browser.close(); process.exit(Object.values(checks).every(Boolean) ? 0 : 1)
