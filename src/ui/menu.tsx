import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FAMILIES, REASONS, type Format } from '../formats'
import { FileIcon } from './file-icon'
import { Icon } from './motion'
import { tellBack } from './back'
import { useBottomSheet } from './spring'
import { useStore } from './store'

/** Opens out of the control that was pressed, and closes back into it. */
export function FormatMenu({ anchor, formats, popular, value, title, onPick, onClose }: { anchor: HTMLElement; formats: Format[]; popular: Format[]; value?: string; title: string; onPick: (id: string) => void; onClose: () => void }) {
  const { favourites } = useStore()
  const box = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(value ?? formats[0]?.id)
  const [closing, setClosing] = useState(false)

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\./, '')
    const hits = formats.filter((f) => !q || f.label.toLowerCase().includes(q) || f.id.includes(q) || f.exts.some((e) => e.startsWith(q)) || f.group.toLowerCase().includes(q))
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
  const flat = sections.flatMap(([, l]) => l)
  const current = flat.find((f) => f.id === active) ?? flat[0]

  const { leave, hold } = useBottomSheet(box, onClose)
  const close = () => { setClosing(true); anchor.focus({ preventScroll: true }); leave() }

  useLayoutEffect(() => {
    const el = box.current!
    const place = () => {
      if (innerWidth <= 734) { el.style.cssText = ''; return }
      const a = anchor.getBoundingClientRect()
      const w = el.offsetWidth
      const below = innerHeight - a.bottom - 24, above = a.top - 68
      const down = below > 320 || below >= above
      const x = Math.max(16, Math.min(innerWidth - w - 16, a.left + a.width / 2 - w / 2))
      el.style.maxHeight = `${Math.min(460, down ? below : above)}px`
      el.style.left = `${x}px`
      el.style.top = down ? `${a.bottom + 8}px` : ''
      el.style.bottom = down ? '' : `${innerHeight - a.top + 8}px`
      el.style.transformOrigin = `${a.left + a.width / 2 - x}px ${down ? '-8px' : 'calc(100% + 8px)'}`
    }
    place()
    // On a phone the keyboard would cover the list, so the search box waits to be tapped.
    ;(matchMedia('(pointer: coarse)').matches ? el : el.querySelector('input'))?.focus({ preventScroll: true })
    el.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'center' })
    const away = (e: PointerEvent) => { if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node)) close() }
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, { passive: true })
    document.addEventListener('pointerdown', away)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place); document.removeEventListener('pointerdown', away) }
  }, [])
  useEffect(() => { box.current?.querySelector(`#pick-${CSS.escape(current?.id ?? '')}`)?.scrollIntoView({ block: 'nearest' }) }, [active])

  useEffect(() => { tellBack(); return () => { setTimeout(tellBack) } }, [])

  const pick = (f?: Format) => { if (f) { onPick(f.id); close() } }
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); pick(current) }
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (d && flat.length) { e.preventDefault(); setActive(flat[(flat.indexOf(current) + d + flat.length) % flat.length].id) }
  }

  return createPortal(
    <>
      <div className="menu-veil" data-closing={closing || undefined} />
      <div className="menu" ref={box} tabIndex={-1} role="dialog" aria-label={title} data-closing={closing || undefined} onKeyDown={keys}
        onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close() }}>
        <div className="sheet-head-area" {...hold}>
        <div className="sheet-grab" aria-hidden="true" />
        <div className="menu-search">
          <Icon name="search" />
          <input type="text" value={query} onChange={(e) => { setQuery(e.target.value); setActive('') }} placeholder={`Search ${formats.length} formats`} aria-label="Search formats"
            role="combobox" aria-expanded="true" aria-controls="menu-list" aria-activedescendant={current ? `pick-${current.id}` : undefined} autoComplete="off" spellCheck={false} />
        </div>
        </div>
        <div className="menu-list" id="menu-list" role="listbox" aria-label={title} tabIndex={-1}>
          {sections.map(([name, list]) => (
            <div key={name} role="group" aria-label={name}>
              <p className="menu-title" aria-hidden="true">{name}</p>
              {list.map((f) => (
                <div key={f.id} id={`pick-${f.id}`} role="option" aria-selected={f.id === value} className="menu-item" data-active={f === current || undefined} data-family={f.family}
                  onPointerMove={() => setActive(f.id)} onClick={() => pick(f)}>
                  <FileIcon family={f.family} /><span className="menu-name">{f.label}{(name === 'Popular' || name === 'Favorites') && REASONS[f.id] && <small>{REASONS[f.id]}</small>}</span><code>.{f.exts[0]}</code>
                  {f.id === value && <Icon name="check" size={16} />}
                </div>
              ))}
            </div>
          ))}
          {!flat.length && <p className="menu-empty">Nothing matches “{query}”. This file can’t become that format.</p>}
        </div>
      </div>
    </>, document.body)
}
