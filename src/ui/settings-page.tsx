import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { FAMILIES, FORMATS, format, targetsFor, type Family } from '../formats'
import { counted } from './count'
import { Converters } from './downloads'
import { FileIcon } from './file-icon'
import { InstallRow } from './install'
import { chooseTheme, Icon, savedTheme, Tabs, useWide, type Theme } from './parts'
import { find, Search } from './picker'
import { android, toggleFavourite, useStore } from './store'
import { short } from './words'

const REPO = 'https://github.com/muhammad1502/decant'

const Group = ({ title, children }: { title: string; children: ComponentChildren }) => <section><h2 className="group-title">{title}</h2>{children}</section>
const Fact = ({ name, children }: { name: string; children: ComponentChildren }) => <div className="cell cell-fact"><span className="cell-text"><b>{name}</b><small>{children}</small></span></div>

/** How far Settings was scrolled when Formats was opened, so Back returns to the same place. */
let left = 0

export function SettingsPage() {
  const page = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = page.current!, to = left
    left = 0
    if (!to) return
    // The page grows once the saved converters are counted, which can take a while. Until then it can be too short. A hand on it ends the wait.
    const end = () => watch.disconnect(), watch = new ResizeObserver(() => { el.scrollTop = to; if (el.scrollTop > to - 2) end() })
    el.scrollTop = to
    for (const part of el.children) watch.observe(part)
    el.addEventListener('pointerdown', end, { once: true })
    el.addEventListener('wheel', end, { once: true, passive: true })
    return end
  }, [])
  const leave = () => { left = page.current!.scrollTop }
  const { favourites } = useStore()
  const [theme, setTheme] = useState(savedTheme)
  const wide = useWide()
  return (
    <main className="page" id="main" ref={page}>
      <h1 className="title">Settings</h1>
      <Group title="Appearance"><Tabs<Theme> items={[['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']]} value={theme} label="Appearance" onChange={(t) => { setTheme(t); chooseTheme(t) }} /></Group>
      <Group title="Formats"><div className="card">
        <a className="cell cell-row" href="#formats" onClick={leave}><span>All formats</span><span className="cell-value">{FORMATS.length}<Icon name="next" size={18} /></span></a>
        <a className="cell cell-row" href="#favorites" onClick={leave}><span>Favorites</span><span className="cell-value">{favourites.length ? favourites.slice(0, 3).map((id) => format(id)).filter(Boolean).map(short).join(', ') : 'None'}<Icon name="next" size={18} /></span></a>
      </div></Group>
      <InstallRow wide={wide} />
      {!android && <Converters wide={wide} />}
      <Group title="Privacy"><div className="card">
        <Fact name="Files stay on this device">{android ? 'Decant has no internet permission, so Android itself keeps your files on this phone.' : 'They are converted here and never uploaded. ' + (counted ? 'The page can only reach its own server and Cloudflare’s visit counter.' : 'The page refuses any connection to another server.')}</Fact>
        {counted ? <Fact name="Usage counts">Visits, page speed and which formats and options are used are counted as totals, without cookies or accounts. Your files and their names are never sent.</Fact>
          : <Fact name="No tracking">No accounts, cookies or analytics.</Fact>}
      </div></Group>
      <Group title="About"><div className="card">
        <Fact name="Limits">Files up to about 2 GB. Keep Decant open while a long video converts.</Fact>
        <Fact name="Built on">ImageMagick, FFmpeg, Mediabunny, LAME, pandoc, Typst, PDF.js, SheetJS and libarchive.</Fact>
        {android && <div className="cell cell-row"><span>Version</span><span className="cell-value">{android.version()}</span></div>}
        <a className="cell cell-row" href={REPO} target="_blank" rel="noopener noreferrer"><span>Source code<span className="visually-hidden">, opens in a new tab</span></span><span className="cell-value"><Icon name="next" size={18} /></span></a>
        <a className="cell cell-row" href={`${REPO}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer"><span>Free software, GPL license<span className="visually-hidden">, opens in a new tab</span></span><span className="cell-value"><Icon name="next" size={18} /></span></a>
      </div></Group>
    </main>
  )
}

export function FormatsPage({ favorites }: { favorites: boolean }) {
  const { favourites } = useStore()
  const [family, setFamily] = useState<Family | 'loved'>(favorites ? 'loved' : 'image')
  const [query, setQuery] = useState('')
  const hits = query.trim() ? find(FORMATS, query) : FORMATS.filter((f) => (family === 'loved' ? favourites.includes(f.id) : f.family === family))
  const chips: [Family | 'loved', string][] = [['loved', 'Favorites'], ...FAMILIES.map((f): [Family, string] => [f.id, f.plural])]
  return (
    <main className="page page-formats" id="main">
      <header className="page-bar"><a className="plain plain-back" href="#settings" data-back=""><Icon name="back" size={18} />Settings</a><h1 className="title">Formats</h1></header>
      <Search value={query} onInput={setQuery} label={`Search ${FORMATS.length} formats`} />
      {!query.trim() && <div className="chips chips-scroll" role="group" aria-label="Kind of file">{chips.map(([id, name]) => <button key={id} type="button" className="chip" aria-pressed={id === family} onClick={() => setFamily(id)}>{name}</button>)}</div>}
      <p className="visually-hidden" role="status">{query.trim() ? `${hits.length} formats found` : ''}</p>
      {hits.length > 0 && <div className="card">
        {hits.map((f) => {
          const n = f.read ? targetsFor(f).length : 0, on = favourites.includes(f.id)
          return (
            <div key={f.id} className="cell">
              <FileIcon family={f.family} ext={f.exts[0]} />
              <span className="cell-text"><span>{f.label}</span><small>{f.read ? `Becomes ${n} formats${f.write ? '' : ', read only'}` : 'Output only'}</small></span>
              {f.write && <button type="button" className="icon-button heart" aria-pressed={on} aria-label={`${f.label}, favorite`} onClick={() => toggleFavourite(f.id)}><Icon name="heart" /></button>}
            </div>
          )
        })}
      </div>}
      {!hits.length && (query.trim() ? <div className="empty"><b>No format matches “{query}”</b><p>Check the spelling, or try the ending of the file name.</p></div>
        : <div className="empty"><b>No favorites yet</b><p>Tap a heart next to a format. Decant then picks it first for new files.</p></div>)}
    </main>
  )
}
