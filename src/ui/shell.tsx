import { useState } from 'react'
import { chooseTheme, Icon, savedTheme, Tabs, type Theme } from './motion'
import { android } from './store'

/** The app's three places, as Android and Apple both do it: always in the same spot, one tap apart. */
export const PLACES = [['convert', 'Convert', 'convert'], ['clean', 'Clean', 'eraser'], ['formats', 'Formats', 'files'], ['settings', 'Settings', 'gear']] as const
export type Place = (typeof PLACES)[number][0]

export function TabBar({ at, onGo }: { at: Place; onGo: (to: Place) => void }) {
  return (
    <nav className="tab-bar" aria-label="Main">
      {PLACES.map(([id, name, icon]) => (
        // Back leads to the first place before it leaves the app.
        <button key={id} type="button" aria-current={at === id ? 'page' : undefined} data-back={id === 'convert' && at !== id ? '' : undefined} onClick={() => onGo(id)}>
          <span className="tab-mark"><Icon name={icon} size={24} /></span>{name}
        </button>
      ))}
    </nav>
  )
}

export function SettingsPage({ repo }: { repo: string }) {
  const [theme, setTheme] = useState(savedTheme)
  return (
    <section className="block" aria-labelledby="settings-title">
      <h1 id="settings-title">Settings</h1>
      <h2 className="group-title" id="look">Appearance</h2>
      <div className="group group-pick">
        <Tabs<Theme> items={[['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']]} value={theme} label="Appearance" onChange={(t) => { setTheme(t); chooseTheme(t) }} />
      </div>
      <h2 className="group-title">Your files</h2>
      <dl className="group">
        <div><dt>Privacy</dt><dd>{android ? 'Decant has no internet permission, so Android itself keeps your files on this phone.' : 'Files are converted on this device and never uploaded.'}</dd></div>
        <div><dt>Saved to</dt><dd>Your Downloads folder.</dd></div>
        <div><dt>Limits</dt><dd>Files up to about 2 GB. Keep Decant open while a long video converts.</dd></div>
      </dl>
      <h2 className="group-title">About</h2>
      <dl className="group">
        {android && <div><dt>Version</dt><dd>{android.version()}</dd></div>}
        <div><dt>Built on</dt><dd>ImageMagick, FFmpeg, pandoc, Typst, PDF.js, SheetJS and libarchive.</dd></div>
      </dl>
      <a className="group group-link" href={`${repo}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer"><span>Free software, GPL license</span><Icon name="arrow" /></a>
    </section>
  )
}
