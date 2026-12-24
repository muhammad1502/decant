// Checks the production build in real Chrome: node test/ui.mjs <looks|motion|flows|edits|app|offline>. Build first.
// DIST=folder checks another build, such as an older release.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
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
      const lines = await page.evaluate(() => [...document.querySelectorAll('button, .button')].filter((b) => b.checkVisibility() && !b.matches('.tile, .shortcuts button, .details-head, .tab')).filter((b) => { const t = []; const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const r = document.createRange(); r.selectNodeContents(w.currentNode); t.push(...[...r.getClientRects()].filter((x) => x.width > 2 && x.height > 8)) } return t.length && Math.max(...t.map((x) => x.top)) - Math.min(...t.map((x) => x.top)) > 16 }).map((b) => b.textContent))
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
    await page.locator('.tab', { hasText: 'Formats' }).click(); await page.waitForTimeout(300)
    check('slashed zeros in code', /zero/.test(await style(page, '.formats code', 'fontFeatureSettings')))
    await page.locator('.tab', { hasText: 'About' }).click(); await page.waitForTimeout(300)
    const hang = await page.evaluate(() => { const q = document.querySelector('.group-text code').childNodes[1]; const r = document.createRange(); r.setStart(q, 0); r.setEnd(q, 1); return r.getBoundingClientRect().left - document.querySelector('.group-note').getBoundingClientRect().left - parseFloat(getComputedStyle(document.querySelector('.group-note')).paddingLeft) })
    check('quote mark hangs outside the text edge', Math.abs(hang) < 3, hang)
    const hues = await page.evaluate(() => { const s = getComputedStyle(document.documentElement); return ['--bg-alt', '--text', '--text-2', '--divider', '--fill', '--fill-strong'].map((k) => { const n = parseInt(s.getPropertyValue(k).trim().slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); return Math.round(60 * (mx === g ? 2 + (b - r) / d : mx === r ? ((g - b) / d) % 6 : 4 + (r - g) / d)) }) })
    check('greys share one hue', Math.max(...hues) - Math.min(...hues) <= 12, hues)
    const css = readFileSync('src/styles/app.css', 'utf8')
    check('full screens use svh, never vh', !/\d(?<!s)vh/.test(css.replace(/svh/g, '')))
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
    await page.getByRole('button', { name: /^(Start over|Clear)$/ }).click(); await page.waitForTimeout(300)
    await page.locator('.tab', { hasText: 'Formats' }).click(); await page.waitForTimeout(300)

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
    await page.locator('.tab', { hasText: 'Convert' }).click(); await page.waitForTimeout(300)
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
    await page.keyboard.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' })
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
      window.DecantAndroid = { create: (n) => n, write: () => true, finish: (_, good) => good, open: (f) => window.told.push(`open ${f}`), feel: (k) => window.told.push(k), bars() {} }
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
    check('no website parts in the app', !(await page.locator('a[href^="#"]:not(.skip-link), header a, footer').count()))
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
    const fit = await page.evaluate(() => ({ brand: document.querySelector('.topbar-inner').getBoundingClientRect().top, button: innerHeight - document.querySelector('.button-pour').getBoundingClientRect().bottom }))
    check('nothing hides under the phone’s bars', fit.brand >= 40 && fit.button >= 24, JSON.stringify(fit))
    check('every control shows a press', !still.size, still.size ? `not ${[...still].join(', ')}` : tapped.size)
    check('no errors on the page', !page.problems.length, [...new Set(page.problems)].join(' | '))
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
