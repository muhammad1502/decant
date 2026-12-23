import * as XLSX from 'xlsx'
import * as cptable from 'xlsx/dist/cpexcel.full.mjs'
import YAML from 'yaml'
import { parse as parseToml, stringify as writeToml } from 'smol-toml'
import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser'
import type { Settings } from '../settings'

XLSX.set_cptable(cptable)

type Json = null | boolean | number | string | Date | Json[] | { [k: string]: Json }
type Row = Record<string, Json>
export interface DataJob { bytes: Uint8Array; from: string; to: string; settings: Settings }
export interface NamedBytes { suffix: string; bytes: Uint8Array }

const STRUCTURED = new Set(['json', 'ndjson', 'yaml', 'toml', 'xml'])
const text = (b: Uint8Array) => new TextDecoder().decode(b).replace(/^\uFEFF/, '')
const isObject = (v: Json): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date)
const DELIMITERS: Record<string, string> = { comma: ',', semicolon: ';', tab: '\t', pipe: '|' }

function parse(bytes: Uint8Array, from: string): Json {
  const t = text(bytes)
  try {
    if (from === 'json') return JSON.parse(t)
    if (from === 'ndjson') return t.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l))
    if (from === 'yaml') {
      const docs = YAML.parseAllDocuments(t).map((d) => { if ('errors' in d && d.errors.length) throw d.errors[0]; return d.toJS() })
      return docs.length === 1 ? docs[0] : docs
    }
    if (from === 'toml') return parseToml(t) as Json
    const valid = XMLValidator.validate(t)
    if (valid !== true) throw new Error(`${valid.err.msg} (line ${valid.err.line})`)
    return new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', ignoreDeclaration: true }).parse(t)
  } catch (e) {
    throw new Error(`This ${from.toUpperCase()} file has a mistake in it: ${(e as Error).message.split('\n')[0]}`)
  }
}

function flatten(row: Row, prefix = '', out: Row = {}): Row {
  for (const [k, v] of Object.entries(row)) {
    if (isObject(v)) flatten(v, `${prefix}${k}.`, out)
    else out[prefix + k] = Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x)).join(', ') : v
  }
  return out
}

/** Finds the list of records in a nested value, such as `{ people: [...] }` or XML's `<a><b/><b/></a>`. */
function records(v: Json): Record<string, Json[]> {
  if (Array.isArray(v)) return { Sheet1: v }
  if (!isObject(v)) return { Sheet1: [v] }
  const lists = Object.entries(v).filter(([, x]) => Array.isArray(x) && x.some((r) => isObject(r)))
  if (lists.length) return Object.fromEntries(lists) as Record<string, Json[]>
  const only = Object.values(v)
  if (only.length === 1 && isObject(only[0])) return records(only[0])
  return { Sheet1: Object.entries(flatten(v)).map(([key, value]) => ({ key, value })) }
}

function toBook(v: Json): XLSX.WorkBook {
  const book = XLSX.utils.book_new()
  for (const [name, rows] of Object.entries(records(v))) {
    const flat = rows.map((r) => (isObject(r) ? flatten(r) : { value: Array.isArray(r) ? JSON.stringify(r) : r }))
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(flat), name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet1', true)
  }
  return book
}

function readBook(bytes: Uint8Array, from: string, s: Settings): XLSX.WorkBook {
  if (STRUCTURED.has(from)) return toBook(parse(bytes, from))
  if (from === 'csv' || from === 'tsv') {
    const FS = from === 'tsv' ? '\t' : DELIMITERS[s.inDelimiter]
    return XLSX.read(text(bytes), { type: 'string', raw: !s.typed, cellDates: true, ...(FS ? { FS } : {}) })
  }
  return XLSX.read(bytes, { type: 'array', cellDates: true })
}

function pickSheets(book: XLSX.WorkBook, s: Settings): string[] {
  if (s.sheet === 'all') return book.SheetNames
  if (s.sheet === 'named' && String(s.sheetName ?? '').trim()) {
    const hit = book.SheetNames.find((n) => n.toLowerCase() === String(s.sheetName).trim().toLowerCase())
    if (!hit) throw new Error(`There is no sheet called "${s.sheetName}". This file has: ${book.SheetNames.join(', ')}.`)
    return [hit]
  }
  return book.SheetNames.slice(0, 1)
}

function toValue(book: XLSX.WorkBook, names: string[], s: Settings): Json {
  const one = (n: string) => XLSX.utils.sheet_to_json(book.Sheets[n], {
    raw: s.typed, defval: null, ...(s.header ? {} : { header: 1 }),
  }) as Json[]
  return names.length === 1 ? one(names[0]) : Object.fromEntries(names.map((n) => [n, one(n)]))
}

const sortKeys = (v: Json): Json =>
  Array.isArray(v) ? v.map(sortKeys) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v

/** TOML has no null, so empty values are dropped. */
const dropNulls = (v: Json): Json =>
  Array.isArray(v) ? v.filter((x) => x !== null).map(dropNulls)
    : isObject(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => [k, dropNulls(x)])) : v

const xmlName = (k: string) => (/^[@#]/.test(k) ? k : k.trim().replace(/[^\w.-]+/g, '_').replace(/^(?=[\d.-])/, '_') || '_')
const xmlSafe = (v: Json): Json =>
  Array.isArray(v) ? v.map(xmlSafe) : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [xmlName(k), xmlSafe(x)])) : v instanceof Date ? v.toISOString() : v

