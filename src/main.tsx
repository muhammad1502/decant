import './engines/older'
import './styles/app.css'
import { render, type ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { FileShapes } from './ui/file-icon'
import { Icon, phoneTheme, usePill, useWide, type IconName } from './ui/parts'
import { DropVeil, Work } from './ui/work'
import { FormatsPage, SettingsPage } from './ui/settings-page'
import { Toast } from './ui/toast'
import { backGesture, tellBack } from './ui/back'
import { FirstWarning } from './ui/downloads'
import { count, countOpen } from './ui/count'
import { topUp } from './saved'
import { android, feel, isApp, receive, receiveShared, useStore } from './ui/store'

const PLACES: [Place, string, IconName][] = [['convert', 'Convert', 'convert'], ['clean', 'Clean', 'eraser'], ['settings', 'Settings', 'gear']]
type Place = 'convert' | 'clean' | 'settings' | 'formats' | 'favorites'
/** Each place has its own address, so Back, reload and a shared link all work. */
const here = (): Place => { const at = location.hash.slice(1) as Place; return ['clean', 'settings', 'formats', 'favorites'].includes(at) ? at : 'convert' }
const tabOf = (p: Place) => (p === 'formats' || p === 'favorites' ? 'settings' : p)

function App() {
  const { jobs } = useStore()
  const wide = useWide()
  const [place, setPlace] = useState(here)
  useEffect(() => {
    const follow = () => setPlace(here())
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  useEffect(() => count('screen', place), [place])
  useEffect(() => { document.title = place === 'clean' ? 'Decant: clean photos and videos' : tabOf(place) === 'settings' ? 'Decant settings' : 'Decant: convert files on your own device' }, [place])
  useEffect(tellBack)
  const busy = jobs.some((j) => j.status === 'working')
  useEffect(() => {
    android?.awake(busy)
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  const tab = tabOf(place)
  const link = ([id, name, icon]: (typeof PLACES)[number], text = true) => (
    // On Android, Back leads to the first place before it leaves the app.
    <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined} aria-label={text ? undefined : name} data-back={id === 'convert' && tab !== id ? '' : undefined} className={text ? undefined : 'icon-button tint'}>
      {(!wide || !text) && <Icon name={icon} size={24} />}{text && name}
    </a>
  )
  return (
    <div className="app" data-place={tab}>
      {wide && <header className="top">
        <a className="brand" href="#convert" aria-label="Decant"><svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true"><rect className="mark-a" x="3" y="3" width="12" height="26" rx="6" /><rect className="mark-b" x="17" y="3" width="12" height="26" rx="6" /></svg>Decant</a>
        <Segment>{PLACES.slice(0, 2).map((p) => link(p))}</Segment>
        {link(PLACES[2], false)}
      </header>}
      {place === 'formats' || place === 'favorites' ? <FormatsPage key={place} favorites={place === 'favorites'} /> : place === 'settings' ? <SettingsPage /> : <Work key={place} clean={place === 'clean'} wide={wide} />}
      <Toast />
      {!wide && <nav className="tab-bar" aria-label="Main"><span className="tab-pill" aria-hidden="true" style={`--at:${PLACES.findIndex(([id]) => id === tab)}`} />{PLACES.map((p) => link(p))}</nav>}
      <FirstWarning wide={wide} />
      <DropVeil clean={place === 'clean'} />
      <FileShapes />
    </div>
  )
}

function Segment({ children }: { children: ComponentChildren }) {
  const { box, pill } = usePill<HTMLElement>('[aria-current]')
  return <nav className="segment" aria-label="Main" ref={box}><span className="tabs-pill" ref={pill} aria-hidden="true" />{children}</nav>
}

const editable = (e: Event) => (e.target as Element).closest?.('input, pre')
if (isApp) {
  // No page menu on a long press. Focus rings wait for a real keyboard.
  document.addEventListener('contextmenu', (e) => { if (!editable(e)) e.preventDefault() })
  document.addEventListener('keydown', (e) => { if (e.key === 'Tab' || (e.key.startsWith('Arrow') && !editable(e))) document.documentElement.dataset.keys = '' })
  document.addEventListener('pointerdown', () => { delete document.documentElement.dataset.keys })
  document.addEventListener('click', (e) => { if ((e.target as Element).closest?.('[role=switch], [role=radio], .chip, .heart, .tab-bar a')) feel('tick') })
}

// A slider jumps to the finger at once, even when the finger is only there to scroll. When the browser takes the touch for scrolling, the slider goes back.
let held: { slider: HTMLInputElement; value: string } | undefined
document.addEventListener('pointerdown', (e) => { const t = e.target; held = t instanceof HTMLInputElement && t.type === 'range' ? { slider: t, value: t.value } : undefined }, true)
document.addEventListener('pointercancel', () => {
  if (held && held.slider.value !== held.value) { held.slider.value = held.value; held.slider.dispatchEvent(new Event('input', { bubbles: true })) }
  held = undefined
}, true)

if (android) {
  Object.assign(window, { decantBack: backGesture, decantReceive: receive, decantNight: phoneTheme })
  void receive()
} else void receiveShared()

countOpen(isApp)
render(<App />, document.getElementById('root')!)
// The Android app holds every file already.
if (import.meta.env.PROD && !android && 'serviceWorker' in navigator) {
  // On a first visit the page loads before the service worker can save it, so it is asked for again, or it would not open offline.
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => {
    const loaded = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => r.initiatorType !== 'beacon' && r.name.startsWith(location.origin)).map((r) => r.name)
    for (const url of new Set([location.pathname, ...loaded])) fetch(url).catch(() => {})
  }, { once: true })
  navigator.serviceWorker.register('./sw.js').catch(() => {})
  void topUp()
}
