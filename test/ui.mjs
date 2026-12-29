// Checks the production build in real Chrome: node test/ui.mjs <looks|motion|flows|edits|app|native|offline>. Build first.
// DIST=folder checks another build, such as an older release.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'
const only = process.argv[2]
const server = await preview({ build: { outDir: process.env.DIST ?? 'dist' }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'chrome' })
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail) }); if (!ok) console.log('FAIL', name, detail) }
const files = (...n) => n.map((f) => 'test/out/fixtures/' + f)
async function open({ start, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...options })
  if (start) await context.addInitScript(start)
  const page = await context.newPage()
  page.problems = []
  page.on('pageerror', (e) => page.problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') page.problems.push(m.text()) })
  page.outside = []
  context.on('request', (r) => { if (!r.url().startsWith(url) && !/^(blob|data):/.test(r.url())) page.outside.push(r.url()) })
  await page.goto(url)
  await page.waitForSelector('h1')
  return page
}
const add = async (page, ...n) => { await page.setInputFiles('input[type=file]', files(...n)); await page.waitForTimeout(400) }
const clean = async (page, ...n) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choose photos or videos' }).click()])
  await chooser.setFiles(files(...n)); await page.waitForTimeout(600)
}
const style = (page, sel, prop) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el)[p], prop)
/** Picks a format through the full list: for every file, or with `i`, for one row. */
const pick = async (page, word, i) => {
  await (i === undefined ? page.locator('.tile-more') : page.locator('.capsule-to').nth(i)).click()
  await page.locator('.menu input').fill(word); await page.keyboard.press('Enter'); await page.waitForTimeout(300)
}
const showAll = (page) => page.getByRole('button', { name: /Show all \d+ settings/ }).click()
const convertAll = async (page) => { await page.locator('.button-pour').click(); await page.waitForSelector('[data-phase=done]', { timeout: 60000 }) }

