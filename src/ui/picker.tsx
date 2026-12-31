import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { FAMILIES, REASONS, type Format } from '../formats'
import { FileIcon } from './file-icon'
import { Icon } from './parts'
import { grow, keep, origin, pressed, shrink } from './motion'
import { useBackCloses } from './back'
import { Sheet } from './sheet'
import { useStore } from './store'

interface Props { formats: Format[]; popular: Format[]; value?: string; onPick: (id: string) => void }

export function Search({ value, onInput, label, onKeyDown }: { value: string; onInput: (text: string) => void; label: string; onKeyDown?: (e: KeyboardEvent) => void }) {
  return <label className="search"><Icon name="search" size={18} /><input type="search" value={value} placeholder={label} aria-label={label} autocomplete="off" spellcheck={false} onInput={(e) => onInput(e.currentTarget.value)} onKeyDown={onKeyDown} /></label>
}
const matches = (f: Format, q: string) => f.label.toLowerCase().includes(q) || f.id.includes(q) || f.exts.some((e) => e.startsWith(q)) || f.group.toLowerCase().includes(q)
export const wordOf = (query: string) => query.trim().toLowerCase().replace(/^\./, '')
export const find = (formats: readonly Format[], query: string) => { const q = wordOf(query); return q ? formats.filter((f) => matches(f, q)) : formats }

/** Every format a file can become: loved and likely ones first, then the rest by kind. */
function FormatList({ formats, popular, value, onPick }: Props) {
  const { favourites } = useStore()
  const [query, setQuery] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const sections = useMemo(() => {
    const hits = find(formats, query), q = wordOf(query)
    const loved = q ? [] : hits.filter((f) => favourites.includes(f.id))
    const first = q ? [] : popular.filter((f) => !loved.includes(f))
    const out: [string, Format[]][] = []
    if (loved.length) out.push(['Favorites', loved])
    if (first.length) out.push(['Popular', first])
    for (const fam of FAMILIES) {
      const groups: Record<string, Format[]> = {}
      for (const f of hits) if (f.family === fam.id && !loved.includes(f) && !first.includes(f)) (groups[f.group === 'Everyday' ? fam.plural : f.group] ??= []).push(f)
      out.push(...Object.entries(groups))
    }
    return out
  }, [formats, popular, query, favourites])
  const step = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (e.key === 'Enter' && (e.target as Element).matches('input')) { const [first] = sections; if (first) onPick(first[1][0].id) }
    if (!d) return
    e.preventDefault()
    const all = [...list.current!.querySelectorAll<HTMLElement>('input, button')]
    all[(all.indexOf(document.activeElement as HTMLElement) + d + all.length) % all.length]?.focus()
  }
  return (
    <div className="picker" ref={list} onKeyDown={step}>
      <Search value={query} onInput={setQuery} label="Search formats" />
      {sections.map(([name, some]) => (
        <section key={name} aria-label={name}>
          <h2 className="group-title">{name}</h2>
          <div className="card">
            {some.map((f) => (
              <button key={f.id} type="button" className="cell cell-format" aria-pressed={f.id === value} onClick={() => onPick(f.id)}>
                <FileIcon family={f.family} ext={f.exts[0]} />
                <span className="cell-text"><b>{f.label}</b><small>{REASONS[f.id] ?? `.${f.exts[0]}`}</small></span>
                {f.id === value && <Icon name="check" />}
              </button>
            ))}
          </div>
        </section>
      ))}
      {!sections.length && <div className="empty"><b>No format matches “{query}”</b><p>This file can’t become that format.</p></div>}
    </div>
  )
}

/** A sheet on a phone. On a wide screen, a list beside the button that opened it. */
export function FormatPicker({ wide, onClose, ...list }: Props & { wide: boolean; onClose: () => void }) {
  if (!wide) return <Sheet title="Convert to" tall onClose={onClose}>{(leave) => <FormatList {...list} onPick={(id) => { list.onPick(id); leave() }} />}</Sheet>
  return <Popover onClose={onClose}>{(leave) => <FormatList {...list} onPick={(id) => { list.onPick(id); leave() }} />}</Popover>
}

function Popover({ onClose, children }: { onClose: () => void; children: (leave: () => void) => ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null)
  const gone = useRef(false)
  const leave = () => { if (!gone.current) { gone.current = true; onClose() } }
  useLayoutEffect(() => {
    const el = box.current!, opener = (pressed() ?? document.activeElement) as HTMLElement | null
    const a = el.previousElementSibling!.getBoundingClientRect(), from = el.previousElementSibling!.contains(opener) ? opener! : el.previousElementSibling!
    const height = Math.min(560, innerHeight - 24), top = Math.max(12, Math.min(a.top - 16, innerHeight - height - 12))
    Object.assign(el.style, { height: `${height}px`, top: `${top}px`, right: `${innerWidth - el.closest('.side')!.getBoundingClientRect().left + 8}px` })
    grow(el, origin(from), el.firstElementChild, from)
    el.querySelector('input')!.focus({ preventScroll: true })
    const away = (e: PointerEvent) => { if (!el.contains(e.target as Node)) leave() }
    document.addEventListener('pointerdown', away)
    return () => {
      document.removeEventListener('pointerdown', away)
      if (el.contains(document.activeElement) || document.activeElement === document.body) opener?.focus({ preventScroll: true })
      if (gone.current) { const put = keep(el); queueMicrotask(() => shrink(put(), from, el.firstElementChild)) }
    }
  }, [])
  useBackCloses()
  return (
    <div className="menu" ref={box} role="dialog" aria-label="Convert to" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); leave() } }}
      onFocusOut={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) leave() }}>{children(leave)}</div>
  )
}
