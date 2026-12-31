// The app on an older Chrome, as on phones that never update theirs: node test/old.mjs <path to chrome> [folder for pictures]. Build first.
// Builds to try: https://commondatastorage.googleapis.com/chromium-browser-snapshots/index.html?prefix=Linux_x64/
import { chromium } from 'playwright-core'
import { preview } from 'vite'
const [, , executablePath, shots] = process.argv
const server = await preview({ build: { outDir: process.env.DIST ?? 'dist' }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] })
const version = browser.version().split('.')[0]
let good = 0, all = 0
const check = (name, ok, detail = '') => { all++; if (ok) good++; else console.log(`FAIL ${version} ${name}`, detail) }
const problems = []
// Chrome 100 and older put a touch in the wrong place when they imitate a phone.
const context = await browser.newContext({ viewport: { width: +(process.env.WIDTH ?? 360), height: +(process.env.HEIGHT ?? 740) }, deviceScaleFactor: 2, hasTouch: true, isMobile: version > 100 })
const page = await context.newPage()
page.on('pageerror', (e) => problems.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
await page.addInitScript(() => { window.DecantAndroid = { create: (n) => n, write: () => true, finish: () => true, open() {}, feel() {}, bars() {}, back() {}, awake() {}, share() {}, version: () => '1', received: () => '{"files":[]}' } })
const cdp = await context.newCDPSession(page)
const there = (f, arg, ms = 20000) => page.waitForFunction(f, arg, { timeout: ms, polling: 100 })
/** Presses with a real touch, after making sure nothing lies on top. The library's own tap does not run on old versions. */
const tap = async (sel, text = '') => {
  const spot = await (await there(([s, t]) => {
    const e = [...document.querySelectorAll(s)].filter((x) => x.textContent.includes(t) && x.getClientRects().length).pop()
    if (!e) return
    e.scrollIntoView({ block: 'center', behavior: 'instant' })
    const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2, h = document.elementFromPoint(x, y)
    return h && (e.contains(h) || h.contains(e)) && { x, y }
  }, [sel, text], 8000)).jsonValue()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [spot] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(700)
}
let n = 0
const look = async (name) => {
  await page.waitForTimeout(500)
  if (shots) await page.screenshot({ path: `${shots}/${version}-${++n}.png` })
  const bad = await page.evaluate(() => {
    const out = [], top = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document
    if (document.documentElement.scrollWidth > innerWidth) out.push('scrolls sideways')
    // Cards beside each other must not touch, and no word may leave its card.
    for (const group of ['.chips .chip', '.tab-bar a', '.foot .button']) {
      const b = [...document.querySelectorAll(group)].map((e) => [e, e.getBoundingClientRect()])
      for (const [e, r] of b) {
        if (e.scrollWidth > e.clientWidth + 1) out.push(`${group} cut: ${e.textContent}`)
        if (b.some(([o, q]) => o !== e && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1)) out.push(`${group} overlap: ${e.textContent}`)
      }
    }
    const tabs = document.querySelector('.tab-bar')
    if (tabs && (tabs.getBoundingClientRect().bottom > innerHeight + 1 || /, 0\)|transparent/.test(getComputedStyle(tabs).backgroundColor))) out.push('tab bar cut or see-through')
    return out
  })
  check(`${name}: nothing overlaps or is cut`, !bad.length, bad.join('; '))
}
const put = async (file) => { await page.setInputFiles('input[type=file]', 'test/out/fixtures/' + file); await page.waitForTimeout(1000) }
const back = async () => { await page.evaluate(() => decantBack.go()); await page.waitForTimeout(700) }
await page.goto(url)
if (version < 98) {
  await page.waitForTimeout(1000)
  check('says what to update', await page.evaluate(() => !document.getElementById('old').hidden && getComputedStyle(document.getElementById('root')).display === 'none'))
  if (shots) await page.screenshot({ path: `${shots}/${version}-1.png` })
} else try {
  await there(() => document.querySelector('.tab-bar'))
  await look('convert')
  for (const name of ['Clean', 'Settings']) { await tap('.tab-bar a', name); check(`${name} opens`, await page.evaluate((t) => document.querySelector('.tab-bar [aria-current]').textContent === t, name)); await look(name) }
  await tap('.tab-bar a', 'Convert'); await put('png.png'); await look('a file')
  await tap('.chip', 'All'); await look('all formats'); await back()
  await tap('.chip', 'WEBP'); await tap('.button-second', 'Options')
  await there(() => document.querySelector('.sheet .compare-before img')?.naturalWidth)
  await look('settings')
  check('both pictures are seen', await page.evaluate(() => [...document.querySelectorAll('.sheet .compare img')].every((i) => i.offsetWidth > 60 && i.offsetHeight > 60)))
  await tap('.sheet [aria-label="Show on the whole screen"]'); await look('whole screen'); await back()
  // A flick down on the handle closes the sheet.
  const top = await page.evaluate(() => document.querySelector('.sheet').getBoundingClientRect().top) + 14
  for (const [type, y] of [['touchStart', top], ...Array.from({ length: 12 }, (_, i) => ['touchMove', top + (i + 1) * 40]), ['touchEnd']]) { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 160, y }] : [] }); await page.waitForTimeout(16) }
  await page.waitForTimeout(700); check('a flick closes the sheet', await page.evaluate(() => !document.querySelector('dialog[open]')))
  // Chrome sometimes ignores a tap that comes straight after a made-up flick.
  await tap('.foot .button:last-child'); if (await page.evaluate(() => document.querySelector('[data-phase=ready]'))) await tap('.foot .button:last-child')
  await there(() => document.querySelector('[data-phase=done]')); await look('done')
  check('no errors', !problems.length, [...new Set(problems)].join(' | '))
  for (const [file, to] of [['tiff.tif', 'JPG'], ['pdf.pdf', 'JPG'], ['jpg.jpg', 'PDF'], ['svg.svg', 'PNG'], ['mp4.mp4', 'MP3'], ['csv.csv', 'XLSX'], ['json.json', 'YAML'], ['zip.zip', '7Z'], ['ttf.ttf', 'WOFF2'], ['docx.docx', 'PDF']]) {
    await page.goto(url); await there(() => document.querySelector('.tab-bar')); await put(file)
    if (await page.evaluate((t) => [...document.querySelectorAll('.chip')].some((e) => e.textContent.includes(t)), to)) await tap('.chip', to); else { await tap('.chip', 'All'); await tap('.cell-format', to) }
    await tap('.foot .button:last-child')
    const said = await (await there(() => { const m = document.querySelector('main').dataset.phase; return /done|failed/.test(m) && (m === 'done' ? 'done' : document.querySelector('.empty').textContent) }, null, 60000)).jsonValue()
    check(`${file} to ${to}`, file === 'docx.docx' && version < 137 ? /newer Android System WebView/.test(said) : said === 'done', said)
  }
} catch (e) { check('ran to the end', false, e.message.split('\n')[0]) }
console.log(`Chrome ${version}: ${good}/${all}`)
await browser.close()
await server.close()