const suites = {
  async looks() {
    const audit = async (page, name) => {
      const w = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }))
      check(`${name}: nothing scrolls sideways`, w.s <= w.c, `${w.s} > ${w.c}`)
      const small = await page.evaluate(() => {
        const bad = new Set()
        const walk = document.createTreeWalker(document.querySelector('dialog[open]') ?? document.body, NodeFilter.SHOW_TEXT)
        for (let n; (n = walk.nextNode());) {
          if (!n.data.trim() || !n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || /SCRIPT|STYLE|NOSCRIPT|OPTION/.test(n.parentElement.tagName)) continue
          const s = getComputedStyle(n.parentElement)
          if (parseFloat(s.fontSize) < 14 && +s.fontWeight < 600 || +s.fontWeight < 400) bad.add(`${s.fontSize}/${s.fontWeight} ${n.data.trim().slice(0, 20)}`)
        }
        return [...bad]
      })
      check(`${name}: no thin small text`, !small.length, small.join(', '))
      const lines = await page.evaluate(() => [...document.querySelectorAll('button, .button')].filter((b) => b.checkVisibility() && !b.matches('.tile, .shortcuts button, .details-head')).filter((b) => { const t = []; const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const r = document.createRange(); r.selectNodeContents(w.currentNode); t.push(...[...r.getClientRects()].filter((x) => x.width > 2 && x.height > 8)) } return t.length && Math.max(...t.map((x) => x.top)) - Math.min(...t.map((x) => x.top)) > 16 }).map((b) => b.textContent))
      check(`${name}: buttons stay on one line`, !lines.length, lines.join(', '))
    }
    const wcag = async (page, name) => {
      await page.waitForTimeout(900)
      // Read through the debugger, so the content policy stays on.
      await page.evaluate(axe)
      const r = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
      check(`${name}: axe`, !r.violations.length, r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`).join('\n   '))
    }
    await Promise.all(['light', 'dark'].map(async (colorScheme) => {
      const page = await open({ colorScheme })
      check(`${colorScheme}: theme follows the system`, (await page.evaluate(() => document.documentElement.dataset.theme)) === colorScheme)
      for (const width of [320, 375, 480, 735, 834, 1068, 1440, 1920]) { await page.setViewportSize({ width, height: 860 }); await page.waitForTimeout(150); await audit(page, `${colorScheme} home ${width}`) }
      await page.setViewportSize({ width: 1280, height: 860 })
      await wcag(page, `${colorScheme} home`)
      await add(page, 'jpg.jpg', 'docx.docx', 'mp3.mp3')
      await wcag(page, `${colorScheme} queue`)
      await page.locator('.capsule-to').first().click()
      await wcag(page, `${colorScheme} menu`)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      await pick(page, 'png', 0)
      await page.getByRole('button', { name: /Settings for jpg/ }).click()
      await page.waitForSelector('.compare img', { timeout: 30000 })
      await wcag(page, `${colorScheme} sheet`)
      for (const width of [320, 375, 834, 1440]) { await page.setViewportSize({ width, height: 800 }); await page.waitForTimeout(200); await audit(page, `${colorScheme} sheet ${width}`) }
      await page.keyboard.press('Escape')
      await page.waitForTimeout(400)
      for (const width of [320, 375, 834, 1440]) { await page.setViewportSize({ width, height: 800 }); await page.waitForTimeout(200); await audit(page, `${colorScheme} queue ${width}`) }
      await page.setViewportSize({ width: 1280, height: 860 })
      await convertAll(page)
      await wcag(page, `${colorScheme} done`)
      for (const width of [320, 375, 834, 1440]) { await page.setViewportSize({ width, height: 800 }); await page.waitForTimeout(200); await audit(page, `${colorScheme} done ${width}`) }
      await page.getByRole('button', { name: 'Start over' }).click()
      await add(page, 'jpg.jpg')
      await wcag(page, `${colorScheme} one file`)
      for (const width of [320, 375, 834, 1440]) { await page.setViewportSize({ width, height: 800 }); await page.waitForTimeout(200); await audit(page, `${colorScheme} one file ${width}`) }
      check(`${colorScheme}: no errors on the page`, !page.problems.length, page.problems.join(' | '))
    }))
    const page = await open()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    check('focus ring is kept', (await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)) === 'solid')
    check('slashed zeros in code', /zero/.test(await style(page, '.formats code', 'fontFeatureSettings')))
    const hang = await page.evaluate(() => { const q = document.querySelector('.quote code').childNodes[1]; const r = document.createRange(); r.setStart(q, 0); r.setEnd(q, 1); return r.getBoundingClientRect().left - document.querySelector('.quote figcaption').getBoundingClientRect().left })
    check('quote mark hangs outside the text edge', Math.abs(hang) < 3, hang)
    const hues = await page.evaluate(() => { const s = getComputedStyle(document.documentElement); return ['--bg-alt', '--text', '--text-2', '--divider', '--fill', '--fill-strong'].map((k) => { const n = parseInt(s.getPropertyValue(k).trim().slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); return Math.round(60 * (mx === g ? 2 + (b - r) / d : mx === r ? ((g - b) / d) % 6 : 4 + (r - g) / d)) }) })
    check('greys share one hue', Math.max(...hues) - Math.min(...hues) <= 12, hues)
    const css = readFileSync('src/styles/app.css', 'utf8')
    const tall = [...css.matchAll(/ height: ([^;]*\dvh[^;]*); height: ([^;]*);/g)]
    check('full screens use svh, and vh only just before it for old engines', tall.length === 4 && tall.every(([, old, now]) => old.replace('vh', 'svh') === now) && (css.match(/ height: [^;]*\dvh/g) ?? []).length === 4, tall.length)
    const html = readFileSync('dist/index.html', 'utf8')
    check('share image and description are set', /og:image/.test(html) && /name="description"/.test(html) && (await page.request.get(url + 'og.png')).headers()['content-type'] === 'image/png')
  },

  async motion() {
    const page = await open()
    await add(page, 'jpg.jpg', 'png.png', 'webp.webp')
    await pick(page, 'avif')
    // The numbers match the list of transitions that was asked for.
    const row = page.locator('.job').first()
    await page.getByRole('button', { name: /Settings for jpg/ }).click()
    await showAll(page)
    await page.waitForTimeout(700)
    const sw = page.locator('.sheet .switch').first()
    const box = await sw.boundingBox()
    await page.mouse.move(box.x + 12, box.y + 16); await page.mouse.down(); await page.waitForTimeout(350)
    const pressed = await sw.evaluate((e) => { const s = getComputedStyle(e, '::after'); return [s.width, s.height] })
    await page.mouse.up()
    check('toggle squash', parseFloat(pressed[0]) > 28 && parseFloat(pressed[1]) < 25, pressed)
    const tabs = page.locator('.sheet [role=tab]')
    const x = () => page.locator('.sheet .tabs-pill').first().evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).e)
    const a = await x()
    await tabs.nth(2).click()
    await page.waitForTimeout(60)
    const mid = await x()
    await page.waitForTimeout(800)
    const b = await x()
    check('tap pill glide', a < mid && mid < b, [a, mid, b])
    await page.keyboard.press('Escape'); await page.waitForTimeout(400)

    check('skeleton handoff', await row.locator('.thumb[data-shown] img').count() === 1 && /blur/.test(readFileSync('src/styles/app.css', 'utf8')))
    await page.locator('.capsule-to').first().click()
    const origin = await style(page, '.menu', 'transformOrigin')
    const place = await page.evaluate(() => { const c = document.querySelector('.capsule-to').getBoundingClientRect(), m = document.querySelector('.menu'); return c.left + c.width / 2 - m.offsetLeft })
    check('origin aware menu', Math.abs(parseFloat(origin) - place) < 2, `${origin} vs ${place}`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(300)

    check('nothing to drag until order matters', await page.locator('.grip').count() === 0)
    await page.locator('.tile', { hasText: 'PDF' }).click()
    await page.locator('.join .switch').check()
    const grip = await page.locator('.grip').first().boundingBox()
    await page.mouse.move(grip.x + 10, grip.y + 20); await page.mouse.down()
    let lean = 0
    for (let i = 1; i <= 12; i++) { await page.mouse.move(grip.x + 10, grip.y + 20 + i * 12); await page.waitForTimeout(16); lean = Math.max(lean, Math.abs(await page.locator('[data-lifted]').evaluate((e) => { const m = new DOMMatrix(getComputedStyle(e).transform); return Math.atan2(m.b, m.a) * 57.3 }))) }
    await page.mouse.up(); await page.waitForTimeout(500)
    check('velocity tilt', lean > 0.4 && lean < 12, lean)
    check('dragging reorders', !(await page.locator('.job-name').first().textContent()).startsWith('jpg'), await page.locator('.job-name').allTextContents())

    await page.locator('.join .switch').uncheck()
    const pour = await page.locator('.button-pour').boundingBox()
    await page.mouse.move(pour.x + pour.width / 2 + 40, pour.y - 14); await page.waitForTimeout(500)
    check('magnetic button', parseFloat((await page.locator('.button-pour').evaluate((e) => e.style.translate)) || 0) > 1, await page.locator('.button-pour').evaluate((e) => e.style.translate))
    await page.locator('.button-pour').click()
    check('button to progress', (await page.locator('.button-pour').getAttribute('data-phase')) === 'working')
    await page.waitForSelector('[data-phase=done]', { timeout: 60000 })
    check('button hands over the files', /Download 3 files/.test(await page.locator('.button-pour').textContent()))

    await page.getByRole('button', { name: 'Start over' }).click(); await page.waitForTimeout(300)
    check('start over goes back to the start', await page.locator('.job').count() === 0 && await page.locator('.start').isVisible())
    await page.locator('.toast button').click(); await page.waitForTimeout(300)
    check('and undo brings the finished files back', await page.locator('.job[data-status=done]').count() === 3)
    const names = await page.locator('.job-name').allTextContents()
    await page.locator('.job-remove').nth(1).click(); await page.locator('.toast button').click(); await page.waitForTimeout(200)
    check('undo puts one file back in its place', (await page.locator('.job-name').allTextContents()).join() === names.join())
    await page.locator('.brand').click(); await page.waitForTimeout(300)

    const search = page.locator('.search')
    const before = (await search.boundingBox()).width
    await search.locator('button').click(); await page.waitForTimeout(800)
    check('search expand', (await search.boundingBox()).width > before * 4 && await search.locator('input').evaluate((e) => e === document.activeElement))
    await search.locator('input').fill('heic')
    check('search finds a format', (await page.locator('.formats li').count()) >= 1)
    const heart = page.locator('.formats .heart').first()
    const wave = () => heart.locator('.heart-wave').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).f)
    const low = await wave(); await heart.click(); await page.waitForTimeout(250); const rising = await wave(); await page.waitForTimeout(800); const full = await wave()
    check('liquid heart', low > rising && rising > full && full <= 0, [low, rising, full])

    // Frame rate while everything on the page moves at once, and while video converts.
    const frames = (ms) => page.evaluate((ms) => new Promise((ok) => { const t = [], end = performance.now() + ms; const f = (n) => { t.push(n); n < end ? requestAnimationFrame(f) : ok(t) }; requestAnimationFrame(f) }), ms).then((t) => { const d = t.slice(1).map((v, i) => v - t[i]).sort((p, q) => p - q); return { fps: 1000 / (d.reduce((p, q) => p + q, 0) / d.length), slow: d[Math.floor(d.length * 0.99)] } })
    await page.evaluate(() => scrollTo(0, 0))
    const rack = await page.locator('.start').boundingBox()
    let moving = true
    const sweep = (async () => { for (let i = 0; moving; i++) { await page.mouse.move(rack.x + (Math.sin(i / 6) * 0.5 + 0.5) * rack.width, rack.y + 100); await page.waitForTimeout(8) } })()
    const f1 = await frames(2500); moving = false; await sweep
    check('start screen: at least 24 frames a second', f1.fps > 24 && f1.slow < 42, `${f1.fps.toFixed(0)} fps, slowest 1% ${f1.slow.toFixed(0)} ms`)
    await add(page, 'mp4.mp4', 'png.png', 'docx.docx')
    await page.locator('.button-pour').click()
    const f2 = await frames(3000)
    check('while converting: at least 24 frames a second', f2.fps > 24, `${f2.fps.toFixed(0)} fps, slowest 1% ${f2.slow.toFixed(0)} ms`)
    results.push({ name: 'frames', ok: true, detail: `hero ${f1.fps.toFixed(0)} fps, converting ${f2.fps.toFixed(0)} fps` })

    const calm = await open({ reducedMotion: 'reduce' })
    await add(calm, 'jpg.jpg')
    check('reduced motion turns animation off', parseFloat(await style(calm, '.button', 'transitionDuration')) < 0.001)
    await convertAll(calm)
    check('reduced motion still converts', await calm.locator('.job[data-status=done]').count() === 1)
  },

  async flows() {
    {
      // Several archives at once used to hang about one time in three.
      const page = await open()
      let hung = 0
      for (let i = 0; i < 12; i++) {
        await page.reload()
        await add(page, 'tgz.tar.gz', 'tbz.tar.bz2', 'zip.zip', '7z.7z', 'tar.tar')
        await page.locator('.button-pour').click()
        await page.waitForSelector('[data-phase=done]', { timeout: 10000 }).catch(() => hung++)
      }
      check('five archives at once, twelve times', !hung, `${hung} hung`)
      await page.context().close()
    }
    const page = await open()
    check('page is isolated, so video uses every core', await page.evaluate(() => crossOriginIsolated))
    await add(page, 'jpg.jpg', 'png.png', 'docx.docx')
    check('every format they share is offered', (await page.locator('.tile').allTextContents()).some((t) => /PNG/.test(t)))
    await page.locator('.tile', { hasText: 'PDF' }).click()
    check('one choice sets every file', (await page.locator('.capsule-to').allTextContents()).every((t) => /PDF/.test(t)), await page.locator('.capsule-to').allTextContents())
    await page.locator('.join .switch').check()
    await convertAll(page)
    await page.waitForFunction(() => document.querySelector('.button-pour').textContent === 'Download', null, { timeout: 15000 })
    const [d1] = await Promise.all([page.waitForEvent('download'), page.locator('.button-pour').click()])
    const pdf = readFileSync(await d1.path())
    check('joined PDF downloads', d1.suggestedFilename() === 'Joined.pdf' && pdf.subarray(0, 4).toString() === '%PDF' && pdf.length > 5000, `${d1.suggestedFilename()} ${pdf.length}`)

    await page.reload(); await page.waitForSelector('h1')
    await add(page, 'jpg.jpg', 'png.png', 'mp4.mp4', 'xlsx.xlsx', 'mp3.mp3', 'zip.zip', 'ttf.ttf')
    check('files with nothing in common say so', await page.getByText('can’t share one format').isVisible() && await page.locator('.tile').count() === 0)
    await pick(page, 'webm', 2)
    await convertAll(page)
    const states = await page.locator('.job').evaluateAll((l) => l.map((e) => e.dataset.status))
    check('one file of each kind converts together', states.every((s) => s === 'done'), states)
    const [d2] = await Promise.all([page.waitForEvent('download'), page.locator('.button-pour').click()])
    check('several files download as one ZIP', readFileSync(await d2.path()).subarray(0, 2).toString() === 'PK' && d2.suggestedFilename() === 'Decant.zip')
    await page.getByRole('button', { name: /View mp4/ }).click()
    await page.waitForFunction(() => document.querySelector('.sheet video')?.readyState >= 2, null, { timeout: 8000 })
    check('converted video plays in the sheet', true)
    await page.keyboard.press('Escape'); await page.waitForTimeout(400)

    check('no file or request left the device', !page.outside.length, page.outside.join(' '))
    check('no errors on the page', !page.problems.length, [...new Set(page.problems)].join(' | '))
  },

  async edits() {
    const page = await open()
    await add(page, 'png.png', 'jpg.jpg')
    await pick(page, 'webp', 0); await pick(page, 'webp', 1)
    await page.getByRole('button', { name: /Settings for png/ }).click()
    await page.waitForSelector('.compare img')
    const slider = page.locator('.sheet .row-range input').first()
    const size = async () => page.locator('.preview-size').textContent()
    const s1 = await size()
    await slider.focus(); await page.keyboard.press('Home')
    await page.waitForFunction((t) => document.querySelector('.preview-size').textContent !== t && document.querySelector('.preview').getAttribute('aria-busy') === 'false', s1, { timeout: 10000 })
    check('preview shows the real new size', (await size()) !== s1, `${s1} / ${await size()}`)
    await page.getByRole('button', { name: 'Use for 2 files' }).click()
    check('settings copy to the other files', /2 files/.test(await page.locator('.toast').textContent()))
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    check('reset restores the defaults', await page.getByRole('button', { name: 'Reset', exact: true }).isDisabled())
    await page.keyboard.press('Escape'); await page.waitForTimeout(700)
    check('focus returns to the opener', /Settings for png/.test(await page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? '')))

    // A size chosen on the main screen is the size that comes out.
    await page.reload(); await page.waitForSelector('h1')
    await page.setInputFiles('input[type=file]', files('rich-png.png', 'rich-jpg.jpg')); await page.waitForTimeout(300)
    await page.locator('.tile', { hasText: 'PDF' }).click()
    await page.locator('.size-rows').getByRole('radio', { name: 'Exact' }).click()
    await page.locator('.size-rows').getByRole('radio', { name: 'KB' }).click()
    await page.locator('.size-rows input.field').fill('4')
    await convertAll(page)
    const sizes = await page.locator('.job-meta').allTextContents()
    check('every file meets the size chosen for all', sizes.length === 2 && sizes.every((t) => parseFloat(t) <= 4 && / KB|^\d+ B/.test(t)), sizes)
    await page.reload(); await page.waitForSelector('h1')
    await add(page, 'mp3.mp3')
    check('no size choice where it would do nothing', await page.locator('.size-rows').count() === 0)
    await page.locator('.tile', { hasText: 'M4A' }).click()
    await page.locator('.size-rows').getByRole('radio', { name: 'Exact' }).click()
    await page.locator('.size-rows').getByRole('button', { name: '50%' }).click()
    check('quick picks measure against the original', Math.abs(Number(await page.locator('.size-rows input.field').inputValue()) - 12.9) < 0.6, await page.locator('.size-rows input.field').inputValue())

    await page.locator('.tile', { hasText: 'OGG' }).click()
    check('and the size survives a change of format', await page.locator('.size-rows input.field').isVisible() && await page.locator('.size-rows').getByRole('radio', { name: 'KB' }).isChecked())

    // A locked ZIP opens with its password and nothing else.
    await page.reload(); await page.waitForSelector('h1')
    await add(page, 'zip.zip')
    await pick(page, 'zip')
    await page.getByRole('button', { name: /Settings for zip/ }).click()
    await page.getByLabel(/Lock with password/).fill('test-only'); await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    await convertAll(page)
    const [locked] = await Promise.all([page.waitForEvent('download'), page.locator('.button-pour').click()])
    await locked.saveAs('test/out/locked.zip')
    check('locked ZIP hides its contents', !readFileSync('test/out/locked.zip').includes('Decant sample'))
    const outcomes = []
    for (const word of ['', 'wrong', 'test-only']) {
      await page.reload(); await page.waitForSelector('h1')
      await page.setInputFiles('input[type=file]', 'test/out/locked.zip'); await page.waitForTimeout(300)
      await page.getByRole('button', { name: /Settings for locked/ }).click()
      await page.getByLabel(/To open/).fill(word); await page.keyboard.press('Escape'); await page.waitForTimeout(400)
      await page.locator('.button-pour').click()
      await page.waitForSelector('.job[data-status=done], .job[data-status=error]', { timeout: 15000 })
      outcomes.push(await page.locator('.job').getAttribute('data-status'))
    }
    check('only the right password opens it', outcomes.join() === 'error,error,done', outcomes)

    writeFileSync('test/out/broken.png', 'not a picture'); writeFileSync('test/out/old.doc', 'x'); writeFileSync('test/out/empty.jpg', '')
    await page.reload(); await page.waitForSelector('h1')
    await page.setInputFiles('input[type=file]', ['test/out/broken.png', 'test/out/old.doc', 'test/out/empty.jpg']); await page.waitForTimeout(300)
    check('an unreadable format is refused in words', /old\.doc|\.docx/.test(await page.locator('.toast').textContent()), await page.locator('.toast').textContent())
    await page.locator('.button-pour').click(); await page.waitForTimeout(3500)
    const errors = await page.locator('.job-error').allTextContents()
    check('broken files say so in plain words', errors.length === 2 && !errors.some((e) => / @ |undefined|\.c\//.test(e)), errors)
    results.push({ name: 'error wording', ok: true, detail: errors.join(' / ') })
    check('a retry is offered', /Try again/.test(await page.locator('.button-pour').textContent()))

    // Cancelling a long job frees the page.
    await page.reload(); await page.waitForSelector('h1')
    await add(page, 'rich-mp4.mp4')
    await pick(page, 'webm')
    // The sample can finish in a tenth of a second, so Stop is pressed from inside the page.
    await page.evaluate(async () => { const b = document.querySelector('.button-pour'); b.click(); await new Promise((r) => setTimeout(r, 20)); b.click() }); await page.waitForTimeout(100)
    { const phase = await page.locator('.button-pour').getAttribute('data-phase'); check('stop returns to ready', phase === 'ready', phase) }
    await convertAll(page)
    check('and it converts after a stop', await page.locator('.job[data-status=done]').count() === 1)
    check('no file or request left the device', !page.outside.length, page.outside.join(' '))
    check('no errors on the page', !page.problems.length, [...new Set(page.problems)].join(' | '))
  },

  /** The Android app: the page with the app's own functions present, used with a finger. */
  async app() {
    const page = await open({ viewport: { width: 412, height: 880 }, isMobile: true, hasTouch: true, start: () => {
      window.told = []
      window.DecantAndroid = { create: (n) => n, write: () => true, finish: (_, good) => good, open: (f) => window.told.push(`open ${f}`), feel: (k) => window.told.push(k), bars() {}, back() {}, awake() {}, share() {}, received: () => '{"files":[]}', version: () => '0' }
    } })
    const cdp = await page.context().newCDPSession(page)
    const hold = async (locator) => {
      await locator.scrollIntoViewIfNeeded(); await page.waitForTimeout(400)
      const b = await locator.boundingBox()
      await cdp.send('Input.synthesizeTapGesture', { x: b.x + Math.min(40, b.width / 2), y: b.y + b.height / 2, duration: 900, gestureSourceType: 'touch' })
      return page.evaluate(() => getSelection().toString())
    }
    const tapped = new Set(), still = new Set()
    const screen = async (name) => {
      await page.waitForTimeout(700)
      const found = await page.evaluate(() => {
        const top = document.querySelector('dialog[open], .menu') ?? document.body, flash = new Set(), text = new Set(), seen = new Set()
        for (const el of [top, ...top.querySelectorAll('*')]) {
          if (!el.checkVisibility?.({ visibilityProperty: true })) continue
          const s = getComputedStyle(el), id = el.tagName.toLowerCase() + '.' + (el.getAttribute('class') ?? '').split(' ').join('.')
          if (!/, 0\)$/.test(s.webkitTapHighlightColor)) flash.add(id)
          if (s.userSelect !== 'none' && !el.matches('input, pre') && [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) text.add(id)
          // One of each kind is pressed below.
          if (el.matches('button:not(:disabled), a[href]:not(.skip-link), select, .menu-item, input.switch, .start, .join') && !seen.has(id)) { seen.add(id); el.dataset.press = `${seen.size}` }
        }
        return { flash: [...flash], text: [...text], press: seen.size }
      })
      check(`${name}: no flash on a tap`, !found.flash.length, `${found.flash.length}: ${found.flash.slice(0, 6)}`)
      check(`${name}: no selectable labels`, !found.text.length, `${found.text.length}: ${found.text.slice(0, 6)}`)
      for (let i = 1; i <= found.press; i++) {
        const el = page.locator(`[data-press="${i}"]`)
        await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(80)
        const box = await el.boundingBox(), kind = await el.evaluate((e) => `${e.tagName.toLowerCase()} ${e.className}`)
        const clip = { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(412 - Math.max(0, box.x), box.width), height: Math.min(300, box.height) }
        const before = await page.screenshot({ clip })
        // Pressed through the debugger, so nothing is opened by letting go.
        const { root } = await cdp.send('DOM.getDocument'); await cdp.send('CSS.enable')
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-press="${i}"]` })
        await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['active'] }); await page.waitForTimeout(260)
        const after = await page.screenshot({ clip })
        await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] }); await page.waitForTimeout(260)
        tapped.add(kind); if (before.equals(after)) still.add(kind)
      }
      await page.evaluate(() => document.querySelectorAll('[data-press]').forEach((e) => delete e.dataset.press))
    }
    await screen('home')
    check('holding a finger on the title selects nothing', !(await hold(page.locator('h1'))), await page.evaluate(() => getSelection().toString()))
    for (const tab of ['Clean', 'Formats', 'Settings']) { await page.locator('.tab-bar button', { hasText: tab }).tap(); await screen(tab.toLowerCase()) }
    await page.locator('.tab-bar button').first().tap(); await page.waitForTimeout(400)
    check('no website parts in the app', !(await page.locator('a[href^="#"], .nav, .footer, #privacy').count()))
    await page.evaluate(() => scrollTo(0, 0))
    await add(page, 'rich-jpg.jpg')
    await screen('one file')
    check('holding a finger on a file name selects nothing', !(await hold(page.locator('.job-name'))))
    await page.locator('.tile-more').tap(); await screen('all formats')
    await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    check('no ring around a button after Back closes a list', (await style(page, '.tile-more', 'outlineStyle')) === 'none')
    await page.locator('.tile', { hasText: 'PDF' }).tap()
    check('choosing gives a tick', (await page.evaluate(() => window.told)).includes('tick'))
    await page.getByRole('button', { name: /^Settings for/ }).tap(); await page.waitForTimeout(600)
    const list = page.locator('.sheet select').first(), was = await list.inputValue()
    await list.tap(); await page.waitForTimeout(700)
    const shape = await list.evaluate((el) => { const o = el.options[1].getBoundingClientRect(); return { h: o.height, w: o.width, wide: innerWidth } })
    check('dropdowns open as a full-width sheet with large rows', shape.h >= 48 && shape.w > shape.wide * 0.9, JSON.stringify(shape))
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/list.png` })
    await page.touchscreen.tap(200, 60); await page.waitForTimeout(500)
    check('a tap outside closes the list and nothing else', await page.locator('dialog[open]').count() === 1 && await list.inputValue() === was)
    await list.tap(); await page.waitForTimeout(600); await list.locator('option').nth(1).tap(); await page.waitForTimeout(300)
    check('a tap on a row picks it', (await list.inputValue()) !== was, await list.inputValue())
    await showAll(page); await screen('settings')
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    await convertAll(page); await screen('done')
    check('finishing gives a buzz', (await page.evaluate(() => window.told)).includes('good'))
    await page.locator('.button-pour').tap(); await page.locator('.toast button', { hasText: 'Open' }).tap()
    check('a saved file can be opened from the message', (await page.evaluate(() => window.told)).some((t) => /^open .*pdf$/.test(t)))
    await page.evaluate(() => document.querySelector('[data-back]').click()); await page.waitForTimeout(300)
    check('Back returns to the start and offers Undo', await page.locator('.start').isVisible() && /Undo/.test(await page.locator('.toast').textContent()))
    await add(page, 'mp3.mp3')
    await page.getByRole('button', { name: /^Settings for/ }).tap(); await page.waitForSelector('.player')
    await screen('sound')
    await page.locator('.player-button').tap(); await page.waitForTimeout(900)
    check('the app’s own player plays', await page.locator('.sheet audio').evaluate((a) => a.currentTime > 0.2 && !a.controls))
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sound.png` })
    await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    await page.evaluate(() => { const s = document.documentElement.style; s.setProperty('--top', '40px'); s.setProperty('--bottom', '24px') })
    const fit = await page.evaluate(() => ({ title: document.querySelector('.bar-title').getBoundingClientRect().top, button: innerHeight - document.querySelector('.button-pour').getBoundingClientRect().bottom }))
    check('nothing hides under the phone’s bars', fit.title >= 40 && fit.button >= 24, JSON.stringify(fit))
    check('every control shows a press', !still.size, still.size ? `not ${[...still].join(', ')}` : tapped.size)
    check('no errors on the page', !page.problems.length, [...new Set(page.problems)].join(' | '))
  },

  /** What the Android app adds: its own places, Back, and files going in and out. The Android side is played by a stand-in. */
  async native() {
    const start = () => {
      window.told = []
      const say = (name) => (...a) => { window.told.push([name, ...a].join(' ')) }
      window.DecantAndroid = { create: (n, share) => { say('create')(n, share); return `content://x/${n}` }, write: () => true, finish: (_, good) => good, open: say('open'), share: say('share'), feel: say('feel'), awake: say('awake'), back: say('back'), bars() {}, version: () => '9.9',
        received: () => { const r = window.incoming ?? '{"files":[]}'; window.incoming = undefined; return r } }
    }
    const phone = { viewport: { width: 412, height: 880 }, isMobile: true, hasTouch: true, start }
    const last = (page, name) => page.evaluate((n) => window.told.findLast((t) => t.startsWith(n)), name)
    const back = async (page) => { const r = await page.evaluate(() => decantBack.go()); await page.waitForTimeout(500); return r }
    const place = (page) => page.locator('.tab-bar [aria-current]').textContent()

    const flows = async () => {
      const page = await open(phone)
      check('starts on Convert, and Back is left to Android', (await place(page)) === 'Convert' && (await last(page, 'back')) === 'back ', await last(page, 'back'))
      await page.evaluate(() => scrollTo(0, 200)); await page.waitForTimeout(150)
      const left = await page.evaluate(() => scrollY)
      await page.locator('.tab-bar button').nth(2).tap(); await page.waitForTimeout(400)
      check('a new place starts at its top', (await page.evaluate(() => scrollY)) === 0)
      await page.getByRole('textbox', { name: /Search formats/ }).fill('hei'); await page.waitForTimeout(200)
      check('the search field is always there and works', /HEIC/.test(await page.locator('.formats').textContent()))
      check('Back leads to the first place before leaving', (await last(page, 'back')) === 'back screen' && (await back(page)) === 'done' && (await place(page)) === 'Convert')
      check('a place is found as it was left', left > 20 && (await page.evaluate(() => scrollY)) === left, left)
      check('then Back leaves', (await back(page)) === 'leave')

      await page.locator('.tab-bar button').nth(3).tap(); await page.waitForTimeout(300)
      const theme = () => page.evaluate(() => document.documentElement.dataset.theme)
      const saved = () => page.evaluate(() => localStorage.getItem('theme-mode'))
      await page.getByRole('radio', { name: 'Dark' }).tap(); await page.waitForTimeout(800)
      check('Dark is kept', (await theme()) === 'dark' && (await saved()) === 'dark')
      check('the phone’s bars get the color of the page', await page.evaluate(() => { const c = document.createElement('i'); c.style.color = document.querySelector('meta[name=theme-color]').content; document.body.append(c); const r = getComputedStyle(c).color; c.remove(); return r === getComputedStyle(document.body).backgroundColor }))
      await page.getByRole('radio', { name: 'Match phone' }).tap(); await page.waitForTimeout(800)
      check('Match phone goes back to the phone’s theme', (await theme()) === 'light' && (await saved()) === null)
      await page.evaluate(() => decantNight(true)); await page.waitForTimeout(800)
      check('and follows when the phone turns dark', (await theme()) === 'dark')
      await page.evaluate(() => decantNight(false)); await page.waitForTimeout(800)
      check('settings show the version', /9\.9/.test(await page.locator('.block').textContent()))

      // Files from another app.
      await page.route('**/received/0', (r) => r.fulfill({ path: files('rich-jpg.jpg')[0], contentType: 'application/octet-stream' }))
      await page.route('**/received/1', (r) => r.fulfill({ status: 404 }))
      await page.evaluate(() => { window.incoming = JSON.stringify({ files: [{ path: '/received/0', name: 'Holiday.jpg', type: 'image/jpeg' }], to: 'webp' }); return decantReceive() }); await page.waitForTimeout(500)
      check('a file from another app arrives with its name', (await page.locator('.job-name').textContent()) === 'Holiday.jpg')
      check('a shortcut picks the format', /WEBP/.test(await page.locator('.tile[aria-pressed=true]').textContent()))
      check('the tab bar steps aside while files are open', !(await page.locator('.tab-bar').count()))
      await page.evaluate(() => { window.incoming = JSON.stringify({ files: [{ path: '/received/1', name: 'Gone.jpg', type: 'image/jpeg' }] }); return decantReceive() }); await page.waitForTimeout(300)
      check('a file that was taken back is explained', /could not be opened/.test(await page.locator('.toast').textContent()) && (await page.locator('.job').count()) === 1)

      // Back closes the top layer only, and a sheet gives way first.
      for (const [name, open, sheet] of [['the format list', () => page.locator('.tile-more').tap(), '.menu'], ['settings', () => page.getByRole('button', { name: /^Settings for/ }).tap(), 'dialog[open]']]) {
        await open(); await page.waitForTimeout(700)
        const told = await last(page, 'back')
        const width = () => page.locator(sheet).evaluate((e) => e.getBoundingClientRect().width)
        const full = await width()
        await page.evaluate(() => decantBack.move(1)); const pulled = await width()
        await page.evaluate(() => decantBack.cancel()); await page.waitForTimeout(800)
        check(`${name} follows the Back gesture and returns`, told === 'back sheet' && Math.abs(pulled / full - 0.9) < 0.01 && (await width()) === full, `${told} ${full} ${pulled} ${await width()}`)
        await back(page)
        check(`Back closes ${name} and keeps the file`, !(await page.locator(sheet).count()) && (await page.locator('.job').count()) === 1 && (await last(page, 'back')) === 'back screen', await last(page, 'back'))
      }
      await page.getByRole('button', { name: /^Settings for/ }).tap(); await page.waitForTimeout(600)
      await page.locator('.sheet select').first().tap(); await page.waitForTimeout(500)
      check('Back asks for a real key when a dropdown is open', (await page.evaluate(() => decantBack.go())) === 'key')
      await page.keyboard.press('Escape'); await page.waitForTimeout(300)
      check('and the sheet stays', (await page.locator('dialog[open]').count()) === 1)
      await back(page)

      // The picked picture travels, the screen stays on, and the result can be sent on.
      const seen = page.evaluate(() => new Promise((ok) => { const from = performance.now(); const look = () => { const names = document.getAnimations().map((a) => a.effect?.pseudoElement ?? '').filter((n) => n.includes('(made)')); if (names.length) ok(true); else if (performance.now() - from > 4000) ok(false); else requestAnimationFrame(look) }; look() }))
      await page.locator('.button-pour').tap()
      check('the picked format travels to the next screen', await seen)
      await page.waitForSelector('[data-phase=done]', { timeout: 60000 }); await page.waitForTimeout(400)
      const awake = await page.evaluate(() => window.told.filter((t) => t.startsWith('awake')))
      check('the screen stays on while converting, and not after', awake.includes('awake true') && awake.at(-1) === 'awake false', awake)
      await page.getByRole('button', { name: 'Share' }).tap(); await page.waitForTimeout(500)
      check('Share hands the file to Android without saving it', (await last(page, 'create')) === 'create Holiday.webp true' && (await last(page, 'share')) === 'share ["content://x/Holiday.webp"]', `${await last(page, 'create')} ${await last(page, 'share')}`)
      check('Back returns to the start and offers Undo', (await back(page)) === 'done' && (await place(page)) === 'Convert' && /Undo/.test(await page.locator('.toast').textContent()))
      check('no errors in the app', !page.problems.filter((p) => !/404/.test(p)).length, page.problems.join(' | '))
    }

    const shapes = async (colorScheme) => {
      const page = await open({ ...phone, colorScheme })
      await page.evaluate(axe)
      const look = async (name) => {
        await page.waitForTimeout(700)
        const r = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
        check(`${colorScheme} ${name}: axe`, !r.violations.length, r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`).join('\n   '))
        // Android asks for 48, and counts the space around a control that also takes the tap.
        const small = await page.evaluate(() => [...([...document.querySelectorAll('dialog[open], .menu')].at(-1) ?? document).querySelectorAll('button:not(:disabled), a[href], select, input:not([type=file]), .menu-item')].filter((e) => e.checkVisibility()).map((e) => [e, (e.closest('.tabs, .join, .compare') ?? e).getBoundingClientRect()]).map(([e, b]) => [e, { width: b.width, height: Math.max(b.height, parseFloat(getComputedStyle(e, '::before').height) || 0) }]).filter(([, b]) => Math.min(b.width, b.height) < 47.5).map(([e, b]) => `${e.className || e.type} ${Math.round(b.width)}x${Math.round(b.height)}`))
        check(`${colorScheme} ${name}: nothing smaller than 48 to press`, !small.length, [...new Set(small)].join(', '))
        for (const [width, height] of [[320, 640], [880, 412], [1280, 800], [412, 880]]) {
          await page.setViewportSize({ width, height }); await page.waitForTimeout(120)
          const w = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
          check(`${colorScheme} ${name} ${width}: nothing scrolls sideways`, w <= 0, w)
        }
      }
      await look('convert')
      for (const [i, n] of [[1, 'clean'], [2, 'formats'], [3, 'settings']]) { await page.locator('.tab-bar button').nth(i).tap(); await look(n) }
      await add(page, 'jpg.jpg'); await look('one file')
      await page.locator('.tile-more').tap(); await look('all formats'); await back(page)
      await page.getByRole('button', { name: /^Settings for/ }).tap(); await page.waitForSelector('.compare img, .preview-stage > img', { timeout: 30000 }); await look('file settings'); await back(page)
      await convertAll(page); await look('done')
      await add(page, 'docx.docx', 'mp3.mp3'); await look('several files')
      await back(page)
      await page.locator('.tab-bar button').nth(1).tap(); await page.waitForTimeout(400)
      await clean(page, 'jpg.jpg', 'png.png', 'mp4.mp4'); await look('files to clean')
      await page.locator('.job').first().getByRole('button', { name: /^Details of/ }).tap(); await page.waitForSelector('.compare img, .preview-stage > img', { timeout: 30000 }); await look('details of a file'); await back(page)
      await convertAll(page); await look('cleaned')
    }
    /** Clean is a place of its own: what is added there gets cleaned, not converted. */
    const cleaning = async () => {
      const page = await open(phone)
      check('Convert does not offer Clean as a format', !(await page.locator('.app').or(page.locator('main')).first().textContent()).includes('Clean'))
      await page.locator('.tab-bar button', { hasText: 'Clean' }).tap(); await page.waitForTimeout(400)
      await clean(page, 'jpg.jpg', 'mp4.mp4', 'docx.docx')
      check('a Word file is skipped, and it says why', (await page.locator('.job').count()) === 2 && /docx\.docx.*skipped/.test(await page.locator('.toast').textContent()))
      check('there is no format to pick', !(await page.locator('.capsule-to, .tile-more, .job select').count()))
      await page.getByRole('radio', { name: 'Location' }).first().tap(); await page.waitForTimeout(200)
      await page.locator('.job').first().getByRole('button', { name: /^Details of/ }).tap(); await page.waitForTimeout(700)
      check('what is chosen counts for every file', await page.locator('.sheet').getByRole('radio', { name: 'Location' }).isChecked())
      await back(page)
      await page.getByRole('radio', { name: 'Everything' }).first().tap()
      await convertAll(page); await page.waitForTimeout(300)
      check('a cleaned file is listed under its new name', /^photo-[0-9a-f]{8}\.jpg$/.test(await page.locator('.job-name').first().textContent()), await page.locator('.job-name').first().textContent())
      check('it says the files are clean', /files are clean/.test(await page.locator('.stage').textContent()), await page.locator('.stage').textContent())
      const made = () => page.evaluate(() => window.told.filter((t) => t.startsWith('create')))
      await page.locator('.button-pour').tap(); await page.waitForTimeout(1200)
      check('each photo and video is saved by itself, under a random name', (await made()).length === 2 && (await made()).every((t) => /(photo|video)-[0-9a-f]{8}\.(jpg|mp4)/.test(t)), await made())
      await back(page)
      check('Back leads to Clean, then to Convert', (await place(page)) === 'Clean' && (await back(page)) === 'done' && (await place(page)) === 'Convert')
      await page.route('**/received/0', (r) => r.fulfill({ path: files('jpg.jpg')[0], contentType: 'image/jpeg' }))
      await page.evaluate(() => { window.incoming = JSON.stringify({ files: [{ path: '/received/0', name: 'Holiday.jpg', type: 'image/jpeg' }], to: 'clean' }); return decantReceive() }); await page.waitForTimeout(600)
      check('“Clean with Decant” in the Share menu leads straight to cleaning', (await page.locator('.button-pour').textContent()).includes('Clean'))
      await back(page); await page.locator('.tab-bar button', { hasText: 'Clean' }).tap(); await page.waitForTimeout(400)
      // Only the location goes, so the app must not say that nothing is left.
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choose photos or videos' }).click()])
      await chooser.setFiles('test/out/clean/meta.jpg'); await page.waitForTimeout(900)
      check('a small file is read even while the screen slides in', /hidden details found/.test(await page.locator('.stage h1').textContent()), await page.locator('.stage h1').textContent())
      await page.getByRole('radio', { name: 'Location' }).first().tap(); await convertAll(page); await page.waitForTimeout(300)
      const said = await page.locator('.queue').textContent()
      check('what was kept is named, and the file is not called clean', /Kept .*camera/.test(said) && /is ready/.test(said) && !/is clean|Nothing left/.test(said), said)
      await page.getByRole('button', { name: /^View/ }).tap(); await page.waitForTimeout(700)
      await page.locator('.sheet-foot .button').tap(); await page.locator('.toast button', { hasText: 'Open' }).tap({ timeout: 5000 })
      check('a message over an open sheet can be pressed', (await last(page, 'open')) !== undefined)
      await back(page)
      const again = await open(phone)
      await again.locator('.tab-bar button', { hasText: 'Clean' }).tap(); await again.waitForTimeout(400); await clean(again, 'bmp.bmp'); await convertAll(again); await again.waitForTimeout(300)
      await again.getByRole('button', { name: /^View/ }).tap(); await again.waitForSelector('.verdict')
      check('a picture that was drawn again is not called unchanged', !/unchanged/.test(await again.locator('.verdict').textContent()))
    }
    /** The app is not a page to zoom. Only the picture is, by itself, with both sides together. */
    const zooming = async () => {
      const page = await open(phone), c = await page.context().newCDPSession(page)
      const touch = (type, ...points) => c.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
      const pinch = async (x, y, from, to) => {
        await touch('touchStart', [x - from, y], [x + from, y])
        for (let i = 1; i <= 10; i++) { const d = from + ((to - from) * i) / 10; await touch('touchMove', [x - d, y], [x + d, y]); await page.waitForTimeout(16) }
        await touch('touchEnd'); await page.waitForTimeout(600)
      }
      const whole = () => page.evaluate(() => visualViewport.scale)
      for (const n of [0, 1, 2, 3]) { await page.locator('.tab-bar button').nth(n).tap(); await page.waitForTimeout(400); await pinch(206, 400, 30, 150); check(`tab ${n + 1} does not zoom`, (await whole()) === 1, await whole()) }
      await page.locator('.tab-bar button').first().tap(); await page.waitForTimeout(400)
      // A large picture that no web view can show by itself, so its first look is a smaller copy.
      const W = 2400, H = 1600, head = Buffer.alloc(8 + 2 + 9 * 12 + 4)
      head.write('II'); head.writeUInt16LE(42, 2); head.writeUInt32LE(8, 4); head.writeUInt16LE(9, 8)
      ;[[256, W], [257, H], [258, 8], [259, 1], [262, 1], [273, head.length], [277, 1], [278, H], [279, W * H]].forEach(([tag, v], i) => { head.writeUInt16LE(tag, 10 + i * 12); head.writeUInt16LE(4, 12 + i * 12); head.writeUInt32LE(1, 14 + i * 12); head.writeUInt32LE(v, 18 + i * 12) })
      await page.setInputFiles('input[type=file]', { name: 'large.tiff', mimeType: 'image/tiff', buffer: Buffer.concat([head, Buffer.from({ length: W * H }, (_, i) => ((i % W) ^ (i / W)) & 255)]) }); await page.waitForTimeout(500)
      await page.locator('.tile', { hasText: 'JPG' }).tap()
      await pinch(206, 400, 30, 150); check('the file screen does not zoom', (await whole()) === 1)
      await page.getByRole('button', { name: /^Settings for/ }).tap(); await page.waitForSelector('.compare-before img', { timeout: 30000 }); await page.waitForTimeout(700)
      const see = () => page.evaluate(() => { const e = [...document.querySelectorAll('.compare')].at(-1), of = (k) => parseFloat(e.style.getPropertyValue(k)), i = [...e.querySelectorAll('img')]; return { s: of('--s'), x: of('--x'), cut: of('--cut'), same: new Set(i.map((n) => getComputedStyle(n).transform)).size === 1, wide: i.map((n) => n.naturalWidth) } })
      const middle = async () => { const b = await page.locator('.compare').last().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
      const drag = async (x, y, by) => { await touch('touchStart', [x, y]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [x + (by * i) / 8, y]); await page.waitForTimeout(16) } await page.waitForTimeout(120); await touch('touchEnd'); await page.waitForTimeout(600) }
      let [x, y] = await middle(), was = await see()
      await drag(x + 60, y, -50); let is = await see()
      check('at full view a drag anywhere moves the line', Math.abs(was.cut - 50 - is.cut) < 2 && is.s === 1, JSON.stringify([was, is]))
      await pinch(x, y, 30, 110); was = await see()
      check('two fingers zoom the picture, both sides alike, and nothing else', was.s > 3 && was.same && (await whole()) === 1, JSON.stringify(was))
      check('the line stays where it is', Math.abs(was.cut - is.cut) < 2, `${is.cut} ${was.cut}`)
      await page.waitForFunction(() => [...document.querySelectorAll('.compare img')].every((i) => i.naturalWidth === 2400), null, { timeout: 15000 }).catch(() => {})
      check('up close both sides are full size', (await see()).wide.every((w) => w === W), (await see()).wide)
      await drag(x + 60, y + 30, -40); is = await see()
      check('up close a drag moves the picture', is.x < was.x - 30 && Math.abs(is.cut - was.cut) < 2, JSON.stringify([was, is]))
      await drag(is.cut + 20, y, 40); check('and the line by its handle', (await see()).cut > is.cut + 30 && (await see()).x === is.x)
      is = await see(); await touch('touchStart', [x + 60, y + 30]); await page.waitForTimeout(600)
      check('holding shows the whole original', (await see()).cut > 360, (await see()).cut)
      await touch('touchEnd'); await page.waitForTimeout(500); check('and letting go brings the line back', Math.abs((await see()).cut - is.cut) < 2)
      await page.getByRole('button', { name: 'Show on the whole screen' }).tap(); await page.waitForTimeout(700)
      ;[x, y] = await middle(); await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y); await page.waitForTimeout(600)
      check('a double tap zooms on the whole screen', (await see()).s >= 2.5 && (await page.locator('dialog.full .compare').boundingBox()).height === 880, JSON.stringify(await see()))
      await page.evaluate(axe); const r = await page.evaluate(() => window.axe.run(document.querySelector('.full'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }))
      check('whole screen: axe', !r.violations.length, r.violations.map((v) => `${v.id} ${v.nodes[0].target}`))
      const busy = await page.evaluate(() => { window.spawned = 0; const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (...a) { window.spawned++; return post.apply(this, a) }; return true })
      await back(page); check('Back leaves the whole screen but not the settings', (await page.locator('dialog[open]').count()) === 1 && await page.locator('.sheet').isVisible())
      await page.locator('.sheet-foot .button').tap(); await page.waitForSelector('[data-phase=done]', { timeout: 15000 })
      check('Convert uses what the preview already made', busy && (await page.evaluate(() => window.spawned)) === 0, await page.evaluate(() => window.spawned))
      check('no errors while zooming', !page.problems.length, page.problems.join(' | '))
      // The website stays a page that can be zoomed, for people who need that. The picture there zooms with a mouse and keys too.
      const site = await open({ viewport: { width: 1280, height: 800 } })
      await add(site, 'png.png'); await site.locator('.tile', { hasText: 'JPG' }).click(); await site.getByRole('button', { name: /Settings for png/ }).click(); await site.waitForSelector('.compare-before img'); await site.waitForTimeout(700)
      const s = () => site.evaluate(() => +document.querySelector('.compare').style.getPropertyValue('--s'))
      await site.locator('.compare').hover(); await site.keyboard.down('Control'); await site.mouse.wheel(0, -100); await site.keyboard.up('Control'); await site.waitForTimeout(200)
      check('a trackpad pinch zooms the picture', (await s()) > 2, await s())
      await site.getByLabel('Compare before and after').focus(); await site.keyboard.press('0'); check('0 shows it whole', (await s()) === 1)
      await site.keyboard.press('+'); check('+ zooms in', (await s()) === 1.5)
      await site.keyboard.press('Home'); check('arrow keys and Home move the line', (await site.getByLabel('Compare before and after').inputValue()) === '0')
    }
    /** On the website Clean is a page with its own address. */
    const address = async () => {
      const page = await open({ viewport: { width: 1280, height: 800 } })
      await page.locator('.nav-links a', { hasText: 'Clean' }).click(); await page.waitForTimeout(300)
      const title = () => page.locator('h1').textContent()
      check('Clean has its own address and title', page.url().endsWith('#clean') && /clean/.test(await page.title()) && /give away/.test(await title()))
      check('the keyboard goes on from the new page', (await page.evaluate(() => document.activeElement.id)) === 'main')
      await page.reload(); check('it is still there after a reload', /give away/.test(await title()))
      await page.goBack(); await page.waitForTimeout(300); check('Back leads to Convert', /convert/.test(await title()), await title())
      await page.getByRole('button', { name: 'Search formats' }).click(); await page.getByRole('textbox', { name: /Search formats/ }).fill('heic')
      check('a search says how much it found', (await page.locator('#formats [role=status]').textContent()) === '1 format found', await page.locator('#formats [role=status]').textContent())
    }
    /** Moves as on iOS: by Apple's springs, from where the finger is, and out of the thing that was pressed. */
    const motion = async () => {
      const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' })
      const { springAt } = await vite.ssrLoadModule('/src/ui/spring.ts')
      const page = await open(phone)
      for (const [name, bounce, time] of [['smooth', 0, 0.75], ['snappy', 0.15, 0.65], ['bouncy', 0.3, 0.8]]) {
        const points = (await page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(`--${n}-curve`), name)).match(/[\d.]+/g).map(Number)
        const off = Math.max(...points.map((v, i) => Math.abs(v - (1 - springAt((time * i) / (points.length - 1), 1, 0, 0.5, bounce)))))
        check(`the ${name} curve is Apple’s spring`, points.length > 30 && off < 0.005, off.toFixed(4))
      }
      await vite.close()
      /** Follows one number, frame by frame, while something happens. */
      const watch = async (what, act, ms = 700) => {
        const seen = page.evaluate(([code, ms]) => new Promise((ok) => { const f = new Function('return ' + code), out = [], t0 = performance.now(); const look = () => { let v = null; try { v = f() } catch { /* not there yet */ } if (v !== null) out.push(v); if (performance.now() - t0 < ms) requestAnimationFrame(look); else ok(out) }; look() }), [what, ms])
        await act(); return seen
      }
      const travel = (part) => `(() => { const a = document.getAnimations().find((x) => x.effect.pseudoElement === '::view-transition-${part}(root)'); return a ? parseFloat(getComputedStyle(document.documentElement, a.effect.pseudoElement).translate) : null })()`
      const falls = (l) => l.length > 3 && l.every((v, i) => !i || v <= l[i - 1] + 0.01), rises = (l) => l.length > 3 && l.every((v, i) => !i || v >= l[i - 1] - 0.01)
      const into = await watch(travel('new'), () => page.setInputFiles('input[type=file]', files('jpg.jpg', 'docx.docx', 'mp3.mp3')))
      check('files slide in from the right', falls(into) && into[0] > 50, into.slice(0, 5)); await page.waitForTimeout(500)
      const slide = await watch("(() => { const r = document.querySelectorAll('.job')[1].getBoundingClientRect(); return r.top })()", () => page.locator('.job-remove').first().tap())
      check('the rows below a removed file slide up and do not jump', new Set(slide.map(Math.round)).size > 8, new Set(slide.map(Math.round)).size)
      const out = await watch(travel('old'), () => page.locator('.bar [data-back]').tap())
      check('and leave to the right', rises(out) && out.at(-1) > 90, out.slice(0, 5)); await page.waitForTimeout(400)

      await add(page, 'jpg.jpg'); await page.waitForTimeout(700)
      const cdp = await page.context().newCDPSession(page)
      const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y }] })
      for (const [name, sheet, show] of [['settings', '.sheet', () => page.getByRole('button', { name: /^Settings for/ }).tap()], ['the format list', '.menu', () => page.locator('.tile-more').tap()]]) {
        const y = () => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().top : null }, sheet)
        await show(); await page.waitForTimeout(900)
        const top = await y(), at = top + 12
        await touch('touchStart', at); await touch('touchMove', at + 60); await touch('touchMove', at + 100); await page.waitForTimeout(150)
        const down = await y() - top
        await touch('touchMove', at - 40); await page.waitForTimeout(50); const up = await y() - top
        await touch('touchEnd'); await page.waitForTimeout(700)
        check(`${name}: stays under the finger, and gives a little upwards`, Math.abs(down - 94) < 1 && up < 0 && up > -40, `${down} ${up}`)
        check(`${name}: returns when let go early`, Math.abs(await y() - top) < 1, `${await y()} ${top}`)
        await touch('touchStart', at)
        for (let i = 1; i <= 5; i++) { await touch('touchMove', at + i * 24); await page.waitForTimeout(12) }
        const path = await watch(`(() => { const e = document.querySelector('${sheet}'); return e?.checkVisibility() ? e.getBoundingClientRect().top : null })()`, () => touch('touchEnd'), 600)
        check(`${name}: a flick sends it away without stopping first`, (await y()) === null || !(await page.locator(`${sheet}:visible`).count()), path.slice(0, 6)); check(`${name}: and it only moves down`, rises(path), path.map(Math.round))
        await page.waitForTimeout(300)
      }
      await page.getByRole('button', { name: /^Settings for/ }).tap(); await page.waitForTimeout(800)
      await page.locator('.sheet-close').tap(); await page.waitForTimeout(60)
      check('a sheet can be closed while it still moves', await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 600 }).then(() => true, () => false))
      check('no errors while moving', !page.problems.length, page.problems.join(' | '))

      // On the website the search button turns into the field. The finger is on its right end, so that end stays.
      const site = await open({ ...phone, start: undefined })
      const button = site.locator('.search .icon-button'); await button.scrollIntoViewIfNeeded(); await site.waitForTimeout(500)
      const before = await button.boundingBox()
      const grow = site.evaluate(() => new Promise((ok) => { const box = document.querySelector('.search'), icon = box.querySelector('.icon-button'), out = [], t0 = performance.now(); const look = () => { const b = box.getBoundingClientRect(); out.push([b.left, b.right, icon.getBoundingClientRect().left]); if (performance.now() - t0 < 900) requestAnimationFrame(look); else ok(out) }; look() }))
      await button.tap(); const steps = await grow
      check('the search field grows out of its button, to the left', falls(steps.map(([l]) => l)) && steps[0][0] - steps.at(-1)[0] > 200 && steps.every(([, r, i]) => Math.abs(r - steps[0][1]) < 1 && Math.abs(i - before.x) < 1), before.x + ' ' + steps.filter((_, i) => i % 6 === 0).map((s) => s.map(Math.round)).join(' | '))
    }
    await Promise.all([flows(), address(), zooming(), cleaning(), shapes('light'), shapes('dark')])
    await motion()
  },

  async offline() {
    const page = await open()
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 })
    await page.reload(); await page.waitForSelector('h1')
    await add(page, 'jpg.jpg', 'docx.docx', 'mp3.mp3')
    await convertAll(page)
    await page.waitForTimeout(3000)
    await page.context().setOffline(true)
    await page.reload(); await page.waitForSelector('h1', { timeout: 10000 })
    await add(page, 'jpg.jpg', 'docx.docx', 'mp3.mp3')
    await convertAll(page)
    const states = await page.locator('.job').evaluateAll((l) => l.map((e) => e.dataset.status + ' ' + e.querySelector('.job-meta').textContent))
    check('converts pictures, documents and audio with no network', states.every((s) => s.startsWith('done')), states)
  },
}
await suites[only]().catch((e) => check(`${only} ran to the end`, false, e.message.slice(0, 600)))
mkdirSync('test/out/ui', { recursive: true })
writeFileSync(`test/out/ui/${only}.json`, JSON.stringify(results))
console.log(`${only}: ${results.filter((r) => r.ok).length}/${results.length}`)
for (const r of results) if (['frames', 'error wording'].includes(r.name)) console.log(' ', r.detail)
await browser.close(); process.exit(0)
