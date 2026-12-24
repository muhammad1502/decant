import { useEffect, useState } from 'react'
import { Icon, Tabs } from './motion'
import { isApp } from './store'

const REPO = 'https://github.com/muhammad1502/decant'
/** Read from the page, so the quote is the rule the browser is really following. */
const rule = () => document.querySelector<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy"]')?.content.split('; ').find((r) => r.startsWith('connect-src')) ?? "connect-src 'self' blob:"

type Look = 'system' | 'light' | 'dark'
const dark = matchMedia('(prefers-color-scheme: dark)')
const saved = (): Look => { try { const v = localStorage.getItem('theme-mode'); return v === 'light' || v === 'dark' ? v : 'system' } catch { return 'system' } }

/** Puts a look on the page. The Android app follows the theme-color meta tag for its system bars. */
function apply(look: Look, animate = true) {
  const next = look === 'system' ? (dark.matches ? 'dark' : 'light') : look
  if (document.documentElement.dataset.theme === next) return
  const set = () => {
    document.documentElement.dataset.theme = next
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', next === 'dark' ? '#0e1513' : '#f8fbfa')
  }
  if (animate && document.startViewTransition) document.startViewTransition(set)
  else set()
}
// Following the phone's own setting until a look is picked here.
dark.addEventListener('change', () => { if (saved() === 'system') apply('system') })

function Appearance() {
  const [look, setLook] = useState<Look>(saved)
  useEffect(() => apply(look, false), [])
  const pick = (v: Look) => {
    setLook(v)
    try { if (v === 'system') localStorage.removeItem('theme-mode'); else localStorage.setItem('theme-mode', v) } catch { /* private window */ }
    apply(v)
  }
  return <Tabs items={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} value={look} onChange={pick} label="Appearance" />
}

export function About() {
  return (
    <section className="screen" aria-labelledby="about-title">
      <h1 className="large-title" id="about-title">About</h1>

      <h2 className="group-title">Your files stay here</h2>
      <div className="group">
        <p className="group-text"><code>“{rule()}”</code></p>
        <p className="group-text group-note">This rule is written into the app. It refuses any connection to another server, so a file can’t leave even by mistake.{isApp ? ' The Android app also has no internet permission.' : ''}</p>
      </div>
      <ul className="group">
        <li className="group-row"><Icon name="lock" /><span><b>Offline</b><small>{isApp ? 'Every converter is inside the app.' : 'Each converter is saved the first time you use it. After that it works with no connection.'}</small></span></li>
        {!isApp && <li className="group-row"><Icon name="down" /><span><b>First use</b><small>Converters are full programs, so the first conversion of each kind downloads 16 to 91 MB.</small></span></li>}
        <li className="group-row"><Icon name="eye" /><span><b>No tracking</b><small>No accounts, cookies or analytics. Your theme and favorites stay on this device.</small></span></li>
        <li className="group-row"><Icon name="sliders" /><span><b>Limits</b><small>Files up to about 2 GB. Long videos are slower here than in a desktop app.</small></span></li>
      </ul>

      <h2 className="group-title" id="look-title">Appearance</h2>
      <div className="group group-pad"><Appearance /></div>

      <h2 className="group-title">Built on</h2>
      <div className="group">
        <p className="group-text group-note">ImageMagick, FFmpeg, pandoc, Typst, PDF.js, SheetJS and libarchive. Clean reads and removes details with code from Plainframe. Decant is free software under the GPL.</p>
        <a className="group-row group-link" href={REPO} target="_blank" rel="noopener noreferrer"><Icon name="github" /><span><b>Source code</b><small>github.com/muhammad1502/decant</small></span><Icon name="arrow" size={16} /><span className="visually-hidden">, opens in a new tab</span></a>
      </div>
    </section>
  )
}
