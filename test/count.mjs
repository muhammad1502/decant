// The Worker's totals, on a database in memory: node test/count.mjs
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import worker from '../scripts/cloudflare-worker.js'
const db = new DatabaseSync(':memory:'); db.exec(readFileSync('scripts/counts.sql', 'utf8'))
const DB = { prepare: (sql) => ({ bind: (...values) => () => db.prepare(sql).run(...values) }), batch: async (all) => all.forEach((run) => run()) }
const post = async (body, headers = {}) => (await worker.fetch(new Request('https://x/count', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers }), { DB })).status
const rows = () => db.prepare('SELECT name, detail, count, amount FROM counts ORDER BY name, detail').all().map((r) => Object.values(r).join(' '))
assert.equal(await post([['convert', 'png>webp', 100], ['convert', 'png>webp', 50]]), 204)
assert.deepEqual(rows(), ['convert png>webp 2 150'])
for (const bad of ['', '{}', '[]', [['other', '', 0]], [['convert', 'my holiday.png', 0]], [['convert', 'a', -1]], [['convert', 'a', 0.5]], [['convert', 'a']], [null], Array(51).fill(['open', '', 0])]) assert.equal(await post(bad), 400, JSON.stringify(bad))
assert.equal(await post([['open', 'browser', 0]], { 'Sec-Fetch-Site': 'cross-site' }), 403)
assert.equal((await worker.fetch(new Request('https://x/count'), { DB })).status, 403)
assert.equal(rows().length, 1)
assert.equal(await post([['open', 'browser', 0]], { 'User-Agent': 'Mozilla/5.0 (Linux; Android 15) Chrome/143 Mobile Safari/537.36' }), 204)
assert.deepEqual(rows(), ['browser Chrome 1 0', 'convert png>webp 2 150', 'country unknown 1 0', 'open browser 1 0', 'system Android 1 0'])
console.log('ok   totals add up, and anything unexpected is refused')
