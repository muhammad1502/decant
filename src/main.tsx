import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import './styles/app.css'
import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FileShapes } from './ui/file-icon'
import { DropVeil, Hero, useFilePicker } from './ui/hero'
import { Queue } from './ui/queue'
import { FormatsList } from './ui/formats-list'
import { Sheet } from './ui/sheet'
import { Toast } from './ui/toast'
import { Icon, phoneTheme, ThemeButton } from './ui/motion'
import { CleanPage, CLEANABLE } from './ui/clean'
import { SettingsPage, TabBar, type Place, PLACES } from './ui/shell'
import { backGesture, tellBack } from './ui/back'
import { android, clearJobs, feel, isApp, onlyCleaning, receive, receiveShared, useStore } from './ui/store'

const REPO = 'https://github.com/muhammad1502/decant'
/** Read from the page, so the quote is the rule the browser is really following. */
const rule = document.querySelector<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy"]')?.content.split('; ').find((r) => r.startsWith('connect-src')) ?? "connect-src 'self' blob:"

/** On the website Clean has its own address, so Back, reload and a shared link all work. */
const placeInAddress = (): Place => (location.hash === '#clean' ? 'clean' : 'convert')

function App() {
  const { jobs } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const picker = useFilePicker()
  const [place, setPlace] = useState<Place>(placeInAddress)
  const spots = useRef<Partial<Record<Place, number>>>({})
  const home = !jobs.length
  const cleaning = home ? place === 'clean' : onlyCleaning(jobs)
  const go = (to: Place) => {
    if (to === place) return scrollTo({ top: 0, behavior: 'smooth' })
    spots.current[place] = scrollY
    setPlace(to)
  }
  useEffect(() => {
    if (isApp) return
    const follow = () => setPlace(placeInAddress())
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  const first = useRef(true)
  useEffect(() => {
    if (isApp) return
    document.title = place === 'clean' ? 'Decant: clean photos and videos' : 'Decant: convert files on your own device'
    // The link that was pressed is gone, so the keyboard goes on from the top of the new page.
    if (!first.current && home) document.getElementById('main')!.focus({ preventScroll: true })
    first.current = false
  }, [place])
  // Every place is found as it was left.
  useLayoutEffect(() => { if (isApp || home) scrollTo({ top: home ? spots.current[place] ?? 0 : 0, behavior: 'instant' }) }, [place, home])
  // Leaving the files leads back to the place they belong to.
  useEffect(() => { if (!home) setPlace(cleaning ? 'clean' : 'convert') }, [home, cleaning])
  useEffect(tellBack)
  const busy = jobs.some((j) => j.status === 'working')
  useEffect(() => {
    android?.awake(busy)
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  return (
    <>
      {isApp ? home && <header className="bar"><span className="bar-title" aria-hidden="true">{PLACES.find(([id]) => id === place)![1]}</span></header> : <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="nav"><nav aria-label="Main">
        <a className="brand" href="./" aria-label="Decant, home" onClick={(e) => { e.preventDefault(); if (jobs.length) clearJobs(); if (location.hash) location.hash = ''; setPlace('convert') }}><svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true"><rect className="mark-a" x="3" y="3" width="12" height="26" rx="6" /><rect className="mark-b" x="17" y="3" width="12" height="26" rx="6" /></svg><span>Decant</span></a>
        <div className="nav-links">{home && (place === 'clean' ? <a href="#convert" onClick={() => go('convert')}>Convert</a> : <><a href="#clean" onClick={() => go('clean')}>Clean</a><a href="#formats">Formats</a><a className="nav-more" href="#privacy">Privacy</a></>)}<a className="icon-button" href={REPO} target="_blank" rel="noopener noreferrer" aria-label="Source code on GitHub, opens in a new tab"><Icon name="github" /></a><ThemeButton /></div>
      </nav></header>
      </>}
      <main id="main" tabIndex={-1}>
        {picker.element}
        {/* With files on the page, only the files are on the page. */}
        {jobs.length > 0 ? <Queue onOpen={setOpen} onAdd={() => (cleaning ? picker.open(CLEANABLE, 'clean') : picker.open())} /> : isApp ? <div className="place" key={place}>
          {place === 'convert' ? <Hero open={picker.open} /> : place === 'clean' ? <CleanPage open={picker.open} /> : place === 'formats' ? <FormatsList /> : <SettingsPage repo={REPO} />}
        </div> : place === 'clean' ? <CleanPage open={picker.open} /> : <>
        <Hero open={picker.open} />
        <FormatsList />
        <section className="block" id="privacy" aria-labelledby="privacy-title">
          <h2 id="privacy-title">Your files stay here</h2>
          <figure className="quote">
            <blockquote><code>“{rule}”</code></blockquote>
            <figcaption>This rule is written into the page. It tells your browser to refuse any connection to another server, so a file can’t leave even by mistake.</figcaption>
          </figure>
          <dl className="facts">
            <div><dt>Offline</dt><dd>Each converter is saved the first time you use it. After that it works with no connection.</dd></div>
            <div><dt>First use</dt><dd>Converters are full programs, so the first conversion of each kind downloads 16 to 91 MB.</dd></div>
            <div><dt>Tracking</dt><dd>No accounts, cookies or analytics. Your theme and favorites are stored in this browser.</dd></div>
            <div><dt>Limits</dt><dd>Files up to about 2 GB. Long videos are slower here than in a desktop app.</dd></div>
          </dl>
        </section>
        </>}
      </main>
      {isApp ? home && <TabBar at={place} onGo={go} /> : home && <footer className="footer"><p>Built on ImageMagick, FFmpeg, pandoc, Typst, PDF.js, SheetJS and libarchive.</p><p>Free software under the <a href={`${REPO}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer">GPL<span className="visually-hidden">, opens in a new tab</span></a>.</p></footer>}
      {open && <Sheet id={open} onClose={() => setOpen(null)} />}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><clipPath id="heart"><path d="M12 20.3 4.3 12.7a4.9 4.9 0 0 1 6.9-6.9l.8.8.8-.8a4.9 4.9 0 0 1 6.9 6.9Z" /></clipPath><FileShapes /></svg>
      <DropVeil to={cleaning ? 'clean' : undefined} />
      {!open && <Toast />}
    </>
  )
}

if (isApp) {
  const editable = (e: Event) => (e.target as Element).closest?.('input, pre')
  // No page menu on a long press. Focus rings wait for a real keyboard.
  document.addEventListener('contextmenu', (e) => { if (!editable(e)) e.preventDefault() })
  document.addEventListener('keydown', (e) => { if (e.key === 'Tab' || (e.key.startsWith('Arrow') && !editable(e))) document.documentElement.dataset.keys = '' })
  document.addEventListener('pointerdown', () => { delete document.documentElement.dataset.keys })
  document.addEventListener('click', (e) => { if ((e.target as Element).closest?.('[role=switch], [role=radio], [role=tab], [role=option], .tile, .heart, .picks button, .tab-bar button')) feel('tick') })
}

if (android) {
  Object.assign(window, { decantBack: backGesture, decantReceive: receive, decantNight: phoneTheme })
  void receive()
} else void receiveShared()

createRoot(document.getElementById('root')!).render(<App />)
// The Android app holds every file already.
if (import.meta.env.PROD && !android && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {})
