import { useEffect, useState } from 'preact/hooks'
import { download, KINDS, megabytes, onSaved, refresh, room, roomTaken, savedState, sizeOfKind, stop, unsaved, type Part } from '../saved'
import { count } from './count'
import { Icon } from './parts'
import { go } from './back'
import { Sheet } from './sheet'
import { bytes, isApp, toast } from './store'

export function useSaved() {
  const [, redraw] = useState(0)
  useEffect(() => onSaved(() => redraw((n) => n + 1)), [])
  return savedState()
}
const device = (wide: boolean) => (wide ? 'device' : 'phone')
const start = (kinds = unsaved().map((k) => k.id)) => { count('option', 'download'); void download(kinds) }
const total = () => unsaved().reduce((n, k) => n + sizeOfKind(k), 0)

/** Settings: every kind of converter, with its size and a way to download it. */
export function Converters({ wide }: { wide: boolean }) {
  const { known, have, now, waiting, failed } = useSaved()
  const [size, setSize] = useState(0)
  const [asking, setAsking] = useState(false)
  useEffect(() => { void refresh() }, [])
  useEffect(() => { roomTaken().then(setSize, () => {}) }, [have.length, now?.kind])
  const left = unsaved(), some = left.length < KINDS.length
  const said = now ? `Downloading ${KINDS.find((k) => k.id === now.kind)!.name}` : failed ? 'Download stopped' : known && !left.length ? 'All converters are saved' : ''
  return <section>
    <h2 className="group-title">Converters</h2>
    <div className="card">
      {known && KINDS.map((k) => {
        const busy = now?.kind === k.id, saved = !left.includes(k), bad = failed?.kind === k.id && !busy ? failed.why : undefined
        const word = bad ? 'Try again' : 'Download'
        return <div key={k.id} className="cell converter">
          <span className="cell-text"><span>{k.name}</span><small className={bad && 'bad'}>{busy ? `${Math.round(now.got)} of ${now.of} MB` : bad === 'space' ? `Not enough space on this ${device(wide)}` : bad ? 'Download stopped' : `${sizeOfKind(k)} MB`}</small></span>
          {busy ? <button type="button" className="small-button" aria-label={`Stop downloading ${k.name}`} onClick={stop}>Stop</button>
            : saved ? <span className="converter-saved"><Icon name="check" size={18} />Saved</span>
              : waiting.includes(k.id) ? <span className="cell-value">Waiting</span>
                : <button type="button" className="small-button" aria-label={`${word}, ${k.name}, ${sizeOfKind(k)} MB`} onClick={() => start([k.id])}>{word}</button>}
          {busy && <span className="bar bar-large" role="progressbar" aria-label={`Downloading ${k.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((now.got / now.of) * 100)}><i style={`width:${(now.got / now.of) * 100}%`} /></span>}
        </div>
      })}
      {(size > 0 || !known) && !now && <>
        <div className="cell cell-row"><span>Space used</span><span className="cell-value">{size ? bytes(size) : 'None'}</span></div>
        {size > 0 && <button type="button" className="cell cell-row bad" aria-haspopup="dialog" onClick={() => setAsking(true)}>Remove saved converters</button>}
      </>}
    </div>
    {left.length > 0 && !now && <button type="button" className="button converter-all" onClick={() => start()}>{some ? 'Download the rest' : 'Download all'}, {total()} MB</button>}
    {known && <p className="note">{now ? 'Keep Decant open until this is done.' : failed ? (failed.why === 'space' ? 'Free some space, then try again.' : 'Check your connection, then try again.') : left.length ? 'Saved converters also work offline.' : 'Everything works offline.'}</p>}
    <span className="visually-hidden" role="status">{said}</span>
    {asking && <Sheet title={`Remove ${bytes(size)}?`} done="Cancel" onClose={() => setAsking(false)}>{(leave) => <>
      <p className="note">Decant downloads each converter again the next time you need it. Your files and favorites are not touched.</p>
      <button type="button" className="button" onClick={async () => { await roomTaken(true); setSize(0); toast('Converters removed'); leave() }}>Remove converters</button>
    </>}</Sheet>}
  </section>
}

/** On the start screen until everything is saved. It can't be closed, so it isn't forgotten. */
export function Reminder() {
  const { now } = useSaved()
  useEffect(() => { void refresh() }, [])
  if (!unsaved().length) return null
  return <div className="card reminder">
    <span className="cell-text"><b>{now ? 'Downloading converters' : 'Converters not saved yet'}</b><small>{now ? 'Keep Decant open until this is done.' : `${total()} MB, needed for some files.`}</small></span>
    <button type="button" className="small-button" onClick={() => { if (!now) start(); go('settings') }}>{now ? 'Show' : 'Download'}</button>
  </div>
}

/** Above the button of a file that can't be converted before something is downloaded. */
export const Notice = ({ parts, wide }: { parts: Part[]; wide: boolean }) => <p className="needs" role="status"><b>This needs a {megabytes(parts)} MB download</b><small>Only the first time. It is saved on this {device(wide)}.</small></p>

const asked = () => { try { return !!localStorage.getItem('download-asked') } catch { return true } }
/** The first time the installed app opens. It has to be answered. */
export function FirstWarning({ wide }: { wide: boolean }) {
  useSaved()
  const [done, setDone] = useState(asked)
  if (!isApp || done || !unsaved().length) return null
  const close = () => { try { localStorage.setItem('download-asked', '1') } catch { /* private window */ } setDone(true) }
  return <Sheet title="Decant needs a download" firm onClose={close}>{(leave) => <>
    <p>Your files are converted on this {device(wide)}, so the converters have to be saved here first. After that they work offline.</p>
    <div className="card">{unsaved().map((k) => <div key={k.id} className="cell cell-row"><span>{k.name}</span><span className="cell-value">{sizeOfKind(k)} MB</span></div>)}</div>
    <p className="firm-more">Uses about {Math.round(room() / 1e7) * 10} MB of space. You can also choose one by one in Settings.</p>
    <div className="firm-buttons">
      <button type="button" className="button" onClick={() => { start(); go('settings'); leave() }}>Download all, {total()} MB</button>
      <button type="button" className="button button-second" onClick={() => leave()}>Not now</button>
    </div>
  </>}</Sheet>
}
