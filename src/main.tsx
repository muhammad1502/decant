import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import './styles/app.css'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { FileShapes } from './ui/file-icon'
import { DropVeil, Hero, useFilePicker } from './ui/hero'
import { Queue } from './ui/queue'
import { FormatsList } from './ui/formats-list'
import { Sheet } from './ui/sheet'
import { About } from './ui/about'
import { Icon } from './ui/motion'
import { feel, isApp, receiveShared, useStore } from './ui/store'

type Tab = 'convert' | 'formats' | 'about'
const TABS: { id: Tab; label: string; icon: 'convert' | 'grid' | 'info' }[] = [
  { id: 'convert', label: 'Convert', icon: 'convert' },
  { id: 'formats', label: 'Formats', icon: 'grid' },
  { id: 'about', label: 'About', icon: 'info' },
]

function App() {
  const { jobs, toast, toastKey, undo, undoLabel } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('convert')
  const [scrolled, setScrolled] = useState(false)
  const scrolls = useRef<Record<string, number>>({})
  const picker = useFilePicker()
  const busy = jobs.some((j) => j.status === 'working')
  useEffect(() => {
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  // The bar's small title and its edge appear once the screen's own heading has scrolled under it.
  useEffect(() => {
    const on = () => setScrolled(scrollY > 24)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [tab])

  /** Each section keeps its own place, as tab bars do. Tapping the current tab goes back to the top. */
  const go = (next: Tab) => {
    if (next === tab) { scrollTo({ top: 0, behavior: 'smooth' }); return }
    scrolls.current[tab] = scrollY
    setTab(next)
    feel('tick')
    requestAnimationFrame(() => scrollTo({ top: scrolls.current[next] ?? 0 }))
  }
  const title = tab === 'convert' ? (jobs.length ? (jobs.length === 1 ? '1 file' : `${jobs.length} files`) : 'Convert') : tab === 'formats' ? 'Formats' : 'About'

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar" data-scrolled={scrolled || undefined}>
        <div className="topbar-inner">
          <p className="topbar-title" aria-hidden="true">{title}</p>
        </div>
      </header>
      <main id="main" tabIndex={-1} data-tab={tab}>
        {picker.element}
        {tab === 'convert' && (jobs.length > 0 ? <Queue onOpen={setOpen} onAdd={() => picker.open()} /> : <Hero open={picker.open} />)}
        {tab === 'formats' && <FormatsList />}
        {tab === 'about' && <About />}
      </main>
      <nav className="tabbar" aria-label="Sections">
        {TABS.map((t) => (
          // Android's Back presses whichever control carries data-back, so leaving another tab goes back to Convert first.
          <button key={t.id} type="button" className="tab" aria-current={tab === t.id ? 'page' : undefined} data-back={t.id === 'convert' && tab !== 'convert' ? '' : undefined} onClick={() => go(t.id)}>
            <span className="tab-icon"><Icon name={t.icon} size={22} /></span>
            <span className="tab-label">{t.label}</span>
            {t.id === 'convert' && tab !== 'convert' && jobs.length > 0 && <span className="tab-badge" aria-label={`${jobs.length} files`}>{jobs.length}</span>}
          </button>
        ))}
      </nav>
      {open && <Sheet id={open} onClose={() => setOpen(null)} />}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><clipPath id="heart"><path d="M12 20.3 4.3 12.7a4.9 4.9 0 0 1 6.9-6.9l.8.8.8-.8a4.9 4.9 0 0 1 6.9 6.9Z" /></clipPath><FileShapes /></svg>
      <DropVeil />
      <div className="toast" role="status" aria-live="polite" data-on={toast ? '' : undefined} key={toastKey}>{toast}{undo && <button type="button" onClick={undo}>{undoLabel}</button>}</div>
    </>
  )
}

if (isApp) {
  const editable = (e: Event) => (e.target as Element).closest?.('input, pre')
  // No page menu on a long press. Focus rings wait for a real keyboard.
  document.addEventListener('contextmenu', (e) => { if (!editable(e)) e.preventDefault() })
  document.addEventListener('keydown', (e) => { if (e.key === 'Tab' || (e.key.startsWith('Arrow') && !editable(e))) document.documentElement.dataset.keys = '' })
  document.addEventListener('pointerdown', () => { delete document.documentElement.dataset.keys })
  document.addEventListener('click', (e) => { if ((e.target as Element).closest?.('[role=switch], [role=radio], [role=tab], [role=option], .tile, .heart, .picks button')) feel('tick') })
}

createRoot(document.getElementById('root')!).render(<App />)
;(window as { decantShared?: () => void }).decantShared = () => void receiveShared()
void receiveShared()
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {})
