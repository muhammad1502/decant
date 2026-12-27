import { useRef, useState } from 'react'
import { FAMILIES, FORMATS, targetsFor, type Family } from '../formats'
import { FileIcon } from './file-icon'
import { Heart, Icon, Tabs } from './motion'
import { isApp, toggleFavourite, useStore } from './store'

export function FormatsList() {
  const { favourites } = useStore()
  const [family, setFamily] = useState<Family>('image')
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(isApp)
  const [all, setAll] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const q = query.trim().toLowerCase().replace(/^\./, '')
  const hits = FORMATS.filter((f) => (q ? f.label.toLowerCase().includes(q) || f.exts.some((e) => e.startsWith(q)) : f.family === family))
  // A list in an app just scrolls.
  const shown = isApp || all || q ? hits : hits.slice(0, 12)
  return (
    <section className="block" id="formats" aria-labelledby="formats-title">
      {isApp ? <h1 id="formats-title">Formats</h1> : <h2 id="formats-title">{FORMATS.length} formats</h2>}
      <p className="block-intro">Tap a heart to make a format your first choice.</p>
      <div className="formats-bar">
        <div className="scroll-tabs"><Tabs items={FAMILIES.map((f) => [f.id, f.plural])} value={family} onChange={(f) => { setFamily(f); setQuery(''); setSearching(isApp); setAll(false) }} label="Kind of file" /></div>
        <div className="search" data-open={searching || !!query || undefined}>
          {isApp ? (query ? <button type="button" className="icon-button" aria-label="Clear the search" onPointerDown={(e) => e.preventDefault()} onClick={() => setQuery('')}><Icon name="close" /></button> : <span className="search-mark"><Icon name="search" /></span>) : <button type="button" className="icon-button" aria-label={searching ? 'Close search' : 'Search formats'} aria-expanded={searching} onPointerDown={(e) => e.preventDefault()}
            onClick={() => { if (searching) { setSearching(false); setQuery('') } else { setSearching(true); input.current?.focus({ preventScroll: true }) } }}><Icon name={searching ? 'close' : 'search'} /></button>}
          <input ref={input} type="text" value={query} tabIndex={searching ? 0 : -1} aria-label="Search formats by name or extension" placeholder={isApp ? `Search ${FORMATS.length} formats` : 'Name or extension'} onChange={(e) => setQuery(e.target.value)} onBlur={() => { if (!query) setSearching(isApp) }}
            onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); setSearching(isApp) } }} />
        </div>
      </div>
      <p className="visually-hidden" role="status">{q && (hits.length === 1 ? '1 format found' : `${hits.length} formats found`)}</p>
      <ul className="formats">
        {shown.map((f) => {
          const n = f.read ? targetsFor(f).length : 0
          return (
            <li key={f.id} data-family={f.family}>
              <FileIcon family={f.family} />
              <div><span className="format-name">{f.label} <code>.{f.exts[0]}</code></span><span className="format-does">{f.read ? `Turns into ${n} formats${f.write ? '' : ', read only'}` : 'Output only'}</span></div>
              <Heart on={favourites.includes(f.id)} onChange={() => toggleFavourite(f.id)} label={`${f.label}, favorite`} />
            </li>
          )
        })}
      </ul>
      {!hits.length && <p className="block-intro">Nothing matches “{query}”.{!isApp && ' If you need it, open an issue on GitHub.'}</p>}
      {!isApp && !q && hits.length > 12 && <button type="button" className="button button-secondary" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${hits.length}`}</button>}
    </section>
  )
}
