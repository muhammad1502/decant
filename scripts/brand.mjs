// Draws the icons and the share image: node scripts/brand.mjs
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
const font = readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64')
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
const icon = readFileSync('public/favicon.svg', 'utf8')
for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0;background:#0d1a17}svg{display:block;width:100vw}</style>${icon}`)
  await page.screenshot({ path: `public/${name}.png` })
}
// Maskable: Android crops this to a circle or squircle, so the mark sits inside the middle 80% and the
// background reaches every edge.
const mark = icon.match(/<rect x=[\s\S]*\/>/)[0]
await page.setViewportSize({ width: 512, height: 512 })
await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#0d1a17"/><g transform="translate(16 16) scale(.8) translate(-16 -16)">${mark}</g></svg>`)
await page.screenshot({ path: 'public/icon-maskable-512.png' })
const capsules = [['#86e2cb', 26], ['#cde6a3', 40], ['#fddf93', 16], ['#f68b79', 34], ['#caaad5', 24]]
await page.setViewportSize({ width: 1200, height: 630 })
await page.setContent(`<style>@font-face{font-family:I;src:url(data:font/woff2;base64,${font});font-weight:100 900}
body{margin:0;height:630px;background:#fff;color:#13211d;font-family:I;display:flex;align-items:center;justify-content:space-between;padding:0 76px;box-sizing:border-box}
h1{font-size:104px;line-height:1;letter-spacing:-.045em;font-weight:650;margin:0}p{font-size:36px;line-height:1.25;letter-spacing:-.022em;margin:22px 0 0;color:#52645e;width:420px}
div{display:flex;gap:18px}i{display:block;width:96px;height:420px;border-radius:48px;overflow:hidden;position:relative}b{position:absolute;inset:0}</style>
<section><h1>Decant</h1><p>Convert files on your own device</p></section>
<div>${capsules.map(([c, top]) => `<i style="background:color-mix(in oklab,${c} 32%,#fff)"><b style="background:${c};top:${top}%"></b></i>`).join('')}</div>`)
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: 'public/og.png' })
await browser.close()
