import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { FAMILIES, FORMATS, format, targetsFor, type Family } from '../formats'
import { counted } from './count'
import { FileIcon } from './file-icon'
import { InstallRow } from './install'
import { chooseTheme, Icon, savedTheme, Tabs, useWide, type Theme } from './parts'
import { find, Search } from './picker'
import { Sheet } from './sheet'
import { android, bytes, toast, toggleFavourite, useStore } from './store'
import { short } from './words'

const REPO = 'https://github.com/muhammad1502/decant'

const Group = ({ title, children }: { title: string; children: ComponentChildren }) => <section><h2 className="group-title">{title}</h2>{children}</section>
const Fact = ({ name, children }: { name: string; children: ComponentChildren }) => <div className="cell cell-fact"><span className="cell-text"><b>{name}</b><small>{children}</small></span></div>

/** The converters the service worker kept, which are most of what Decant stores. The page itself stays, so it still opens offline. */
async function saved(remove = false) {
  if (!('caches' in window) || !(await caches.has('decant-1'))) return 0
  const cache = await caches.open('decant-1')
  let size = 0
  for (const req of await cache.keys()) {
    if (!/\.(wasm|ttf)$/.test(new URL(req.url).pathname)) continue
    if (remove) await cache.delete(req)
    else size += (await (await cache.match(req))!.blob()).size
  }
  return size
}

export function SettingsPage() {
  const { favourites } = useStore()
  const [theme, setTheme] = useState(savedTheme)
  const [size, setSize] = useState<number>()
  const [asking, setAsking] = useState(false)
  const wide = useWide()
  useEffect(() => { if (!android) saved().then(setSize, () => setSize(0)) }, [])
  return (
    <main className="page" id="main">
      <h1 className="title">Settings</h1>
      <Group title="Appearance"><Tabs<Theme> items={[['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']]} value={theme} label="Appearance" onChange={(t) => { setTheme(t); chooseTheme(t) }} /></Group>
      <Group title="Formats"><div className="card">
        <a className="cell cell-row" href="#formats"><span>All formats</span><span className="cell-value">{FORMATS.length}<Icon name="next" size={18} /></span></a>
        <a className="cell cell-row" href="#favorites"><span>Favorites</span><span className="cell-value">{favourites.length ? favourites.slice(0, 3).map((id) => format(id)).filter(Boolean).map(short).join(', ') : 'None'}<Icon name="next" size={18} /></span></a>
      </div></Group>
      <InstallRow wide={wide} />
      {!android && <Group title="Storage"><div className="card">
        <div className="cell cell-row"><span>Saved converters</span><span className="cell-value">{size === undefined ? '' : size ? bytes(size) : 'None'}</span></div>
        {!!size && <button type="button" className="cell cell-row bad" aria-haspopup="dialog" onClick={() => setAsking(true)}>Remove saved converters</button>}
      </div></Group>}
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
      {asking && <Sheet title={`Remove ${bytes(size!)}?`} done="Cancel" onClose={() => setAsking(false)}>{(leave) => <>
        <p className="note">Decant downloads each converter again the next time you need it. Your files and favorites are not touched.</p>
        <button type="button" className="button" onClick={async () => { await saved(true); setSize(0); toast('Converters removed'); leave() }}>Remove converters</button>
      </>}</Sheet>}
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
