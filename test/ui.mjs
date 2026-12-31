// Checks the production build in real Chrome: node test/ui.mjs <looks|flows|archives|edits|clean|app|zoom|move|install|motion|grow|back|habits|offline|download>. Build first.
// ENGINE=firefox or ENGINE=webkit (Safari's engine) runs a suite there: npx playwright-core install firefox webkit
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as engines from 'playwright-core'
import { preview } from 'vite'
const only = process.argv[2]
const server = await preview({ build: { outDir: process.env.DIST ?? 'dist' }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
const url = server.resolvedUrls.local[0]
const engine = process.env.ENGINE ?? 'chromium'
const browser = await engines[engine].launch(engine === 'chromium' ? { channel: 'chrome' } : {})
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail) }); if (!ok) console.log('FAIL', name, detail) }
const files = (...n) => n.map((f) => (f.includes('/') ? f : 'test/out/fixtures/' + f))
const PHONE = { viewport: { width: 402, height: 874 }, isMobile: engine !== 'firefox', hasTouch: true }
/** Without the list of converters Decant asks nothing, as once all are saved. The download suite is `fresh`: there nothing is saved yet. */
const noList = () => { const real = window.fetch; window.fetch = (u, o) => (String(u).endsWith('offline.json') ? Promise.reject(new TypeError('No list')) : real(u, o)) }
const installedApp = () => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (q.includes('standalone') ? { matches: true } : real(q)) }
async function open({ start, fresh, at = '', from, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...options })
  if (start) await context.addInitScript(start)
  if (!fresh) await context.addInitScript(noList)
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  page.problems = []
  page.on('pageerror', (e) => page.problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') page.problems.push(m.text()) })
  page.outside = []
  context.on('request', (r) => { if (!r.url().startsWith(url) && !/^(blob|data):/.test(r.url())) page.outside.push(r.url()) })
  if (from) await page.goto(url + from)
  await page.goto(url + at)
  await page.waitForSelector('h1')
  return page
}
const again = async (page) => { await page.reload(); await page.waitForSelector('h1') }
const add = async (page, ...n) => { await page.setInputFiles('input[type=file]', files(...n)); await page.waitForTimeout(400) }
const main = (page) => page.locator('.app > .side .foot .button').last()
const phase = (page) => page.locator('main').getAttribute('data-phase')
const run = async (page) => { await main(page).click(); await page.waitForSelector('main[data-phase=done], main[data-phase=failed]', { timeout: 60000 }); await page.waitForTimeout(100) }
const save = async (page) => { const [d] = await Promise.all([page.waitForEvent('download'), main(page).click()]); return [d.suggestedFilename(), readFileSync(await d.path())] }
const chip = (page, text) => page.locator('.app > .side .chip', { hasText: text })
/** Picks a format through the full list. */
const pick = async (page, word) => {
  await page.getByRole('button', { name: /^All \d+ formats/ }).click()
  await page.getByPlaceholder('Search formats').fill(word); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
}
const showAll = (page) => page.getByRole('button', { name: 'Show all settings' }).click()
const states = (page) => page.locator('.files li').evaluateAll((l) => l.map((e) => e.dataset.status))
const names = (page) => page.locator('.file-main b').allTextContents()
const quiet = (page) => {
  check('no file or request left the device', !page.outside.length, page.outside.join(' '))
  check('no errors on the page', !page.problems.length, [...new Set(page.problems)].join(' | '))
}
const audit = async (page, name, press = 0) => {
  // A message that is just leaving is not judged by its half-faded words.
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].every((e) => /^[01]$/.test(getComputedStyle(e).opacity)))
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  check(`${name}: nothing scrolls sideways`, wide <= 0, wide)
  const found = await page.evaluate((press) => {
    const top = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body, small = new Set(), low = new Set(), cut = new Set()
    const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT)
    for (let n; (n = walk.nextNode());) {
      const e = n.parentElement
      if (!n.data.trim() || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || /SCRIPT|STYLE|OPTION/.test(e.tagName) || e.closest('svg, .visually-hidden')) continue
      const s = getComputedStyle(e)
      if (parseFloat(s.fontSize) < 14 && +s.fontWeight < 600) small.add(`${s.fontSize} ${n.data.trim().slice(0, 20)}`)
      if (e.scrollWidth > e.clientWidth + 1 && s.display !== 'inline' && s.textOverflow !== 'ellipsis' && !e.closest('pre')) cut.add(n.data.trim().slice(0, 30))
    }
    if (press) for (const e of top.querySelectorAll('button, a, select, input:not([type=file])')) { const r = (e.closest('.row, .search') ?? e).getBoundingClientRect(); if (r.width && e.checkVisibility() && Math.min(r.height, r.width) < press && !e.matches('.visually-hidden')) low.add(`${(e.ariaLabel || e.textContent).slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)}`) }
    return { small: [...small], low: [...low], cut: [...cut] }
  }, press)
  check(`${name}: no thin small text`, !found.small.length, found.small.join(', '))
  check(`${name}: no cut words`, !found.cut.length, found.cut.join(', '))
  check(`${name}: easy to press`, !found.low.length, found.low.join(', '))
  await page.evaluate(axe)
  const r = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
  check(`${name}: axe`, !r.violations.length, r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`).join('; '))
}
const touches = async (page) => {
  const c = await page.context().newCDPSession(page)
  const touch = (type, ...points) => c.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  /** A finger goes from one place to another, and stops before it lets go unless it is a flick. */
  const drag = async (x, y, dx, dy, flick = false) => { await touch('touchStart', [x, y]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [x + (dx * i) / 8, y + (dy * i) / 8]); await page.waitForTimeout(flick ? 4 : 16) } if (!flick) await page.waitForTimeout(150); await touch('touchEnd'); await page.waitForTimeout(700) }
  const pinch = async (x, y, from, to) => { await touch('touchStart', [x - from, y], [x + from, y]); for (let i = 1; i <= 10; i++) { const d = from + ((to - from) * i) / 10; await touch('touchMove', [x - d, y], [x + d, y]); await page.waitForTimeout(16) } await touch('touchEnd'); await page.waitForTimeout(600) }
  return { touch, drag, pinch }
}
/** Stands in for the Android side of the app. */
const android = () => {
  window.told = []
  const say = (name) => (...a) => { window.told.push([name, ...a].join(' ')) }
  window.DecantAndroid = { create: (n, share) => { say('create')(n, share); return `content://x/${n}` }, write: () => true, finish: (_, good) => good, open: say('open'), share: say('share'), feel: say('feel'), awake: say('awake'), back: say('back'), bars() {}, version: () => '9.9',
    received: () => { const r = window.incoming ?? '{"files":[]}'; window.incoming = undefined; return r } }
}
const last = (page, name) => page.evaluate((n) => window.told.findLast((t) => t.startsWith(n)), name)
const back = async (page) => { const r = await page.evaluate(() => decantBack.go()); await page.waitForTimeout(500); return r }
const place = (page) => page.locator('.tab-bar [aria-current]').textContent()

