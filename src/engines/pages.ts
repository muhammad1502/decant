/** "1-3, 5" as page numbers. Empty means every page. */
export function pageList(text: string, count: number): number[] {
  const all = Array.from({ length: count }, (_, i) => i + 1)
  if (!text?.trim()) return all
  const out: number[] = []
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d+)?\s*(?:(-|–)\s*(\d+)?)?$/.exec(part)
    if (!m || (!m[1] && !m[3])) throw new Error(`"${part}" is not a page number. Write pages like 1-3, 5.`)
    const a = m[1] ? Number(m[1]) : 1
    const b = m[2] ? (m[3] ? Number(m[3]) : count) : a
    if (a < 1 || a > count || b < a) throw new Error(`Pages ${part} are not in this file. It has ${count} ${count === 1 ? 'page' : 'pages'}.`)
    out.push(...all.slice(a - 1, b))
  }
  return out
}