function write(value: Json, to: string, s: Settings): string {
  let v = s.sortKeys ? sortKeys(value) : value
  const indent = s.indent === 'tab' ? '\t' : Number(s.indent)
  if (to === 'json') return JSON.stringify(v, null, indent) + '\n'
  if (to === 'ndjson') return (Array.isArray(v) ? v : [v]).map((r) => JSON.stringify(r)).join('\n') + '\n'
  if (to === 'yaml') return YAML.stringify(v, { indent: Math.max(2, Number(s.indent) || 2) })
  if (to === 'toml') return writeToml(dropNulls(isObject(v) ? v : { [s.rowName || 'row']: Array.isArray(v) ? v : [v] }) as Record<string, unknown>)
  v = xmlSafe(v)
  const keys = isObject(v) ? Object.keys(v) : []
  const rooted = isObject(v) && keys.length === 1 && !Array.isArray(v[keys[0]])
  const tree = rooted ? v : { [xmlName(s.rootName || 'root')]: isObject(v) ? v : { [xmlName(s.rowName || 'row')]: v } }
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLBuilder({
    ignoreAttributes: false, attributeNamePrefix: '@', format: indent !== 0, indentBy: indent === '\t' ? '\t' : ' '.repeat(Number(indent) || 2), suppressEmptyNode: true,
  }).build(tree)
}

const BOOK_TYPES: Record<string, XLSX.BookType> = { xls: 'biff8', slk: 'sylk' }
const FLAT = new Set(['csv', 'tsv', 'dbf', 'dif', 'slk'])

function writeBook(book: XLSX.WorkBook, to: string, s: Settings): NamedBytes[] {
  const names = pickSheets(book, s)
  if (!names.length) throw new Error('This file has no sheets with data in them.')
  const suffix = (n: string) => (names.length > 1 ? ` - ${n}` : '')
  if (to === 'csv' || to === 'tsv') {
    return names.map((n) => {
      const csv = XLSX.utils.sheet_to_csv(book.Sheets[n], { FS: to === 'tsv' ? '\t' : DELIMITERS[s.delimiter] ?? ',', forceQuotes: s.quoteAll, blankrows: !s.skipBlank, rawNumbers: s.typed })
      return { suffix: suffix(n), bytes: new TextEncoder().encode((s.bom ? '\uFEFF' : '') + csv + '\n') }
    })
  }
  const bookType = BOOK_TYPES[to] ?? (to as XLSX.BookType)
  if (FLAT.has(to)) {
    return names.map((n) => {
      const single = XLSX.utils.book_new(XLSX.utils.aoa_to_sheet(XLSX.utils.sheet_to_json(book.Sheets[n], { header: 1, raw: true }) as unknown[][]), 'Sheet1')
      return { suffix: suffix(n), bytes: new Uint8Array(XLSX.write(single, { type: 'array', bookType })) }
    })
  }
  const kept = XLSX.utils.book_new()
  for (const n of names) {
    const sheet = book.Sheets[n]
    if (s.fitColumns) {
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false }) as unknown[][]
      const widths: number[] = []
      for (const r of rows.slice(0, 500)) r.forEach((c, i) => { widths[i] = Math.min(60, Math.max(widths[i] ?? 8, String(c ?? '').length + 2)) })
      sheet['!cols'] = widths.map((wch) => ({ wch }))
    }
    XLSX.utils.book_append_sheet(kept, sheet, n)
  }
  return [{ suffix: '', bytes: new Uint8Array(XLSX.write(kept, { type: 'array', bookType, compression: true })) }]
}

export function convertData(job: DataJob): NamedBytes[] {
  const { from, to, settings: s } = job
  if (STRUCTURED.has(to)) {
    const value = STRUCTURED.has(from) ? parse(job.bytes, from) : (() => { const b = readBook(job.bytes, from, s); return toValue(b, pickSheets(b, s), s) })()
    return [{ suffix: '', bytes: new TextEncoder().encode(write(value, to, s)) }]
  }
  return writeBook(readBook(job.bytes, from, s), to, s)
}

/** Tables as HTML, for the document engine to turn into Word, PDF and the rest. */
export function dataToHtml(job: DataJob): string {
  const book = readBook(job.bytes, job.from, job.settings)
  const esc = (v: unknown) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  const names = pickSheets(book, job.settings)
  return names.map((n) => {
    const [head = [], ...body] = XLSX.utils.sheet_to_json(book.Sheets[n], { header: 1, raw: false, defval: '' }) as unknown[][]
    const row = (r: unknown[], t: string) => `<tr>${r.map((c) => `<${t}>${esc(c)}</${t}>`).join('')}</tr>`
    return `${names.length > 1 ? `<h2>${esc(n)}</h2>` : ''}<table><thead>${row(head, 'th')}</thead><tbody>${body.map((r) => row(r, 'td')).join('')}</tbody></table>`
  }).join('\n')
}

/** Every table found in an HTML page, one sheet per table. */
export function htmlToData(html: string, to: string, s: Settings): NamedBytes[] {
  if (!/<table/i.test(html)) throw new Error('This document has no tables, so there is nothing to put in a spreadsheet.')
  return writeBook(XLSX.read(html, { type: 'string', cellDates: true }), to, { ...s, sheet: s.sheet === 'named' ? 'all' : s.sheet })
}
