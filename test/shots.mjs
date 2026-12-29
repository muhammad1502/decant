// Takes a picture of every screen at every size: node test/shots.mjs [folder]. Build first.
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
const out = (process.argv[2] ?? 'test/out/shots') + '/'
mkdirSync(out, { recursive: true })
const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'chrome' })
const F = 'test/out/fixtures/'
const photo = Buffer.from(await (await browser.newPage()).evaluate(async () => {
  const c = Object.assign(document.createElement('canvas'), { width: 1600, height: 1200 }), x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, 0, 1200); g.addColorStop(0, '#a9c6d0'); g.addColorStop(1, '#fddf93'); x.fillStyle = g; x.fillRect(0, 0, 1600, 1200)
  for (const [color, y, r] of [['#caaad5', 1100, 520], ['#86e2cb', 1350, 640], ['#0a7a67', 1700, 800]]) for (let i = -1; i < 4; i++) { x.fillStyle = color; x.beginPath(); x.arc(i * 600 + r / 3, y, r, 0, 7); x.fill() }
  return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95))).arrayBuffer())]
}))
const file = (name) => ({ name, mimeType: 'image/jpeg', buffer: photo })
const sizes = { phone: { width: 402, height: 874 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1440, height: 900 } }
await Promise.all(Object.entries(sizes).flatMap(([size, viewport]) => ['light', 'dark'].map(async (colorScheme) => {
  if (colorScheme === 'dark' && size === 'tablet') return
  const page = await (await browser.newContext({ viewport, colorScheme, hasTouch: size === 'phone' })).newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror', (e) => console.log(size, 'ERROR', e.message))
  page.on('console', (m) => m.type() === 'error' && console.log(size, 'console', m.text()))
  const phone = size === 'phone'
  const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: `${out}${size}-${colorScheme}-${name}.png` }) }
  const add = (...f) => page.setInputFiles('input[type=file]', f.map((x) => (typeof x === 'string' ? { name: x.split('/').pop(), mimeType: '', buffer: readFileSync(x) } : x)))
  const go = (hash) => page.evaluate((h) => { location.hash = h }, hash)
  const main = () => page.locator('.foot .button').last()
  await page.goto(url)
  await shot('01-start')
  await add(file('holiday.jpg')); await page.locator('.chip', { hasText: 'PNG' }).click(); await shot('02-one')
  await page.locator('.chip', { hasText: 'All' }).click(); await shot('03-picker'); await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  await page.locator('.chip', { hasText: /WEBP/ }).click()
  if (phone) { await page.getByRole('button', { name: 'Options' }).click(); await page.waitForTimeout(700); await shot('04-options') }
  await page.getByRole('button', { name: 'Show all settings' }).click(); await page.waitForTimeout(700); await shot('05-all')
  if (phone) { await page.getByRole('button', { name: 'Done', exact: true }).click(); await page.waitForTimeout(500) }
  await main().click(); await page.waitForSelector('[data-phase=done]'); await shot('06-done')
  await page.getByRole('button', { name: 'Clear' }).click(); await shot('07-cleared')
  await add(file('holiday.jpg'), file('beach.jpg'), F + 'png.png', F + 'mp4.mp4', { name: 'backup.xyz', mimeType: 'x/y', buffer: photo }); await shot('08-many')
  await page.locator('.file-main').nth(1).click(); await shot('09-file')
  if (phone) await page.getByRole('button', { name: 'Remove from list' }).click(); else await page.locator('.plain-back').click()
  await page.waitForTimeout(400)
  await page.locator('.files-clear').click()
  await add(file('holiday.jpg'), file('beach.jpg'), F + 'png.png'); await page.locator('.chip', { hasText: 'PDF' }).click(); await page.locator('.join input').check(); await shot('10-join')
  await page.locator('.files-clear').click()
  await add({ name: 'broken.heic', mimeType: 'image/heic', buffer: Buffer.from('nothing here') }); await main().click(); await page.waitForSelector('[data-phase=failed]'); await shot('11-failed')
  await go('clean'); await shot('20-clean')
  await add('test/out/clean/meta.jpg'); await page.waitForTimeout(400); await shot('21-found')
  await page.getByRole('radio', { name: 'Choose' }).click(); await shot('22-choose')
  if (phone) { await page.getByRole('button', { name: 'Done', exact: true }).click(); await page.waitForTimeout(400) }
  await page.getByRole('radio', { name: 'Everything' }).click(); await main().click(); await page.waitForSelector('[data-phase=done]'); await shot('23-cleaned')
  await go('settings'); await shot('30-settings')
  await go('formats'); await shot('31-formats')
})))
await browser.close(); process.exit(0)
