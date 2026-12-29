// One conversion with each converter on a hosted copy: node test/live.mjs https://address
import { chromium } from 'playwright-core'
const url = process.argv[2], browser = await chromium.launch({ channel: 'chrome' })
const row = await Promise.all([['png.png', 'WEBP'], ['tiff.tif', 'JPG'], ['docx.docx', 'PDF'], ['avi.avi', 'MP4'], ['mp4.mp4', 'MP3'], ['zip.zip', '7Z'], ['csv.csv', 'XLSX']].map(async ([file, to]) => {
  const page = await (await browser.newContext({ viewport: { width: 402, height: 874 } })).newPage(), problems = [], engines = new Set()
  page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.context().on('response', (r) => /\.wasm/.test(r.url()) && engines.add(`${r.url().split('/').pop()} ${r.status()}`))
  try {
    await page.goto(url); await page.waitForSelector('h1')
    const isolated = await page.evaluate(() => crossOriginIsolated)
    await page.setInputFiles('input[type=file]', 'test/out/fixtures/' + file); await page.waitForTimeout(500)
    const chip = page.locator('.chip', { hasText: to })
    if (await chip.count()) await chip.first().click(); else { await page.getByRole('button', { name: /^All \d+/ }).click(); await page.getByPlaceholder('Search formats').fill(to); await page.keyboard.press('Enter'); await page.waitForTimeout(500) }
    await page.locator('.foot .button').last().click()
    await page.waitForSelector('main[data-phase=done], main[data-phase=failed]', { timeout: 80000 })
    const good = await page.locator('main').getAttribute('data-phase') === 'done' && isolated && !problems.length
    return [good, `${file} to ${to}`, (await page.locator('.work-scroll').textContent()).slice(0, 120), [...engines].join(', '), problems.join(' | ')]
  } catch (e) { return [false, `${file} to ${to}`, e.message.slice(0, 200), problems.join(' | ')] }
}))
for (const [good, ...more] of row) console.log(good ? 'ok  ' : 'FAIL', ...more)
await browser.close(); process.exit(row.every((r) => r[0]) ? 0 : 1)
