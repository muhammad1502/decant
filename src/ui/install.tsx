import { useEffect, useState } from 'preact/hooks'
import { count } from './count'
import { Icon } from './parts'
import { Sheet } from './sheet'
import { android, isApp, toast } from './store'

/** Chrome's own question, kept until someone presses the button. Not in TypeScript's list of events. */
type Ask = Event & { prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }> }
let ask: Ask | undefined
let added = isApp
const changed = new EventTarget()
const tell = () => changed.dispatchEvent(new Event('change'))
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e as Ask; tell() })
addEventListener('appinstalled', () => { ask = undefined; added = true; tell(); toast('Decant is installed') })

const agent = navigator.userAgent
// An iPad says it is a Mac, but a Mac has no touch screen.
const apple = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
/** Pages opened inside another app, such as a LinkedIn post, can't be added from there. */
const inside = /LinkedInApp|FBAN|FBAV|Instagram|; wv\)/.test(agent)

/** 'ask' opens the browser's own question. 'steps' means the browser only lets a person do it by hand. */
function useWay(): 'ask' | 'steps' | null {
  const [, redraw] = useState(0)
  useEffect(() => {
    const see = () => redraw((n) => n + 1)
    changed.addEventListener('change', see)
    return () => changed.removeEventListener('change', see)
  }, [])
  return android || added || inside ? null : ask ? 'ask' : apple || /Android/.test(agent) ? 'steps' : null
}

function Steps({ onClose }: { onClose: () => void }) {
  return <Sheet title="Add to home screen" done="Done" onClose={onClose}>{() => <ol className="card steps">
    {(apple ? ['Tap Share in your browser. If you don’t see it, tap the three dots first.', 'Tap Add to Home Screen. You may need to scroll down.', 'Tap Add.']
      : ['Open your browser’s menu, the three dots.', 'Tap Add to Home screen or Install app.', 'Tap Install or Add.']).map((s, i) => <li key={s} className="cell"><b>{i + 1}</b>{s}</li>)}
  </ol>}</Sheet>
}

function useInstall() {
  const way = useWay()
  const [steps, setSteps] = useState(false)
  const start = async () => {
    count('option', 'install')
    if (!ask) return setSteps(true)
    // The question can only be asked once. Chrome sends a new one later if the answer was no.
    const question = ask
    ask = undefined
    await question.prompt()
    tell()
  }
  return { way, start, sheet: steps && <Steps onClose={() => setSteps(false)} /> }
}

export function InstallRow({ wide }: { wide: boolean }) {
  const { way, start, sheet } = useInstall()
  return way && <section><h2 className="group-title">App</h2><div className="card">
    <button type="button" className="cell cell-row" onClick={start}><span>{wide ? 'Install Decant' : 'Add to home screen'}</span><span className="cell-value"><Icon name="next" size={18} /></span></button>
  </div>{sheet}</section>
}

const refused = () => { try { return !!localStorage.getItem('install-no') } catch { return true } }
/** Shown once a file is done, when it is clear what Decant is good for. Closing it is remembered. Settings keeps the way in. */
export function InstallCard() {
  const { way, start, sheet } = useInstall()
  const [no, setNo] = useState(refused)
  // Without Chrome's question, an Android browser may have Decant already or not be able to add it.
  if (!sheet && (no || !(way === 'ask' || (way && apple)))) return null
  return <div className="card install">
    <span className="cell-text"><b>Keep Decant on your phone</b><small>Opens from your home screen</small></span>
    <button type="button" className="small-button" onClick={start}>Add</button>
    <button type="button" className="icon-button" aria-label="Don’t show this again" onClick={() => { setNo(true); try { localStorage.setItem('install-no', '1') } catch { /* private window */ } }}><Icon name="close" size={18} /></button>
    {sheet}
  </div>
}
