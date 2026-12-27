import { useEffect, useRef, useState } from 'react'
import { defaultsFor, groupsFor, MAIN } from '../settings'
import { isClean } from '../formats'
import type { Control } from '../settings'
import { Field, visible } from './controls'
import { Preview } from './preview'
import { Details } from './details'
import { Icon, Tabs } from './motion'
import { Toast } from './toast'
import { growFrom, useBottomSheet } from './spring'
import { convertOne, SAVE, saveOutputs, setReading, setSettings, shareSettings, toast, useStore, type Job } from './store'

export function Sheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { jobs } = useStore()
  const job = jobs.find((j) => j.id === id)
  const dialog = useRef<HTMLDialogElement>(null)
  const back = useRef<((done: () => void) => void) | undefined>(undefined)
  useEffect(() => {
    // The button that was pressed: on a wide screen the sheet grows out of it and goes back into it.
    const opener = document.activeElement
    dialog.current!.showModal()
    back.current = growFrom(dialog.current!, opener)
    document.documentElement.classList.add('locked')
    return () => document.documentElement.classList.remove('locked')
  }, [])
  useEffect(() => { if (!job) onClose() }, [job])
  const { leave, hold } = useBottomSheet(dialog, () => dialog.current?.close())
  const close = () => leave(0, back.current)

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby="sheet-title" onClose={onClose} onCancel={(e) => { e.preventDefault(); close() }} onPointerDown={(e) => { if (e.target === dialog.current) close() }}>
      {job && <div className="sheet-body">
        <div className="sheet-grab" {...hold} aria-hidden="true" />
        <button type="button" className="sheet-close" onClick={close} aria-label="Close"><Icon name="close" /></button>
        <Content job={job} close={close} hold={hold} />
      </div>}
      {/* Nothing outside an open dialog can be pressed or is read out. */}
      <Toast />
    </dialog>
  )
}

function Content({ job, close, hold }: { job: Job; close: () => void; hold: ReturnType<typeof useBottomSheet>['hold'] }) {
  const { jobs } = useStore()
  const groups = groupsFor(job.from, job.to)
  const [tab, setTab] = useState(groups[0]?.title ?? '')
  const [every, setEvery] = useState(false)
  const player = useRef<HTMLMediaElement>(null)
  const group = groups.find((g) => g.title === tab) ?? groups[0]
  const defaults = defaultsFor(job.from, job.to)
  const changed = groups.some((g) => g.controls.some((c) => job.settings[c.key] !== defaults[c.key]))
  const siblings = jobs.filter((j) => j.id !== job.id && j.to.id === job.to.id && j.from.family === job.from.family).length
  const done = job.status === 'done'
  const change = (key: string, v: unknown) => setSettings(job.id, { ...job.settings, [key]: v })
  const controls = groups.flatMap((g) => g.controls)
  const main = controls.filter((c) => MAIN.has(c.key))
  // With only a few settings, or none worth putting first, there is nothing to fold away.
  const folds = controls.length > 5 && main.length > 0
  const field = (c: Control) => <Field key={c.key} control={c} value={job.settings[c.key]} onChange={(v) => change(c.key, v)} original={job.file.size} playhead={!done && ['start', 'end', 'at'].includes(c.key) ? () => player.current?.currentTime ?? 0 : undefined} />

  return (
    <>
      <header className="sheet-head" {...hold}>
        <h2 id="sheet-title">{isClean(job.to) ? (done ? 'Your clean file' : `Clean this ${job.from.label} file`) : done ? `Your ${job.to.label} file` : `${job.from.label} to ${job.to.label}`}</h2>
        <p>{job.file.name}</p>
      </header>
      <div className="sheet-columns">
        <Preview file={job.file} from={job.from} to={job.to} settings={job.settings} done={done ? job : undefined} player={player} />
        <section className="sheet-settings" aria-label="Settings">
          {job.readings.length > 1 && <div className="row"><label className="row-label" htmlFor="reading">Read this file as</label>
            <span className="select"><select id="reading" value={job.from.id} onChange={(e) => setReading(job.id, e.target.value)}>{job.readings.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select><Icon name="chevron" size={16} /></span></div>}
          {!group ? <p className="preview-note">{job.to.label} needs no settings. The font’s shapes and spacing stay exactly the same.</p> : folds && !every ? <div className="rows" key="main">{main.filter((c) => visible(c, job.settings)).map(field)}</div> : <>
            {groups.length > 1 && <div className="scroll-tabs"><Tabs items={groups.map((g) => [g.title, g.title])} value={group.title} onChange={setTab} label="Settings group" role="tablist" /></div>}
            <div className="rows" key={group.title}>{group.controls.filter((c) => visible(c, job.settings)).map(field)}</div>
          </>}
          {folds && <button type="button" className="small-button fold" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Show fewer settings' : `Show all ${controls.length} settings`}<Icon name="chevron" size={14} /></button>}
          {(job.from.family === 'image' || job.from.family === 'video') && <Details job={job} />}
        </section>
      </div>
      <footer className="sheet-foot">
        <div className="sheet-foot-left">
          {controls.length > 0 && <button type="button" className="small-button" disabled={!changed} onClick={() => setSettings(job.id, defaults)}>Reset</button>}
          {siblings > 0 && <button type="button" className="small-button" onClick={() => { const n = shareSettings(job.id); toast(`These settings now apply to ${n + 1} files.`) }}>Use for {siblings + 1} files</button>}
        </div>
        {done
          ? <button type="button" className="button" onClick={() => saveOutputs(job.outputs, job.file.name)}><Icon name="down" />{SAVE}</button>
          : <button type="button" className="button" onClick={() => { convertOne(job.id); close() }}><Icon name={isClean(job.to) ? 'eraser' : 'convert'} />{isClean(job.to) ? 'Clean' : 'Convert'}</button>}
      </footer>
    </>
  )
}
