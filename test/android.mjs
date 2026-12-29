// The Android app against the website, on the same phone: node test/android.mjs <app|web> [only these jobs, such as AVI,MP3] [address]. Needs a debug build installed, and a phone or emulator on adb.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { _android, chromium } from 'playwright-core'
const [kind, only = '', address = 'https://decant.mabddullah.workers.dev/'] = process.argv.slice(2), APP = 'io.github.muhammad1502.decant'
const desk = await chromium.launch({ channel: 'chrome' })
const photo = Buffer.from(await (await desk.newPage()).evaluate(async () => {
  const c = Object.assign(document.createElement('canvas'), { width: 4000, height: 3000 }), x = c.getContext('2d')
  for (let i = 0; i < 6000; i++) { x.fillStyle = `hsl(${(i * 37) % 360} 60% ${30 + (i % 50)}%)`; x.beginPath(); x.arc((i * 997) % 4000, (i * 613) % 3000, 20 + (i % 90), 0, 7); x.fill() }
  return btoa(Array.from(new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92))).arrayBuffer()), (b) => String.fromCharCode(b)).join(''))
}), 'base64'); await desk.close()
const [device] = await _android.devices(); device.setDefaultTimeout(60000)
const file = (name) => ({ name, mimeType: '', buffer: name === 'photo.jpg' ? photo : readFileSync('test/out/bench/' + name) })
let page, open
if (kind === 'app') {
  await device.shell(`pm clear ${APP}`)
  open = async () => { await device.shell(`am force-stop ${APP}`); const t = Date.now(); await device.shell(`am start -W -n ${APP}/.MainActivity`); page = await (await device.webView({ pkg: APP })).page(); await page.waitForSelector('h1'); return Date.now() - t }
} else {
  // A clean Chrome without its welcome screens.
  await device.shell('pm clear com.android.chrome')
  await device.shell('am set-debug-app --persistent com.android.chrome'); await device.shell('echo "_ --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line')
  await device.shell('am start -W -a android.intent.action.VIEW -d about:blank com.android.chrome'); await new Promise((r) => setTimeout(r, 4000))
  execFileSync('adb', ['-s', device.serial(), 'forward', 'tcp:9333', 'localabstract:chrome_devtools_remote'])
  page = (await chromium.connectOverCDP('http://127.0.0.1:9333')).contexts()[0].pages()[0]
  open = async () => { const t = Date.now(); await page.goto(address, { waitUntil: 'commit' }); await page.waitForSelector('h1'); return Date.now() - t }
}
const out = { kind, start: await open(), again: await open(), jobs: {} }
for (const [name, to] of [['photo.jpg', 'PNG'], ['photo.jpg', 'TIFF'], ['film.mov', 'MP4'], ['film.mov', 'AVI'], ['song.wav', 'MP3']].filter(([, to]) => !only || only.split(',').includes(to))) {
  const times = []
  for (let i = 0; i < 3; i++) {
    await page.reload(); await page.waitForSelector('h1'); await page.setInputFiles('input[type=file]', file(name)); await page.waitForSelector('.chip')
    const chip = page.locator('.chip', { hasText: to })
    if (await chip.count()) await chip.first().click(); else { await page.getByRole('button', { name: /^All \d+/ }).click(); await page.getByPlaceholder('Search formats').fill(to); await page.keyboard.press('Enter'); await page.waitForTimeout(500) }
    times.push(await page.evaluate(() => new Promise((ok) => { const t = performance.now(), look = () => { const p = document.querySelector('main').dataset.phase; if (p === 'done') ok(Math.round(performance.now() - t)); else if (p === 'failed') ok(document.querySelector('.empty').textContent); else setTimeout(look, 20) }; [...document.querySelectorAll('.app > .side .foot .button')].at(-1).click(); setTimeout(look, 20) })))
  }
  out.jobs[`${name} to ${to}`] = times; console.log(name, to, times.join(', '))
}
console.log('start', out.start, 'again', out.again, await page.evaluate(() => navigator.userAgent.match(/Chrome\/\d+/)[0] + ' cores ' + navigator.hardwareConcurrency + ' shared ' + crossOriginIsolated))
mkdirSync('test/out/android', { recursive: true }); writeFileSync(`test/out/android/${kind}-${only || 'all'}.json`, JSON.stringify(out)); process.exit(0)