const suites = {
  async looks() {
    const see = async (name, options, press) => {
      const page = await open(options), phone = !!options.isMobile, step = (s, p = press) => audit(page, `${name} ${s}`, p)
      const go = async (hash) => { await page.evaluate((h) => { location.hash = h }, hash); await page.waitForTimeout(500) }
      check(`${name}: theme follows the system`, (await page.evaluate(() => document.documentElement.dataset.theme)) === (options.colorScheme ?? 'light'))
      await step('start')
      await add(page, 'jpg.jpg'); await step('one file')
      await page.getByRole('button', { name: /^All \d+/ }).click(); await page.waitForTimeout(500); await step('formats'); await page.keyboard.press('Escape'); await page.waitForTimeout(500)
      await chip(page, 'WEBP').click()
      if (phone) { await page.getByRole('button', { name: 'Options' }).click(); await page.waitForTimeout(500) }
      await showAll(page); await page.waitForSelector('.compare-before img'); await page.waitForTimeout(400); await step('settings')
      if (phone) { await page.keyboard.press('Escape'); await page.waitForTimeout(500) }
      await run(page); await page.waitForTimeout(300); await step('done')
      await page.getByRole('button', { name: 'Clear' }).click(); await page.waitForTimeout(300); await step('message')
      await add(page, 'jpg.jpg', 'png.png', 'mp4.mp4'); await step('many')
      await page.locator('.file-main').first().click(); await page.waitForTimeout(600); await step('one of many')
      await page.keyboard.press('Escape'); await page.waitForTimeout(500)
      await go('clean'); await step('Clean'); await add(page, 'test/out/clean/meta.jpg'); await step('details found')
      await page.getByRole('button', { name: /^All details/ }).click(); await page.waitForTimeout(500); await step('all details'); await page.keyboard.press('Escape'); await page.waitForTimeout(500)
      await run(page); await page.waitForTimeout(500); await step('cleaned')
      await go('settings'); await step('Settings'); await go('formats'); await step('Formats')
      check(`${name}: no errors on the page`, !page.problems.length, page.problems.join(' | '))
      await page.context().close()
    }
    await Promise.all([see('phone', PHONE, 40), see('dark phone', { ...PHONE, colorScheme: 'dark' }, 40), see('small phone', { ...PHONE, viewport: { width: 320, height: 568 } }, 40), see('tablet', { viewport: { width: 768, height: 1024 } }), see('desktop', { viewport: { width: 1440, height: 900 } }), see('dark desktop', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' })])
    const calm = await open({ ...PHONE, reducedMotion: 'reduce' })
    await add(calm, 'jpg.jpg'); await calm.getByRole('button', { name: 'Options' }).tap(); await calm.getByRole('button', { name: 'Done', exact: true }).tap()
    await run(calm); check('reduced motion still converts', (await phase(calm)) === 'done')
    const css = readFileSync('src/styles/app.css', 'utf8')
    check('no styles Chrome 98 does not know', !/:has\(|color-mix|@container|\bsvh|linear\(\d|^\s*(translate|scale|rotate):/m.test(css) && css.split('dvh').length - 1 <= css.split(/\d+vh/).length - 1)
    const html = await (await calm.request.get(url)).text()
    check('share image and description are set', /og:image" content="https:/.test(html) && /og:url" content="https:/.test(html) && /name="description"/.test(html) && (await calm.request.get(url + 'og.png')).headers()['content-type'] === 'image/png')
  },

  /** Several archives at once used to hang about one time in three. */
  async archives() {
    const page = await open()
    let hung = 0
    for (let i = 0; i < 12; i++) {
      await again(page); await add(page, 'tgz.tar.gz', 'tbz.tar.bz2', 'zip.zip', '7z.7z', 'tar.tar'); await main(page).click()
      await page.waitForSelector('main[data-phase=done]', { timeout: 10000 }).catch(() => hung++)
    }
    check('five archives at once, twelve times', !hung, `${hung} hung`); quiet(page)
  },

  async flows() {
    const page = await open()
    check('page is isolated, so video uses every core', await page.evaluate(() => crossOriginIsolated))
    await add(page, 'jpg.jpg', 'png.png', 'docx.docx')
    await chip(page, 'PDF').click()
    check('one choice sets every file', (await page.locator('.file-to').allTextContents()).every((t) => t === 'PDF'), await page.locator('.file-to').allTextContents())
    await page.getByRole('switch', { name: 'Put all in one PDF' }).check()
    const order = await names(page)
    await page.locator('.grip').first().focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200)
    check('arrow keys move a page', (await names(page))[1] === order[0], await names(page))
    const from = await page.locator('.grip').nth(2).boundingBox()
    await page.mouse.move(from.x + 10, from.y + 30); await page.mouse.down(); await page.mouse.move(from.x + 10, from.y - 60, { steps: 8 }); await page.mouse.move(from.x + 10, from.y - 130, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(200)
    check('so does dragging', (await names(page))[0] === order[2], await names(page))
    await run(page); await page.waitForFunction(() => /^\S+ [KM]?B$/.test(document.querySelector('.result h2')?.textContent ?? ''), null, { timeout: 15000 })
    const [name, pdf] = await save(page)
    check('joined PDF downloads', name === 'Joined.pdf' && pdf.subarray(0, 4).toString() === '%PDF' && pdf.length > 5000, `${name} ${pdf.length}`)

    await again(page); await add(page, 'jpg.jpg', 'png.png', 'mp4.mp4', 'xlsx.xlsx', 'mp3.mp3', 'zip.zip', 'ttf.ttf')
    check('files with nothing in common say so', await page.getByText('can’t share one format').isVisible() && await page.locator('.chip').count() === 0)
    await page.locator('.file-main').nth(2).click(); await pick(page, 'webm')
    check('one file gets its own format', (await page.locator('.file-to').nth(2).textContent()) === 'WEBM')
    await page.getByRole('button', { name: 'All files' }).click()
    await run(page)
    check('one file of each kind converts together', (await states(page)).every((s) => s === 'done'), await states(page))
    const [zip, bytes] = await save(page); check('several files download as one ZIP', bytes.subarray(0, 2).toString() === 'PK' && zip === 'Decant.zip', zip)
    await page.locator('.file-main', { hasText: 'mp4.webm' }).click()
    await page.waitForFunction(() => document.querySelector('.side video')?.readyState >= 2, null, { timeout: 8000 }); check('a converted video plays', true)
    const all = await names(page)
    await page.getByRole('button', { name: 'Remove from list' }).click(); await page.locator('.toast button').click(); await page.waitForTimeout(200)
    check('undo puts one file back in its place', (await names(page)).join() === all.join(), await names(page))
    await page.getByRole('button', { name: 'Clear' }).click(); check('Clear goes back to the start', (await phase(page)) === 'start')
    await page.locator('.toast button').click(); check('and undo brings the finished files back', (await states(page)).length === 7 && (await phase(page)) === 'done')

    // Jobs people come for.
    await again(page)
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'WAV to MP3' }).click()])
    await chooser.setFiles(files('wav.wav')); await page.waitForTimeout(400)
    check('a quick start picks the format', (await chip(page, 'MP3').getAttribute('aria-pressed')) === 'true')
    await run(page); check('and converts', (await phase(page)) === 'done')

    // Its own addresses.
    await page.evaluate(() => { location.hash = 'clean' }); await page.waitForTimeout(200)
    check('Clean has its own title and files', /clean/.test(await page.title()) && (await phase(page)) === 'start')
    await page.goBack(); await page.waitForTimeout(200); check('Back leads to Convert as it was left', (await phase(page)) === 'done')

    // Settings.
    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('radio', { name: 'Dark' }).click(); await again(page)
    check('Dark is kept', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark')
    check('the bar of the browser gets the color of the page', await page.evaluate(() => { const c = document.createElement('i'); c.style.color = document.querySelector('meta[name=theme-color]').content; return c.style.color === getComputedStyle(document.body).backgroundColor }))
    await page.getByRole('radio', { name: 'Match device' }).click(); check('and Match device goes back', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light')
    await page.locator('a, button', { hasText: 'All formats' }).click(); await page.getByPlaceholder(/^Search/).fill('heic'); await page.waitForTimeout(400)
    check('search finds a format', /HEIC/.test(await page.locator('.page').textContent()) && (await page.locator('.cell-format, .page .cell').count()) <= 3)
    await page.getByPlaceholder(/^Search/).fill('avif'); await page.locator('.heart').first().click(); await again(page)
    await page.evaluate(() => { location.hash = 'convert' }); await add(page, 'jpg.jpg')
    check('a favorite is offered first', await chip(page, 'AVIF').isVisible(), await page.locator('.chip').allTextContents())
    quiet(page)
  },

  async edits() {
    const [a, b, c] = await Promise.all([open(), open(), open()])
    const settings = async (page) => {
      await add(page, 'png.png', 'jpg.jpg'); await chip(page, 'WEBP').click()
      await page.locator('.file-main').first().click()
      const slider = page.locator('.side .row-range input').first(), size = () => page.locator('.preview-size').textContent()
      await slider.focus(); await page.keyboard.press('ArrowLeft')
      await page.waitForSelector('.side .compare img'); await page.waitForFunction(() => document.querySelector('.side .preview')?.getAttribute('aria-busy') === 'false'); const first = await size()
      await page.keyboard.press('Home')
      await page.waitForFunction((t) => document.querySelector('.preview-size').textContent !== t && document.querySelector('.side .preview').getAttribute('aria-busy') === 'false', first)
      check('preview shows the real new size', (await size()) !== first, `${first} / ${await size()}`)
      await page.getByRole('button', { name: 'Use these options for all files' }).click()
      check('settings copy to the other files', /2 files/.test(await page.locator('.toast').textContent()), await page.locator('.toast').textContent())
      const q = await slider.inputValue(); await page.locator('.file-main').nth(1).click(); check('and are there', (await slider.inputValue()) === q)
      await page.getByRole('button', { name: 'Reset settings' }).click(); check('reset restores the defaults', (await slider.inputValue()) !== q && !(await page.getByRole('button', { name: 'Reset settings' }).count()))

      // A size chosen for all is the size that comes out.
      await again(page); await add(page, 'rich-png.png', 'rich-jpg.jpg'); await chip(page, 'PDF').click()
      await page.getByRole('radio', { name: 'Exact' }).click(); await page.getByRole('radio', { name: 'KB' }).click(); await page.locator('.row-size input.field, .side input.field').first().fill('7')
      await run(page)
      const sizes = await page.locator('.file .cell-text small').allTextContents()
      check('every file meets the size chosen for all', sizes.length === 2 && sizes.every((t) => parseFloat(t) <= 7 && / KB|^\d+ B/.test(t)), sizes)
      await again(page); await add(page, 'mp3.mp3'); check('no size choice where it would do nothing', !(await page.getByRole('radio', { name: 'Exact' }).count()))
      await chip(page, 'M4A').click(); await page.getByRole('radio', { name: 'Exact' }).click(); await page.getByRole('button', { name: '50%' }).click()
      const field = page.locator('.side input.field').first(); check('quick picks measure against the original', Math.abs(Number(await field.inputValue()) - 12.9) < 0.6, await field.inputValue())
      await chip(page, 'OGG').click(); check('and the size survives a change of format', await field.isVisible() && await page.getByRole('radio', { name: 'KB' }).isChecked())
      quiet(page)
    }
    const locks = async (page) => {
      await add(page, 'zip.zip'); await pick(page, 'zip')
      const word = async (label, text) => { if (!(await page.getByLabel(label).count())) await showAll(page); await page.getByLabel(label).fill(text) }
      await word(/Lock with password/, 'test-only'); await run(page)
      const [, locked] = await save(page); writeFileSync('test/out/locked.zip', locked)
      check('locked ZIP hides its contents', !locked.includes('Decant sample'))
      const outcomes = []
      for (const w of ['', 'wrong', 'test-only']) { await again(page); await add(page, 'test/out/locked.zip'); await word(/To open/, w); await run(page); outcomes.push(await phase(page)) }
      check('only the right password opens it', outcomes.join() === 'failed,failed,done', outcomes)
      quiet(page)
    }
    const trouble = async (page) => {
      writeFileSync('test/out/broken.png', 'not a picture'); writeFileSync('test/out/old.doc', 'x'); writeFileSync('test/out/empty.jpg', '')
      await add(page, 'test/out/broken.png', 'test/out/old.doc', 'test/out/empty.jpg')
      check('an unreadable format is refused in words', /\.doc\b/.test(await page.locator('.problem').textContent()), await page.locator('.problem').textContent())
      await page.getByRole('button', { name: 'Close this message' }).click(); check('and the message can be closed', !(await page.locator('.problem').count()))
      await run(page)
      const errors = await page.locator('small.bad').allTextContents()
      check('broken files say so in plain words', errors.length === 2 && !errors.some((e) => / @ |undefined|\.c\//.test(e)), errors)
      check('a retry is offered', await page.getByRole('button', { name: 'Try again' }).isVisible() && await page.getByRole('button', { name: /^Retry/ }).count() === 2)
      await page.getByRole('button', { name: 'Change and convert again' }).click(); check('and another format can be tried', (await phase(page)) === 'ready')
      // The sample can finish in a tenth of a second, so Stop is pressed from inside the page.
      await again(page); await add(page, 'rich-mp4.mp4'); await pick(page, 'webm'); await showAll(page).catch(() => {})
      await page.evaluate(async () => { const b = () => [...document.querySelectorAll('.app > .side .foot .button')].at(-1); b().click(); await new Promise((r) => setTimeout(r, 30)); b().click() }); await page.waitForTimeout(150)
      check('stop returns to ready', (await phase(page)) === 'ready', await phase(page))
      await run(page); check('and it converts after a stop', (await phase(page)) === 'done')
      await add(page, 'jpg.jpg'); await page.evaluate(async () => { const d = new DataTransfer(); d.items.add(new File([await (await fetch('icon-192.png').catch(() => fetch('favicon.svg'))).arrayBuffer()], 'dropped.png', { type: 'image/png' })); const e = (t) => dispatchEvent(new DragEvent(t, { dataTransfer: d, bubbles: true, cancelable: true })); e('dragenter'); e('drop') }); await page.waitForTimeout(300)
      check('dropped files are added', (await names(page)).includes('dropped.png'), await names(page)); quiet(page)
    }
    await Promise.all([settings(a), locks(b), trouble(c)])
  },

  // The five movements: where things stand, what has the focus, and that reduced motion stops them.
  async motion() {
    const box = (page, s) => page.evaluate((s) => { const r = [...document.querySelectorAll(s)].at(-1)?.getBoundingClientRect(); return r && [r.left, r.top, r.width, r.height].map(Math.round).join() }, s)
    const slow = () => { const real = window.Worker; window.Worker = class extends real { postMessage(...a) { setTimeout(() => super.postMessage(...a), 700) } }; const read = Blob.prototype.arrayBuffer; Blob.prototype.arrayBuffer = async function () { await new Promise((r) => setTimeout(r, 500)); return read.call(this) } }
    for (const [name, options, at] of [['phone', PHONE, ''], ['small phone', { ...PHONE, viewport: { width: 320, height: 640 } }, ''], ['phone, clean', PHONE, '#clean'], ['computer', {}, ''], ['tablet', { viewport: { width: 768, height: 1024 } }, '']]) {
      const page = await open({ ...options, at, start: slow }), foot = '.app > .side .foot '
      await add(page, at ? 'test/out/clean/meta.jpg' : 'jpg.jpg'); if (!at) await chip(page, 'WEBP').click(); await page.waitForTimeout(2500)
      const ready = await box(page, foot + '.button'), top = await box(page, '.app > .side .foot')
      await main(page).focus(); await page.keyboard.press('Enter'); await page.locator('.progress').waitFor(); await page.waitForTimeout(200)
      check(`${name}: the progress stands where the button was`, (await box(page, '.progress')) === ready, `${ready} ${await box(page, '.progress')}`)
      if (options.isMobile) check(`${name}: the footer keeps its height`, Math.abs(+(await box(page, '.app > .side .foot')).split(',')[3] - +top.split(',')[3]) <= 3, `${top} ${await box(page, '.app > .side .foot')}`)
      check(`${name}: the focus goes to Stop`, (await page.evaluate(() => document.activeElement.textContent)) === 'Stop')
      check(`${name}: the progress has a value and words`, /^\d+$/.test(await page.locator('.progress').getAttribute('aria-valuenow')) && /, \d+%$/.test(await page.locator('.progress > span').first().textContent()), await page.locator('.progress').innerHTML())
      await audit(page, `${name}, converting`); await page.screenshot({ path: `test/out/motion-${name.replace(/\W+/g, "-")}.png` })
      await page.waitForSelector('main[data-phase=done]', { timeout: 60000 }); await page.waitForTimeout(300)
      const [x, y, w, h] = (await box(page, foot + '.button')).split(',').map(Number), [a, b, c, d] = ready.split(',').map(Number)
      check(`${name}: Save stands there too`, Math.abs(y - b) <= 1 && h === d && Math.abs(x + w - a - c) <= 1, `${ready} ${[x, y, w, h]}`)
      check(`${name}: the focus goes to Save`, /^Save/.test(await page.evaluate(() => document.activeElement.textContent)))
      await page.waitForFunction(() => { const c = document.querySelector('.preview-stage > .compare'); return !c || getComputedStyle(c).opacity === '1' }); check(`${name}: the picture is shown`, await page.locator('.preview-stage .compare').count())
      let saved = 0; page.on('download', () => saved++); await main(page).dblclick(); await page.waitForTimeout(500); check(`${name}: a double press saves once`, saved === 1, saved)
      quiet(page)
    }
    const page = await open(PHONE), pill = () => box(page, '.tab-pill'), first = await pill()
    await page.locator('.tab-bar a', { hasText: 'Clean' }).tap(); await page.waitForTimeout(100); const between = await pill(); await page.waitForTimeout(400); const second = await pill(), x = (s) => +s.split(',')[0]
    check('the tab pill slides', x(first) < x(between) && x(between) < x(second) && x(second) === 134, [first, between, second].join(' '))
    const wide = await open(); const seg = () => box(wide, '.segment .tabs-pill'), on = () => box(wide, '.segment [aria-current]')
    check('the top pill is under the chosen place', (await seg()) === (await on())); await wide.locator('.segment a', { hasText: 'Clean' }).click(); await wide.waitForTimeout(450); check('and follows it', (await seg()) === (await on()), `${await seg()} ${await on()}`)
    await wide.locator('header a[href="#settings"]').click(); await wide.waitForTimeout(100); check('and is gone in Settings', !(await wide.locator('.segment .tabs-pill').isVisible())); await wide.locator('.segment a', { hasText: 'Convert' }).click()
    await add(wide, 'jpg.jpg', 'png.png'); const all = wide.getByRole('button', { name: /^All \d+ formats/ }); await all.click()
    await wide.keyboard.press('Escape'); await wide.waitForTimeout(400); check('Escape closes it, and the button has the focus', !(await wide.locator('.menu').count()) && await all.evaluate((e) => e === document.activeElement))
    await chip(wide, 'WEBP').click(); await showAll(wide)
    const knob = wide.getByRole('switch').first(), size = () => knob.evaluate((e) => getComputedStyle(e, '::after').width); await knob.scrollIntoViewIfNeeded(); const r = await knob.boundingBox(); await wide.mouse.move(r.x + 26, r.y + 16); await wide.mouse.down(); await wide.waitForTimeout(250); const held = await size(); await wide.mouse.up(); await wide.waitForTimeout(400)
    check('a held switch gets wider, then round again', held === '32px' && (await size()) === '26px', `${held} ${await size()}`)
    const calm = await open({ ...PHONE, reducedMotion: 'reduce' }); await calm.locator('.tab-bar a', { hasText: 'Settings' }).tap(); await calm.waitForTimeout(40); check('with reduced motion the pill is there at once', x(await box(calm, '.tab-pill')) === 268, await box(calm, '.tab-pill'))
    for (const p of [page, wide, calm]) quiet(p)
  },

  /** Figma section 15. Each movement is stopped and looked at, so the speed of this computer does not matter. */
  async grow() {
    // Presses, then holds every movement at `t` milliseconds and measures what is asked for.
    const film = (page, press, times, what) => page.evaluate(async ([press, times, what]) => {
      const box = (s) => { const e = [...document.querySelectorAll(s)].at(-1); if (!e) return null; const c = getComputedStyle(e), r = e.getBoundingClientRect(), [t, x, b, l] = (c.clipPath.match(/^inset\((.*?)( round|\))/)?.[1].split(' ').map(parseFloat) ?? [0]).flatMap((n, _, a) => a.length === 1 ? [n, n, n, n] : [n]); const [top, right = top, bottom = top, left = right] = c.clipPath === 'none' ? [0] : [t, x, b, l]; return { x: r.left + left, y: r.top + top, w: r.width - left - right, h: r.height - top - bottom, o: +c.opacity } }
      const from = box(press); [...document.querySelectorAll(press)].at(-1).click(); await new Promise((r) => setTimeout(r))
      const all = document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime !== Infinity); all.forEach((a) => a.pause())
      const seen = times.map((t) => { all.forEach((a) => { a.currentTime = t }); return Object.fromEntries(Object.entries(what).map(([k, s]) => [k, box(s)])) })
      const longest = Math.max(...all.map((a) => a.effect.getComputedTiming().endTime)); all.forEach((a) => a.play())
      return { from, seen, longest }
    }, [press, times, what])
    const near = (a, b, by = 2) => a && b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= by), said = (...a) => JSON.stringify(a), rest = (page) => page.waitForTimeout(650)
    const clear = async (page, name) => { await rest(page); const left = await page.evaluate(() => [...[...document.querySelectorAll('[data-ghost], .shade, [data-over], [style*="opacity: 0"]')].map((e) => e.outerHTML.slice(0, 120)), ...document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime !== Infinity && !a.effect.target.closest('.preview-stage')).map((a) => `${a.effect.target.className} ${a.animationName ?? a.transitionProperty ?? ''} ${a.currentTime}`)]); check(`${name}: nothing is left behind`, !left.length, left) }
    for (const [name, options] of [['phone', PHONE], ['small phone', { ...PHONE, viewport: { width: 320, height: 640 } }]]) {
      const page = await open(options); await add(page, 'jpg.jpg'); await page.waitForTimeout(500)
      for (const [what, button] of [['the format list', '.chip[aria-haspopup]'], ['Options', '.buttons > .button-second']]) {
        const a = await film(page, button, [0, 60, 1000], { sheet: 'dialog[open]' }), [start, mid, end] = a.seen.map((s) => s.sheet)
        check(`${name}, ${what}: starts at its button`, near(start, a.from), said(start, a.from)); check(`${name}, ${what}: is between the two halfway`, mid.h > start.h && mid.h < end.h && mid.y < start.y && mid.y > end.y, said(start, mid, end)); check(`${name}, ${what}: at rest within 0.3 s`, a.longest <= 300, a.longest)
        await clear(page, `${name}, ${what} open`); const b = await film(page, '.sheet-done', [0, 255], { sheet: '.sheet[data-ghost]' })
        check(`${name}, ${what}: goes back into it`, near(b.seen[0].sheet, end) && near(b.seen[1].sheet, a.from, 6), said(b.seen, a.from)); check(`${name}, ${what}: the page can be pressed at once`, !(await page.locator('dialog[open]').count())); await clear(page, `${name}, ${what} closed`)
      }
      // Pressed again while it goes back: it turns around where it is.
      await page.locator('.chip[aria-haspopup]').click(); await rest(page)
      const turn = await page.evaluate(async () => { const y = (s) => { const r = document.querySelector(s); return r && r.getBoundingClientRect().top }; document.querySelector('.sheet-done').click(); await new Promise((r) => setTimeout(r)); for (const a of document.getAnimations()) { a.pause(); a.currentTime = 60 } const was = y('.sheet[data-ghost]'); document.querySelector('.chip[aria-haspopup]').click(); await new Promise((r) => setTimeout(r)); for (const a of document.getAnimations()) a.pause(); const now = y('.sheet:not([data-ghost])'); document.getAnimations().forEach((a) => a.play()); return [was, now, document.querySelectorAll('.sheet').length] })
      check(`${name}: a second press turns it around`, Math.abs(turn[0] - turn[1]) < 12 && turn[2] === 1, turn); await clear(page, `${name}, turned`); await page.keyboard.press('Escape'); await clear(page, `${name}, Escape`)

      // Formats grows out of its row, also when Settings was scrolled.
      await page.locator('.tab-bar a').last().click(); await rest(page); await page.evaluate(() => { document.querySelector('.page').scrollTop = 40 })
      const f = await film(page, 'a[href="#formats"]', [0, 1000], { page: 'main.page-formats', bar: '.tab-bar' }); check(`${name}, Formats: starts at its row`, near(f.seen[0].page, f.from), said(f.seen[0], f.from)); check(`${name}, Formats: the tabs stay`, near(f.seen[0].bar, f.seen[1].bar, 0)); await clear(page, `${name}, Formats`)
      const g = await film(page, '.plain-back', [255], { page: '.page-formats[data-ghost]' }); check(`${name}, Formats: goes back into its row`, near(g.seen[0].page, f.from, 6), said(g.seen[0], f.from)); await clear(page, `${name}, Settings`)
      check(`${name}, Settings: the same place in the list`, (await page.evaluate(() => document.querySelector('.page').scrollTop)) === 40)

      // The words of two tabs never lie over each other.
      const t = await film(page, '.tab-bar a:nth-of-type(2)', [0, 40, 60, 1000], { old: 'main[data-ghost]', now: 'main:not([data-ghost])', bar: '.tab-bar' })
      check(`${name}, tabs: the old page goes before the new one comes`, t.seen[0].old.o === 1 && t.seen[0].now.o === 0 && t.seen[1].now.o < 0.05 && t.seen[2].old.o < 0.05 && t.seen[3].now.o === 1, said(t.seen)); check(`${name}, tabs: at rest within 0.3 s`, t.longest <= 305, t.longest); await clear(page, `${name}, tabs`); quiet(page)
    }
    const page = await open(PHONE); await add(page, 'jpg.jpg', 'png.png', 'gif.gif', 'csv.csv'); await page.waitForTimeout(500); const rows = () => page.locator('.files li').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)))
    const was = await rows(); await page.locator('.file-main').nth(1).click(); await rest(page)
    const gap = await film(page, '.sheet .bad', [0, 1000], { third: '.files li:nth-child(2)', list: '.files' }); check('a removed file leaves a gap that closes', Math.abs(gap.seen[0].third.y - was[2]) < 2 && Math.abs(gap.seen[1].third.y - was[1]) < 2, said(gap.seen, was)); check('and the card shrinks with it', gap.seen[0].list.h - gap.seen[1].list.h > 60, said(gap.seen)); await clear(page, 'removed')
    const undo = await film(page, '.toast button', [0, 1000], { fresh: '.files li:nth-child(2)', third: '.files li:nth-child(3)' }); check('Undo opens it again', undo.seen[0].fresh.o === 0 && undo.seen[1].fresh.o === 1 && Math.abs(undo.seen[0].third.y - was[1]) < 2 && Math.abs(undo.seen[1].third.y - was[2]) < 2, said(undo.seen, was)); await clear(page, 'undone')
    check('the message left and can not be pressed', !(await page.locator('.toast button').isVisible()))
    if (engine === 'chromium') { const { drag } = await touches(page); await drag(330, was[0] + 36, -260, 0); check('a pulled file goes', (await rows()).length === 3); const b = await page.locator('.toast').boundingBox(); await drag(b.x + 20, b.y + 20, 0, 60); check('a finger pushes the message away', !(await page.locator('.toast').isVisible()) && (await rows()).length === 3) }

    const clean = await open({ ...PHONE, at: '#clean' }); await add(clean, 'test/out/clean/meta.jpg'); await clean.waitForSelector('.found'); await main(clean).click(); await clean.waitForSelector('main[data-phase=done]')
    check('Save is there before the details have left', /^Save/.test(await main(clean).textContent())); await clear(clean, 'cleaned'); check('and the check is drawn', await clean.locator('.verdict-mark path').count() === 1)

    const wide = await open(); await add(wide, 'jpg.jpg', 'png.png'); await wide.waitForTimeout(500); const button = '.side .chip[aria-haspopup]', m = await film(wide, button, [0, 1000], { menu: '.menu' }); check('computer: the menu starts at its button', near(m.seen[0].menu, m.from, 3), said(m)); await clear(wide, 'menu')
    const c = await film(wide, '.menu .cell:nth-child(2)', [255], { menu: '.menu[data-ghost]' }); check('computer: and goes back into it', near(c.seen[0].menu, await wide.locator(button).first().boundingBox().then((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height })), 6), said(c)); await clear(wide, 'menu closed')
    await wide.locator('header a[href="#settings"]').click(); await wide.getByRole('button', { name: 'Remove saved converters' }).count(); await clear(wide, 'computer, Settings'); await film(wide, 'a[href="#formats"]', [0], {}); await clear(wide, 'computer, Formats'); await wide.goBack(); await clear(wide, 'computer, back')

    // Less motion: things fade, and nothing moves.
    const calm = await open({ ...PHONE, reducedMotion: 'reduce' }); await add(calm, 'jpg.jpg', 'png.png'); await calm.waitForTimeout(400)
    for (const [press, what] of [['.file-main', 'dialog[open]'], ['.sheet-done', '.sheet[data-ghost]'], ['.tab-bar a:nth-of-type(3)', 'main'], ['a[href="#formats"]', 'main']]) { const s = await film(calm, press, [1, 100, 180], { it: what }), [a, b, d] = s.seen.map((x) => x.it); check(`less motion, ${press}: fades in place`, near(a, b, 0) && near(b, d, 0) && a.o !== b.o, said(s.seen)); await clear(calm, `less motion, ${press}`) }
    for (const p of [page, clean, wide, calm]) quiet(p)
  },

  async clean() {
    const page = await open({ at: '#clean' })
    await add(page, 'docx.docx', 'test/out/clean/meta.jpg', 'test/out/clean/meta.mp4')
    check('a Word file is skipped, and it says why', (await names(page)).length === 2 && /docx\.docx/.test(await page.locator('.problem').textContent()), await page.locator('.problem').textContent().catch(() => 'nothing'))
    check('there is no format to pick', !(await page.locator('.chip').count()))
    check('it says how much both give away', /^\d+ hidden details$/.test(await page.locator('.result h2').textContent()), await page.locator('.result h2').textContent())
    await run(page)
    check('and that nothing is left', /Nothing left/.test(await page.locator('.verdict').textContent()) && /^2 files clean/.test(await page.locator('.result h2').textContent()), await page.locator('.side').textContent())
    check('names stay as they were', (await names(page)).join() === 'meta.jpg,meta.mp4', await names(page))
    await page.getByRole('button', { name: 'Change and clean again' }).click()
    await page.getByRole('switch', { name: /Random file name/ }).check(); await run(page)
    check('or become random', (await names(page)).every((n) => /^(photo|video)-[0-9a-f]{8}\.(jpg|mp4)$/.test(n)), await names(page))
    // Only the location goes, so nothing may say that all is gone.
    await again(page); await add(page, 'test/out/clean/meta.jpg'); await page.getByRole('radio', { name: 'Location' }).click(); await run(page)
    const said = await page.locator('.verdict').textContent(); check('what was kept is named', /Kept only what you chose/.test(said) && /camera/i.test(said) && !/Nothing left/.test(said), said)
    await page.getByRole('button', { name: 'Change and clean again' }).click(); await page.getByRole('radio', { name: 'Choose' }).click()
    check('each kind has its own switch', (await page.getByRole('switch').count()) >= 6)
    await page.getByRole('switch', { name: 'Location' }).uncheck(); await run(page); check('and what is switched off stays', /location/i.test(await page.locator('.verdict').textContent()), await page.locator('.verdict').textContent())
    await page.evaluate(() => { location.hash = 'convert' }); await page.waitForTimeout(200); check('Convert keeps its own list', (await phase(page)) === 'start'); await add(page, 'jpg.jpg')
    check('and does not offer Clean as a format', !(await page.locator('.side').textContent()).includes('Clean')); quiet(page)
  },

  /** What the Android app adds: Back, and files going in and out. */
  async app() {
    const page = await open({ ...PHONE, start: android })
    check('starts on Convert, and Back is left to Android', (await place(page)) === 'Convert' && (await last(page, 'back')) === 'back ', await last(page, 'back'))
    await page.locator('.tab-bar a', { hasText: 'Settings' }).tap(); await page.waitForTimeout(300)
    check('settings show the version', /9\.9/.test(await page.locator('.page').textContent()))
    await page.locator('.cell', { hasText: 'All formats' }).tap(); await page.waitForTimeout(300)
    check('Back leads from Formats to Settings, then to Convert, then out', (await back(page)) === 'done' && /Appearance/.test(await page.locator('.page').textContent()) && (await back(page)) === 'done' && (await place(page)) === 'Convert' && (await back(page)) === 'leave')

    // Files from another app.
    await page.route('**/received/0', (r) => r.fulfill({ path: files('rich-jpg.jpg')[0], contentType: 'application/octet-stream' })); await page.route('**/received/1', (r) => r.fulfill({ status: 404 }))
    const receive = async (path, name, to) => { await page.evaluate(([path, name, to]) => { window.incoming = JSON.stringify({ files: [{ path, name, type: 'image/jpeg' }], to }); return decantReceive() }, [path, name, to]); await page.waitForTimeout(500) }
    await receive('/received/0', 'Holiday.jpg', 'webp')
    check('a file from another app arrives with its name', /Holiday\.jpg/.test(await page.locator('.caption').textContent()))
    check('a shortcut picks the format', (await chip(page, 'WEBP').getAttribute('aria-pressed')) === 'true')
    await receive('/received/1', 'Gone.jpg'); check('a file that was taken back is explained', /could not be opened/.test(await page.locator('.toast').textContent()))

    // Back closes the top layer only, and a sheet gives way first.
    for (const [name, button] of [['the format list', /^All \d+/], ['options', 'Options']]) {
      await page.getByRole('button', { name: button }).tap(); await page.waitForTimeout(700)
      const told = await last(page, 'back'), width = () => page.locator('dialog[open]').evaluate((e) => e.getBoundingClientRect().width), full = await width()
      await page.evaluate(() => decantBack.move(1)); const pulled = await width(); await page.evaluate(() => decantBack.cancel()); await page.waitForTimeout(500)
      check(`${name} follows the Back gesture and returns`, told === 'back sheet' && Math.abs(pulled / full - 0.9) < 0.01 && (await width()) === full, `${told} ${full} ${pulled} ${await width()}`)
      await back(page); check(`Back closes ${name} and keeps the file`, !(await page.locator('dialog[open]').count()) && (await phase(page)) === 'ready' && (await last(page, 'back')) === 'back screen', await last(page, 'back'))
    }
    await page.getByRole('button', { name: 'Options' }).tap(); await page.waitForTimeout(600); await page.locator('.sheet select').first().tap(); await page.waitForTimeout(500)
    check('Back asks for a real key when a dropdown is open', (await page.evaluate(() => decantBack.go())) === 'key')
    await page.keyboard.press('Escape'); await page.waitForTimeout(300); check('and the sheet stays', (await page.locator('dialog[open]').count()) === 1); await back(page)

    await run(page); const awake = await page.evaluate(() => window.told.filter((t) => t.startsWith('awake')))
    check('the screen stays on while converting, and not after', awake.includes('awake true') && awake.at(-1) === 'awake false', awake)
    check('finishing gives a buzz', (await page.evaluate(() => window.told)).includes('feel good'), await last(page, 'feel'))
    await page.getByRole('button', { name: 'Share' }).tap(); await page.waitForTimeout(500)
    check('Share hands the file to Android without saving it', (await last(page, 'create')) === 'create Holiday.webp true' && (await last(page, 'share')) === 'share ["content://x/Holiday.webp"]', `${await last(page, 'create')} ${await last(page, 'share')}`)
    await main(page).tap(); await page.locator('.toast button', { hasText: 'Open' }).tap(); check('a saved file can be opened from the message', /^open /.test(await last(page, 'open')))
    check('Back clears the list and offers Undo', (await back(page)) === 'done' && (await phase(page)) === 'start' && /Undo/.test(await page.locator('.toast').textContent()))
    await receive('/received/0', 'Holiday.jpg', 'clean'); check('“Clean with Decant” leads straight to Clean', (await place(page)) === 'Clean' && /Holiday/.test(await page.locator('.caption').textContent()))
    await page.evaluate(() => { document.documentElement.style.setProperty('--top', '40px'); document.documentElement.style.setProperty('--bottom', '24px') })
    const fit = await page.evaluate(() => ({ title: document.querySelector('h1').getBoundingClientRect().top, tabs: innerHeight - document.querySelector('.tab-bar a').getBoundingClientRect().bottom })); check('nothing hides under the phone’s bars', fit.title >= 40 && fit.tabs >= 24, JSON.stringify(fit))
    const select = await page.evaluate(() => [...document.querySelectorAll('h1, b, span, button')].filter((e) => !['none', 'auto'].includes(getComputedStyle(e).webkitUserSelect)).length); check('labels can’t be selected', !select, select)
    check('no errors in the app', !page.problems.filter((p) => !/404/.test(p)).length, page.problems.join(' | '))
  },

  /** The app is not a page to zoom. Only the picture is, by itself, with both sides together. */
  async zoom() {
    const page = await open({ ...PHONE, start: android }), { touch, drag, pinch } = await touches(page)
    const whole = () => page.evaluate(() => visualViewport.scale)
    await pinch(200, 400, 30, 150); check('the app does not zoom', (await whole()) === 1)
    // A large picture that no browser can show by itself, so its first look is a smaller copy.
    const W = 2400, H = 1600, head = Buffer.alloc(8 + 2 + 9 * 12 + 4)
    head.write('II'); head.writeUInt16LE(42, 2); head.writeUInt32LE(8, 4); head.writeUInt16LE(9, 8)
    ;[[256, W], [257, H], [258, 8], [259, 1], [262, 1], [273, head.length], [277, 1], [278, H], [279, W * H]].forEach(([tag, v], i) => { head.writeUInt16LE(tag, 10 + i * 12); head.writeUInt16LE(4, 12 + i * 12); head.writeUInt32LE(1, 14 + i * 12); head.writeUInt32LE(v, 18 + i * 12) })
    await page.setInputFiles('input[type=file]', { name: 'large.tiff', mimeType: 'image/tiff', buffer: Buffer.concat([head, Buffer.from({ length: W * H }, (_, i) => ((i % W) ^ (i / W)) & 255)]) }); await page.waitForTimeout(500)
    await chip(page, 'JPG').tap(); await page.getByRole('button', { name: 'Options' }).tap(); await page.waitForSelector('.sheet .compare-before img', { timeout: 30000 }); await page.waitForTimeout(700)
    const see = () => page.evaluate(() => { const e = [...document.querySelectorAll('.compare')].at(-1), of = (k) => parseFloat(e.style.getPropertyValue(k)), i = [...e.querySelectorAll('img')]; return { s: of('--s'), x: of('--x'), cut: of('--cut'), same: new Set(i.map((n) => getComputedStyle(n).transform)).size === 1, wide: i.map((n) => n.naturalWidth) } })
    const middle = async () => { const b = await page.locator('.compare').last().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
    let [x, y] = await middle(), was = await see()
    await drag(x + 60, y, -50, 0); let is = await see(); check('at full view a drag moves the line', Math.abs(was.cut - 50 - is.cut) < 2 && is.s === 1, JSON.stringify([was, is]))
    await pinch(x, y, 30, 110); was = await see(); check('two fingers zoom the picture, both sides alike, and nothing else', was.s > 3 && was.same && (await whole()) === 1, JSON.stringify(was))
    await page.waitForFunction(() => [...document.querySelectorAll('.sheet .compare img')].every((i) => i.naturalWidth === 2400), null, { timeout: 15000 }).catch(() => {})
    check('up close both sides are full size', (await see()).wide.every((w) => w === W), (await see()).wide)
    await drag(x + 60, y + 30, -40, 0); is = await see(); check('up close a drag moves the picture', is.x < was.x - 30 && Math.abs(is.cut - was.cut) < 2, JSON.stringify([was, is]))
    await touch('touchStart', [x + 60, y + 30]); await page.waitForTimeout(600); check('holding shows the whole original', (await see()).cut > 340, (await see()).cut)
    await touch('touchEnd'); await page.waitForTimeout(500); check('and letting go brings the line back', Math.abs((await see()).cut - is.cut) < 2)
    await page.locator('.sheet').getByRole('button', { name: 'Show on the whole screen' }).tap(); await page.waitForTimeout(700)
    ;[x, y] = await middle(); await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y); await page.waitForTimeout(600); check('a double tap zooms on the whole screen', (await see()).s >= 2.5, JSON.stringify(await see()))
    await audit(page, 'whole screen', 40); await back(page); check('Back leaves the whole screen but not the options', (await page.locator('dialog[open]').count()) === 1); await back(page)
    await page.evaluate(() => { window.spawned = 0; const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (...a) { window.spawned++; return post.apply(this, a) } })
    await run(page); check('Convert uses what the preview already made', (await page.evaluate(() => window.spawned)) === 0, await page.evaluate(() => window.spawned)); quiet(page)
    const site = await open(); await add(site, 'png.png'); await chip(site, 'JPG').click(); await showAll(site); await site.waitForSelector('.compare-before img')
    const s = () => site.evaluate(() => parseFloat(document.querySelector('.compare').style.getPropertyValue('--s'))), line = site.getByLabel('Compare before and after')
    await line.focus(); await site.keyboard.press('+'); check('+ zooms in', (await s()) === 1.5, await s()); await site.keyboard.press('0'); check('0 shows it whole', (await s()) === 1)
    await site.keyboard.press('Home'); check('Home moves the line', (await line.inputValue()) === '0')
  },

  /** Fingers on sheets and rows. */
  async move() {
    const page = await open(PHONE), { touch, drag } = await touches(page)
    await add(page, 'jpg.jpg'); await page.waitForTimeout(300)
    for (const [name, button] of [['options', 'Options'], ['the format list', /^All \d+/]]) {
      const y = () => page.evaluate(() => document.querySelector('dialog[open]')?.getBoundingClientRect().top ?? null)
      await page.getByRole('button', { name: button }).tap(); await page.waitForTimeout(700)
      const top = await y(), at = top + 12
      await touch('touchStart', [200, at]); await touch('touchMove', [200, at + 60]); await touch('touchMove', [200, at + 100]); await page.waitForTimeout(150); const down = await y() - top
      await touch('touchMove', [200, at - 40]); await page.waitForTimeout(50); const up = await y() - top; await touch('touchEnd'); await page.waitForTimeout(700)
      check(`${name}: stays under the finger, and gives a little upwards`, Math.abs(down - 94) < 1 && up < 0 && up > -40, `${down} ${up}`); check(`${name}: returns when let go early`, Math.abs(await y() - top) < 1, `${await y()} ${top}`)
      await drag(200, at, 0, 200, true); check(`${name}: a flick sends it away`, (await y()) === null, await y())
    }
    // Chrome sometimes ignores a tap that comes straight after a made-up flick.
    await page.waitForTimeout(600); await page.getByRole('button', { name: 'Options' }).tap(); await page.locator('dialog[open]').waitFor({ timeout: 1500 }).catch(() => page.getByRole('button', { name: 'Options' }).tap()); await page.waitForTimeout(80); await page.getByRole('button', { name: 'Done', exact: true }).tap()
    check('a sheet can be closed while it still moves', await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 700 }).then(() => true, () => false))
    // A scroll that starts on a slider once turned the brightness down to -73, and the photo came out black.
    await page.waitForTimeout(500); await page.getByRole('button', { name: 'Options' }).tap(); await page.waitForTimeout(700); await page.getByRole('button', { name: 'Show all settings' }).tap(); await page.waitForTimeout(400)
    for (const name of ['Quality', 'Brightness', 'Contrast']) {
      const slider = page.locator('.sheet .row-range', { hasText: name }).locator('input'), spot = async () => { await slider.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400); const r = await slider.boundingBox(); return [r.x + r.width * 0.15, r.y + r.height / 2, r] }
      const was = await slider.inputValue(); let [x, y, r] = await spot()
      await drag(x, y, 6, -200); check(`${name}: scrolling over the slider scrolls, and changes nothing`, (await slider.inputValue()) === was && (await slider.boundingBox()).y < r.y - 50, `${was} ${await slider.inputValue()}, moved ${(await slider.boundingBox()).y - r.y}`)
      ;[x, y, r] = await spot(); await drag(x, y, r.width * 0.5, 4); const now = Number(await slider.inputValue()), full = Number(await slider.getAttribute('max')) - Number(await slider.getAttribute('min'))
      check(`${name}: sliding sideways still works`, Math.abs(now - (Number(await slider.getAttribute('min')) + full * 0.65)) < full * 0.06, now)
    }
    await page.getByRole('button', { name: 'Reset', exact: true }).tap(); await page.getByRole('button', { name: 'Done', exact: true }).tap(); await page.waitForTimeout(600)
    await add(page, 'png.png', 'mp4.mp4'); const all = await names(page), at = await page.locator('.file').nth(1).boundingBox(), mid = at.y + at.height / 2
    await drag(300, mid, -60, 0); check('a short pull changes nothing', (await names(page)).length === 3 && !(await page.locator('dialog[open]').count()))
    await drag(330, mid, -260, 0); check('a long pull takes a file off', (await names(page)).join() === [all[0], all[2]].join(), await names(page))
    await page.locator('.toast button').tap(); check('and undo brings it back', (await names(page)).join() === all.join())
    await page.locator('.file-main').nth(1).tap(); await page.waitForTimeout(600); check('a tap opens the file', (await page.locator('dialog[open] h2').textContent()) === all[1])
    await page.getByRole('button', { name: 'Remove from list' }).tap(); await page.waitForTimeout(600); check('which can be removed there too', (await names(page)).length === 2 && !(await page.locator('dialog[open]').count()))
    await page.locator('.file-main').nth(1).tap(); await page.waitForTimeout(600); await page.locator('.sheet .cell', { hasText: 'Options' }).tap(); await page.waitForTimeout(600); check('options open over the file', (await page.locator('dialog[open]').count()) === 2)
    await page.keyboard.press('Escape'); await page.waitForTimeout(600); check('and close back to it', (await page.locator('dialog[open]').count()) === 1); quiet(page)
  },

  /** What a person expects of Back, however they got where they are. */
  async back() {
    const at = (page) => page.evaluate(() => (location.pathname === '/' ? location.hash.slice(1) || 'convert' : 'left'))
    const goBack = async (page) => { await page.goBack().catch(() => {}); await page.waitForTimeout(500) }
    const tab = async (page, name) => { await page.locator('nav, .top').getByRole('link', { name, exact: true }).first().click(); await page.waitForTimeout(150) }
    const walk = async (page, ...n) => { for (const name of n) await tab(page, name) }
    const each = async (kind, options) => {
      const fresh = (o = {}) => { return open({ from: 'favicon.svg', ...options, ...o }) }
      const is = async (page, name, want) => { const got = await at(page); check(`${kind}: ${name}`, got === want, `is at ${got}, not ${want}`) }

      const a = await fresh(); await walk(a, 'Clean', 'Settings', 'Convert', 'Clean', 'Settings', 'Clean')
      await goBack(a); await is(a, 'one Back leads to Convert after many tabs', 'convert')
      await goBack(a); await is(a, 'Back on Convert leaves the app', 'left')

      const b = await fresh(); await walk(b, 'Clean', 'Settings', 'Convert'); await goBack(b); await is(b, 'Back leaves when Convert was reached by its tab', 'left')

      const c = await fresh(); await walk(c, 'Clean', 'Settings'); await c.getByRole('link', { name: /^All formats/ }).click(); await c.waitForTimeout(200)
      await goBack(c); await is(c, 'Back on Formats leads to Settings', 'settings'); await goBack(c); await is(c, 'then to Convert', 'convert')
      await c.goForward().catch(() => {}); await c.waitForTimeout(300); await is(c, 'Forward goes to where Back came from', 'settings')

      const d = await fresh(); await walk(d, 'Settings'); await d.getByRole('link', { name: /^All formats/ }).click(); await d.waitForTimeout(200); await d.locator('.plain-back').click(); await d.waitForTimeout(200)
      await is(d, 'the Settings button on Formats leads to Settings', 'settings'); await goBack(d); await is(d, 'and Back then leads to Convert, not to Formats again', 'convert')

      const n = await fresh(); await tab(n, 'Settings'); await n.getByRole('link', { name: /^All formats/ }).click(); await n.evaluate(() => { const l = (t) => [...document.querySelectorAll('nav a')].find((a) => a.getAttribute('href') === t); l('#clean').click(); l('#convert').click(); l('#clean').click() }); await n.waitForTimeout(500)
      await is(n, 'fast presses end on the last one', 'clean'); check(`${kind}: and it is what is shown`, (await n.locator('h1').first().textContent()) === 'Clean'); await goBack(n); await is(n, 'and one Back still leads to Convert', 'convert'); await goBack(n); await is(n, 'and the next one leaves', 'left')

      const e = await fresh(); await walk(e, 'Clean', 'Settings'); await again(e); await goBack(e); await is(e, 'Back leads to Convert after a reload', 'convert')
      const f = await fresh({ at: '#settings' }); await goBack(f); await is(f, 'Back leads to Convert from a link to Settings', 'convert')
      const g = await fresh(); await walk(g, 'Clean', 'Clean', 'Clean'); await goBack(g); await is(g, 'pressing the same tab again adds nothing', 'convert')

      const h = await fresh(); await add(h, 'jpg.jpg', 'png.png'); await walk(h, 'Clean', 'Settings'); await goBack(h)
      await is(h, 'Back leads to Convert with files added', 'convert'); check(`${kind}: and the files are still there`, (await h.locator('.files li').count()) === 2)
      // Whatever is open closes first, and nothing else moves.
      const closes = async (name, page, what, where = 'convert') => { await page.waitForTimeout(600); check(`${kind}: ${name} opens`, await page.locator(what).count()); await goBack(page); const left = (await at(page)) === 'left'; check(`${kind}: Back closes ${name}`, !left && !(await page.locator(what).count()) && (await at(page)) === where, left ? 'left the app and lost the files' : `at ${await at(page)}, still open: ${await page.locator(what).count()}`) }
      const i = await fresh(); await add(i, 'jpg.jpg'); await i.getByRole('button', { name: /^All \d+ formats/ }).click(); await closes('the format list', i, 'dialog[open], .menu')
      const j = await fresh(); await tab(j, 'Clean'); await add(j, 'test/out/clean/meta.jpg'); await j.getByRole('button', { name: /^All details/ }).click(); await closes('All details', j, 'dialog[open]', 'clean')
      await goBack(j); await is(j, 'the next Back leads to Convert', 'convert')
      if (options.hasTouch) {
        const k = await fresh(); await add(k, 'jpg.jpg'); await k.getByRole('button', { name: 'Options' }).click(); await closes('Options', k, 'dialog[open]')
        const l = await fresh(); await add(l, 'jpg.jpg', 'png.png'); await l.locator('.file-main').first().click(); await closes('one file of many', l, 'dialog[open]')
        const m = await fresh(); await add(m, 'jpg.jpg'); await m.getByRole('button', { name: 'Options' }).click(); await m.waitForTimeout(500); await m.getByRole('button', { name: 'Done', exact: true }).click(); await m.waitForTimeout(500)
        await goBack(m); await is(m, 'a list closed by its own button leaves no step behind', 'left')
      }
    }
    await Promise.all([each('phone', PHONE), each('computer', {})])
  },

  /** What people do that nobody plans for. */
  async habits() {
    const phase = (page) => page.locator('main').getAttribute('data-phase')
    const tab = async (page, name) => { await page.locator('nav, .top').getByRole('link', { name, exact: true }).first().click(); await page.waitForTimeout(150) }
    const asks = async (page) => { let asked = false; page.once('dialog', (d) => { asked = d.type() === 'beforeunload'; void d.accept() }); await page.close({ runBeforeUnload: true }); await new Promise((r) => setTimeout(r, 1500)); return asked }
    const make = (name, body, mimeType = '') => ({ name, mimeType, buffer: Buffer.from(body) })
    const give = async (page, ...f) => { await page.setInputFiles('input[type=file]', f); await page.waitForTimeout(400) }
    const part = (name, f) => f().catch((e) => check(`${name} ran to the end`, false, e.message.slice(0, 400)))
    await Promise.all([
      part('impatient', async () => {
        const p = await open(PHONE); await add(p, 'jpg.jpg', 'png.png'); await main(p).dblclick(); await p.waitForSelector('main[data-phase=done]'); check('a double press on Convert converts once', (await states(p)).join() === 'done,done')
        let saved = 0; p.on('download', () => saved++); await main(p).dblclick(); await p.waitForTimeout(1000); check('a double press on Save saves once', saved === 1, saved)
        await p.getByRole('button', { name: 'Clear' }).dblclick(); await p.waitForTimeout(300); check('a double press on Clear leaves the start screen', (await phase(p)) === 'start')
        await p.getByRole('button', { name: 'Undo' }).click(); await p.waitForTimeout(300); check('Undo after it brings both files back', (await states(p)).length === 2); quiet(p)
      }),
      part('leaving', async () => {
        const p = await open(); await p.locator('.side').click(); check('closing an empty page asks nothing', !(await asks(p)))
        const q = await open(); await add(q, 'jpg.jpg'); await main(q).click(); await q.waitForSelector('main[data-phase=done]'); check('closing with a result that was not saved asks first', await asks(q))
        const r = await open(); await add(r, 'jpg.jpg'); await run(r); await save(r); check('closing after saving asks nothing', !(await asks(r)))
      }),
      part('switching', async () => {
        const p = await open(PHONE); await add(p, 'mp4.mp4', 'mov.mov'); await main(p).click(); await tab(p, 'Settings'); await tab(p, 'Clean'); await tab(p, 'Convert')
        await p.waitForSelector('main[data-phase=done]', { timeout: 60000 }); check('converting goes on while other tabs are open', (await states(p)).every((s) => s === 'done'))
        const o = await open(PHONE); await add(o, 'jpg.jpg'); await chip(o, 'WEBP').click(); await tab(o, 'Settings'); await tab(o, 'Convert'); check('the chosen format stays after a visit to Settings', /WEBP/.test(await o.locator('.foot .chip[aria-checked=true], .foot .chip[aria-pressed=true]').first().textContent()))
        await tab(o, 'Settings'); await o.locator('.app').evaluate(() => { for (const e of [document.scrollingElement, ...document.querySelectorAll('main, main *')]) e.scrollTop = 200 })
        const top = () => o.evaluate(() => Math.max(...[document.scrollingElement, ...document.querySelectorAll('main, main *')].map((e) => e.scrollTop)))
        await o.waitForTimeout(400); await o.evaluate(() => addEventListener('click', () => { window.pressedAt = document.querySelector('.page').scrollTop }, true)) // The browser may scroll the row into view first, so the place is read at the press.
        const left = await top(); await o.getByRole('link', { name: /^All formats/ }).click(); const was = await o.evaluate(() => window.pressedAt); check('Settings was scrolled', was > 50, `${was} ${left}`); await o.waitForTimeout(300); check('Formats opens at its top', (await top()) === 0, await top())
        await o.goBack(); await o.waitForTimeout(400); check('Back to Settings returns to the same place in the list', Math.abs((await top()) - was) < 5, `${await top()}, was ${was}`); quiet(p); quiet(o)
      }),
      part('turning', async () => {
        const p = await open(PHONE); await add(p, 'jpg.jpg', 'png.png'); await chip(p, 'WEBP').click(); await p.getByRole('button', { name: 'Options' }).click(); await p.waitForTimeout(500)
        for (const [width, height] of [[874, 402], [402, 874], [874, 402]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(250) }
        check('turning the phone keeps the files', (await p.locator('.files li').count()) === 2); check('and leaves no closed-off page', !(await p.locator('dialog[open]').count()))
        const b = await main(p).boundingBox(); check('the main button is on the screen sideways', b && b.y >= 0 && b.y + b.height <= 402, JSON.stringify(b)); await audit(p, 'sideways', 40)
        await p.setViewportSize({ width: 402, height: 874 }); await p.waitForTimeout(400); await p.keyboard.press('Escape'); await p.waitForTimeout(500); await run(p); check('and it still converts', (await phase(p)) === 'done'); quiet(p)
      }),
      part('odd files', async () => {
        const p = await open(PHONE), evil = '<img src=x onerror=window.hit=1>.csv', long = 'a very long name '.repeat(14) + '.csv'
        await give(p, make('empty.jpg', ''), make('broken.png', 'not a picture'), make('UPPER.CSV', 'a,b\n1,2'), make(evil, 'a\n1'), make(long, 'a\n1'), make('عربي 😀.csv', 'a\n1'))
        const ready = await states(p); await run(p); await p.waitForTimeout(300)
        const s = await states(p), t = await p.locator('.files li').allTextContents()
        check('every odd file is listed', ready.length === 6, ready.length); check('an empty file fails and says so', s[0] === 'error' && t[0].length > 25, t[0]); check('a broken file fails and says so', s[1] === 'error', t[1])
        check('the good files beside them still convert', s.slice(2).every((x) => x === 'done'), s.join()); check('a file name is never run as code', !(await p.evaluate(() => window.hit)))
        check('no raw error text is shown', !/undefined|\[object|TypeError|at .*\.js|0x[0-9a-f]|null/i.test(t.join()), t.join(' | ').slice(0, 300)); await audit(p, 'odd files', 40)
        const q = await open(PHONE); await give(q, make('noextension', 'x')); check('a file with no ending is refused in plain words', /^noextension was not added/.test(await q.locator('.problem').textContent().catch(() => '')) && !/read NOEXTENSION/.test(await q.locator('.problem').textContent()), await q.locator('.problem').textContent().catch(() => 'nothing'))
        await give(q, make('same.csv', 'a\n1'), make('same.csv', 'a\n2')); await run(q); const [, z] = await save(q); check('two files with one name are both saved', z.toString('latin1').match(/same[^/]*?\.\w+/g)?.filter((x, i, l) => l.indexOf(x) === i).length >= 2)
        const many = await open(PHONE); await give(many, ...Array.from({ length: 200 }, (_, i) => make(`${i}.csv`, 'a,b\n1,2'))); const began = Date.now(); await run(many); check('200 files convert', (await states(many)).every((x) => x === 'done')); check('in under 20 seconds', Date.now() - began < 20000, Date.now() - began); quiet(p); quiet(many)
      }),
      part('dropping', async () => {
        const p = await open(); await add(p, 'jpg.jpg')
        const drop = (kind) => p.evaluate((kind) => { const d = new DataTransfer(); if (kind === 'file') d.items.add(new File(['a\n1'], 'dropped.csv')); else d.setData('text/uri-list', 'https://example.com/'); const e = new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true }); document.querySelector('.top').dispatchEvent(new DragEvent('dragenter', { dataTransfer: d, bubbles: true, cancelable: true })); document.querySelector('.top').dispatchEvent(e); return e.defaultPrevented }, kind)
        check('a file dropped on the top bar is added', (await drop('file')) && (await p.waitForTimeout(300), (await p.locator('.files li').count()) === 2)); check('a dropped link does not replace the page', await drop('link'))
        // Firefox gives a made-up paste no files, so only the others can be asked.
        if (engine !== 'firefox') { await p.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(['a\n1'], 'pasted.csv')); window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })) }); await p.waitForTimeout(300); check('a pasted file is added', (await p.locator('.files li').count()) === 3) }
        quiet(p)
      }),
      part('addresses', async () => {
        for (const at of ['#nothing', '#', '#CLEAN', '?utm_source=chatgpt.com', '?x=1#clean']) { const p = await open({ ...PHONE, at }); check(`${at} opens the app`, (await p.locator('.tab-bar a[aria-current=page]').count()) === 1 && !p.problems.length, p.problems.join()); await p.context().close() }
      }),
      part('blocked storage', async () => {
        const p = await open({ ...PHONE, start: () => { for (const k of ['localStorage', 'sessionStorage', 'caches', 'indexedDB']) Object.defineProperty(window, k, { get() { throw new DOMException('Blocked', 'SecurityError') } }) } }); await add(p, 'jpg.jpg'); await run(p); check('it converts with storage blocked', (await phase(p)) === 'done'); await tab(p, 'Settings'); check('and Settings opens', (await p.locator('h1').count()) === 1)
        check('no errors with storage blocked', !p.problems.length, p.problems.join(' | '))
      }),
      part('a new version', async () => {
        // The site was updated while this page was open: parts it has not loaded yet are gone.
        const p = await open({ ...PHONE, serviceWorkers: 'block' })
        await p.route(/\/assets\/.*\.js/, (r) => r.fulfill({ status: 404, body: 'gone' })); await add(p, 'xlsx.xlsx'); await p.waitForTimeout(300); await run(p)
        const said = await p.locator('main').textContent(); check('a part that is gone fails in plain words', (await phase(p)) === 'failed' && !/dynamically imported|module|http/i.test(said), said.slice(0, 200))
        await p.unroute(/\/assets\/.*\.js/); const more = p.getByRole('button', { name: 'Try again' }); check('and offers to try again', await more.count(), said.slice(0, 250)); if (await more.count()) { // Safari's engine may need a second press.
          for (let i = 0; i < 2 && await more.count(); i++) { await more.first().click(); await p.waitForTimeout(200); await p.waitForSelector('main[data-phase=done], main[data-phase=failed]', { timeout: 20000 }) }
          check('trying again works', (await phase(p)) === 'done', (await p.locator('main').textContent()).slice(0, 200)) }
      }),
      part('large text', async () => {
        const p = await open(PHONE), style = (css) => p.evaluate((css) => { const c = new CSSStyleSheet(); c.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, c] }, css), space = () => style('*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}')
        const sideways = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        await style('html{font-size:200%!important}'); await add(p, 'jpg.jpg'); check('text at 200%: nothing scrolls sideways', (await sideways()) <= 0, await sideways()); check('text at 200%: the main button is on the screen', (await main(p).boundingBox()).y < 874 - 40)
        await space(); check('wide text spacing: nothing scrolls sideways', (await sideways()) <= 0, await sideways())
      }),
      part('keyboard', async () => {
        const p = await open(); await add(p, 'jpg.jpg'); await p.evaluate(() => document.activeElement?.blur()); const seen = new Set(), bare = new Set()
        for (let i = 0; i < 40; i++) { await p.keyboard.press('Tab'); const r = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return; const s = getComputedStyle(e), box = e.closest('label') ? getComputedStyle(e.closest('label')) : s; return [(e.ariaLabel || e.textContent || e.type).trim().slice(0, 30), s.outlineStyle !== 'none' || s.boxShadow !== 'none' || box.outlineStyle !== 'none' || box.boxShadow !== 'none' || !!e.nextElementSibling && getComputedStyle(e.nextElementSibling).outlineStyle !== 'none'] }); if (r) { seen.add(r[0]); if (!r[1]) bare.add(r[0]) } }
        check('the keyboard reaches the main button', [...seen].some((x) => /^Convert$/.test(x)), [...seen].join()); check('every stop shows where the keyboard is', !bare.size, [...bare].join())
      }),
    ])
  },

  /** Adding Decant to a phone. Chrome asks its question only on a real phone, so a stand-in is used here. */
  async install() {
    const offer = (page, outcome) => page.evaluate((outcome) => { window.asked = 0; const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.asked++; return { outcome } }; dispatchEvent(e) }, outcome)
    const card = (page) => page.locator('.install'), convertOne = async (page) => { await add(page, 'jpg.jpg'); await run(page) }
    const page = await open(PHONE)
    await offer(page, 'accepted'); check('nothing is offered before a file is done', !(await card(page).count()))
    await convertOne(page); check('the offer shows once a file is done', await card(page).isVisible()); await audit(page, 'install offer', 40)
    await card(page).getByRole('button', { name: 'Add', exact: true }).tap(); check('Add opens the browser’s question', (await page.evaluate(() => window.asked)) === 1)
    await page.evaluate(() => dispatchEvent(new Event('appinstalled'))); await page.waitForTimeout(200); check('and the offer goes once Decant is added', !(await card(page).count()))
    const other = await open(PHONE); await offer(other, 'dismissed'); await convertOne(other)
    await card(other).getByRole('button', { name: /show this again/ }).tap(); check('the offer can be closed', !(await card(other).count()))
    await again(other); await offer(other, 'dismissed'); await convertOne(other); check('and stays closed', !(await card(other).count()))
    await other.goto(url + '#settings'); await other.getByRole('button', { name: 'Add to home screen' }).tap(); check('Settings still has it', (await other.evaluate(() => window.asked)) === 1)
    const iphone = await open({ ...PHONE, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' })
    await convertOne(iphone); await card(iphone).getByRole('button', { name: 'Add', exact: true }).tap(); await iphone.waitForTimeout(600)
    check('an iPhone gets the steps', (await iphone.locator('dialog[open] .steps li').allTextContents()).join().includes('Add to Home Screen')); await audit(iphone, 'install steps', 40); await iphone.screenshot({ path: 'test/out/install-steps.png' })
    const linked = await open({ ...PHONE, userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36 [LinkedInApp]' })
    await convertOne(linked); await linked.waitForTimeout(200); check('inside another app nothing is offered', !(await card(linked).count()))
    const desk = await open(); await offer(desk, 'accepted'); await convertOne(desk); check('a computer gets no card', !(await card(desk).count()))
    await desk.goto(url + '#settings'); check('but can install from Settings', await desk.getByRole('button', { name: 'Install Decant' }).isVisible())
    const installed = await open({ ...PHONE, start: installedApp })
    // Some phones give an installed page a height that is too tall.
    await installed.evaluate(() => { const s = [...document.styleSheets].at(-1); s.insertRule('.app { height: calc(100dvh + 90px) }', s.cssRules.length) })
    for (const tab of ['clean', 'settings', 'convert']) { await installed.evaluate((tab) => { location.hash = tab }, tab); await installed.waitForTimeout(150); check(`installed: the tabs stay on the screen in ${tab}`, await installed.evaluate(() => document.querySelector('.tab-bar').getBoundingClientRect().bottom === innerHeight)) }
    for (const p of [page, other, iphone, linked, desk, installed]) quiet(p)
  },
  async offline() {
    const page = await open()
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 })
    await add(page, 'jpg.jpg', 'docx.docx', 'mp3.mp3', 'wav.wav'); await run(page); await page.waitForTimeout(3000)
    await page.context().setOffline(true); await again(page)
    await add(page, 'jpg.jpg', 'docx.docx', 'mp3.mp3', 'wav.wav'); await run(page)
    check('opens and converts with no network after one visit', (await states(page)).join() === 'done,done,done,done', await page.locator('.file').allTextContents())
  },
  async download() {
    const row = (page, name) => page.locator('.converter', { hasText: name })
    const asset = (page) => { const l = []; page.context().on('request', (r) => { if (/\.(wasm|ttf)$/.test(r.url())) l.push(r.url().split('/').pop()) }); return l }
    const settings = async (page) => { await page.evaluate(() => { location.hash = 'settings' }); await page.waitForSelector('.converter') }
    const shot = (page, name) => page.screenshot({ path: `test/out/download-${name}.png` })
    const slow = async (page, rate) => { const c = await page.context().newCDPSession(page); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: rate, uploadThroughput: rate }); return c }

    // The installed app, from its first open to working with no network.
    const app = await open({ ...PHONE, fresh: true, start: installedApp })
    const sheet = app.locator('dialog[data-firm]')
    await sheet.waitFor(); await app.waitForTimeout(500); check('the warning fits the phone', (await sheet.boundingBox()).width <= 402); await audit(app, 'first warning', 40); await shot(app, 'warning')
    await app.mouse.click(200, 60); await app.waitForTimeout(500); check('a tap outside does not close the warning', await sheet.isVisible())
    await sheet.getByRole('button', { name: 'Not now' }).tap(); await app.waitForTimeout(500); check('Not now closes it', !(await sheet.count()))
    check('and the reminder is there', await app.locator('.reminder').isVisible()); await audit(app, 'reminder', 40); await shot(app, 'reminder')
    await again(app); await app.locator('.reminder').waitFor(); await app.waitForTimeout(300); check('the warning shows only once, the reminder stays', !(await sheet.count()))

    const got = asset(app)
    await add(app, 'psd.psd'); await app.waitForTimeout(1500)
    check('a file that needs a converter says so', /needs a 5 MB download/.test(await app.locator('.needs').textContent())); check('and nothing downloads by itself', !got.length, got.join()); await audit(app, 'file notice', 40); await shot(app, 'notice')
    await run(app); check('Download and convert does both', (await phase(app)) === 'done' && got.some((f) => f.startsWith('magick')), got.join())
    await app.getByRole('button', { name: 'Clear' }).tap(); await app.waitForTimeout(1500); await add(app, 'dds.dds'); check('the second file needs no notice', !(await app.locator('.needs').count())); await app.waitForTimeout(1500); await shot(app, 'second'); check('and its picture shows', await app.locator('.preview img').count())
    await app.getByRole('button', { name: 'Clear' }).tap(); await app.waitForTimeout(300)
    await add(app, 'jpg.jpg'); check('what the browser does by itself needs no notice', !(await app.locator('.needs').count())); await app.getByRole('button', { name: 'Clear' }).tap(); await app.waitForTimeout(8500)

    await settings(app); check('Settings shows what is saved', (await row(app, 'Photos').textContent()).includes('Saved') && (await row(app, 'Documents').textContent()).includes('26 MB'), await app.locator('.converter').allTextContents())
    await app.waitForTimeout(400); await audit(app, 'some saved', 40)
    const net = await slow(app, 12e6)
    await app.getByRole('button', { name: /^Download the rest, 35 MB/ }).tap(); await app.waitForTimeout(1500)
    check('the row shows how far it is', /\d+ of 26 MB/.test(await row(app, 'Documents').textContent()) && (await row(app, 'Video').textContent()).includes('Waiting'), await app.locator('.converter').allTextContents()); await audit(app, 'downloading', 40); await shot(app, 'progress')
    await row(app, 'Documents').getByRole('button').tap(); await app.waitForTimeout(500); check('Stop stops it', (await row(app, 'Documents').textContent()).includes('Download') && !(await row(app, 'Video').textContent()).includes('Waiting'), await app.locator('.converter').allTextContents())
    const before = got.length; await app.waitForTimeout(800); check('and nothing goes on after it', got.length === before)
    await app.getByRole('button', { name: /^Download the rest/ }).tap(); await app.waitForTimeout(300); await net.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }); await app.locator('small.bad').waitFor(); check('a lost connection is said', (await app.locator('small.bad').textContent()) === 'Download stopped', await app.locator('.converter').allTextContents()); await audit(app, 'connection lost', 40); await shot(app, 'lost')
    await net.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    await app.getByRole('button', { name: /^Download the rest/ }).tap(); await app.getByText('Everything works offline.').waitFor({ timeout: 90000 }); check('the rest is saved', (await app.locator('.converter-saved').count()) === 3); await audit(app, 'all saved', 40); await shot(app, 'saved')
    await app.context().setOffline(true); await again(app); await app.evaluate(() => { location.hash = 'convert' }); await app.waitForTimeout(500); check('no reminder once all is saved', !(await app.locator('.reminder').count()))
    const offline = ['psd.psd', 'docx.docx', 'avi.avi', 'pdf.pdf', 'csv.csv', 'ttf.ttf', 'zip.zip']
    await add(app, ...offline); await run(app); check('kinds never used before convert with no network', (await states(app)).every((s) => s === 'done'), await app.locator('.file').allTextContents())
    await app.context().setOffline(false)
    await settings(app); await app.getByRole('button', { name: 'Remove saved converters' }).tap(); await app.getByRole('button', { name: 'Remove converters', exact: true }).tap(); await app.waitForTimeout(900); check('Remove brings the buttons back', (await app.getByRole('button', { name: /^Download all, 40 MB/ }).count()) === 1)

    // Only one kind, and one that arrived by being used.
    const part = await open({ fresh: true, at: '#settings' }); await part.waitForFunction(() => navigator.serviceWorker.controller)
    await row(part, 'Video').getByRole('button').click(); await row(part, 'Video').locator('.converter-saved').waitFor({ timeout: 60000 }); await part.evaluate(() => { location.hash = 'convert' })
    await add(part, 'psd.psd'); await run(part); await part.waitForTimeout(4000); await part.context().setOffline(true); await again(part)
    await add(part, 'avi.avi', 'dds.dds'); check('saved converters ask nothing', !(await part.locator('.needs').count())); await run(part); check('each works alone with no network', (await states(part)).every((s) => s === 'done'), await part.locator('.file').allTextContents())
    await part.context().setOffline(false)

    // A browser tab, and a computer.
    const tab = await open({ fresh: true }), used = asset(tab); await tab.locator('.reminder').waitFor(); check('a browser tab gets the reminder and no warning', !(await tab.locator('dialog[open]').count())); await audit(tab, 'tab'); await shot(tab, 'tab')
    await add(tab, 'docx.docx', 'jpg.jpg'); await tab.waitForTimeout(800); check('several files share one notice', /needs a \d+ MB download/.test(await tab.locator('.needs').textContent()) && !used.length, used.join()); await shot(tab, 'many')
    await tab.evaluate(() => { location.hash = 'clean' }); await tab.waitForTimeout(300); await add(tab, 'test/out/clean/meta.jpg'); check('cleaning a JPG needs nothing', !(await tab.locator('.needs').count()) && !used.length, used.join())
    const plain = await open({ fresh: true }), took = asset(plain); await plain.locator('.reminder').waitFor()
    await add(plain, 'jpg.jpg', 'png.png', 'csv.csv', 'ttf.ttf', 'zip.zip', 'mp3.mp3', 'wav.wav', 'mp4.mp4', 'mov.mov', 'json.json'); check('plain files need no notice', !(await plain.locator('.needs').count()), await plain.locator('.file').allTextContents())
    await run(plain); check('and download no converter', !took.some((f) => /^(magick|pandoc|typst|ffmpeg|multicore)/.test(f)) && (await states(plain)).every((s) => s === 'done'), took.join() + (await states(plain)))
    const full = await open({ fresh: true, at: '#settings', start: () => { Cache.prototype.put = () => Promise.reject(new DOMException('', 'QuotaExceededError')) } })
    await full.getByRole('button', { name: /^Download all/ }).click(); await full.locator('small.bad').waitFor(); check('a full device is said', (await full.locator('small.bad').textContent()) === 'Not enough space on this device')
    const wide = await open({ fresh: true, start: installedApp }); await wide.locator('dialog[data-firm]').waitFor(); await wide.waitForTimeout(400); await audit(wide, 'first warning, wide'); await shot(wide, 'warning-wide')
    await wide.keyboard.press('Escape'); await wide.waitForTimeout(400); check('Escape means Not now', !(await wide.locator('dialog[open]').count()) && (await wide.locator('.reminder').count()))
    for (const p of [app, part]) p.problems = p.problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p))
    for (const p of [app, part, tab, plain, full, wide]) quiet(p)
  },
}
await suites[only]().catch((e) => check(`${only} ran to the end`, false, e.message.slice(0, 600) + (e.stack.match(/ui\.mjs:\d+/g) ?? []).join(' ')))
mkdirSync('test/out/ui', { recursive: true })
writeFileSync(`test/out/ui/${only}${engine === 'chromium' ? '' : '-' + engine}.json`, JSON.stringify(results))
console.log(`${only}: ${results.filter((r) => r.ok).length}/${results.length}`)
await browser.close(); process.exit(0)
