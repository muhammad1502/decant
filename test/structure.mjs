// Which document settings change which formats: node test/structure.mjs
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const server = await createServer({ server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
const targets = process.argv[2]?.split(',')
const page = await browser.newPage()
await page.goto(server.resolvedUrls.local[0] + 'test/harness.html')
await page.waitForFunction(() => 'go' in window)
const md = [...readFileSync('test/out/fixtures/rich-md.md')]
console.log(await page.evaluate(async ([md, targets]) => {
  const { FORMATS, canConvert, format } = await import('/src/formats.ts')
  const { groupsFor } = await import('/src/settings.ts')
  const out = []
  for (const T of FORMATS.filter((f) => f.family === 'document' && f.id !== 'pdf' && f.id !== 'md' && canConvert(format('md'), f) && (!targets || targets.includes(f.id)))) {
    const sum = async (more) => { const r = await go('a.md', md, 'md', T.id, more); let h = 0; for (const f of r.files) for (const b of f.bytes) h = (h * 31 + b) | 0; return h }
    try {
      const base = await sum({}), again = await sum({})
      if (base !== again) { out.push(T.id + ': output differs every time'); continue }
      const dead = []
      for (const c of groupsFor(format('md'), T).flatMap((g) => g.controls)) {
        if (c.when) continue
        const v = c.type === 'switch' ? !c.def : c.options ? c.options.at(-1)[0] : c.type === 'range' ? c.max : c.key === 'lang' ? 'de' : 'Sample'
        try { if (await sum({ [c.key]: v }) === base) dead.push(c.key) } catch (e) { dead.push(c.key + ' ERROR ' + e.message.slice(0, 60)) }
      }
      if (dead.length) out.push(T.id + ': ' + dead.join(', '))
    } catch (e) { out.push(T.id + ' ERROR ' + e.message.slice(0, 80)) }
  }
  return out.join('\n')
}, [md, targets]))
await browser.close(); process.exit(0)
