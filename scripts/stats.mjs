// What people did on the hosted site: node scripts/stats.mjs [first day, such as 2026-12-29]. Needs `cf auth login`.
import { execSync } from 'node:child_process'
const since = /^\d{4}-\d\d-\d\d$/.test(process.argv[2]) ? process.argv[2] : '2026-01-01'
const said = JSON.parse(execSync(`cf d1 query 3b6cf29c-4d1f-4396-807a-adfa561f3f52 --quiet --sql "SELECT name, detail, SUM(count) AS n, SUM(amount) AS amount FROM counts WHERE day >= '${since}' GROUP BY name, detail ORDER BY n DESC"`, { encoding: 'utf8' }))
const rows = [said].flat()[0].results
const sum = (name, key = 'n') => rows.filter((r) => r.name === name).reduce((a, r) => a + r[key], 0)
const of = (name, detail) => rows.find((r) => r.name === name && r.detail === detail)?.n ?? 0
const done = sum('convert') + sum('clean'), tried = done + sum('failed')
console.log(`Since ${since}
People             ${of('person', 'new')} new devices, ${of('person', 'back')} returning visits, ${sum('open')} opens
Countries          ${rows.filter((r) => r.name === 'country').length}
Files finished     ${done} (${sum('convert')} converted, ${sum('clean')} cleaned), ${tried ? (done / tried * 100).toFixed(1) : 0}% worked
Data handled       ${((sum('convert', 'amount') + sum('clean', 'amount')) / 1e9).toFixed(2)} GB, none of it uploaded
Time per file      ${done ? (sum('time', 'amount') / done / 1000).toFixed(1) : 0} s on average`)
for (const name of [...new Set(rows.map((r) => r.name))]) console.log(`\n${name}\n${rows.filter((r) => r.name === name).slice(0, 15).map((r) => `  ${String(r.n).padStart(7)}  ${r.detail || 'all'}`).join('\n')}`)
