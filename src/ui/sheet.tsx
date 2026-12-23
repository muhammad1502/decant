import { useEffect, useRef, useState } from 'react'
import { defaultsFor, groupsFor } from '../settings'
import { Field, visible } from './controls'
import { Preview } from './preview'
import { Icon, Tabs } from './motion'
import { convertOne, saveOutputs, setSettings, shareSettings, toast, useStore, type Job } from './store'

export function Sheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { jobs } = useStore()
  const job = jobs.find((j) => j.id === id)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal(); document.documentElement.classList.add('locked'); return () => document.documentElement.classList.remove('locked') }, [])
  useEffect(() => { if (!job) onClose() }, [job])
  const close = () => {
    const el = dialog.current!
    el.dataset.closing = ''
    setTimeout(() => el.close(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180)
  }

  // Drag down or flick to dismiss, on phones.
  const drag = useRef<{ y: number; at: number } | null>(null)
  const grab = (e: React.PointerEvent) => { drag.current = { y: e.clientY, at: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId) }
  const pull = (e: React.PointerEvent) => { if (drag.current) dialog.current!.style.translate = `0 ${Math.max(0, e.clientY - drag.current.y)}px` }
  const drop = (e: React.PointerEvent) => {
    if (!drag.current) return
    const d = e.clientY - drag.current.y, v = d / Math.max(1, e.timeStamp - drag.current.at)
    drag.current = null
    if (d > 110 || v > 0.6) close()
    else dialog.current!.style.translate = ''
  }

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby="sheet-title" onClose={onClose} onCancel={(e) => { e.preventDefault(); close() }} onPointerDown={(e) => { if (e.target === dialog.current) close() }}>
      {job && <div className="sheet-body">
        <div className="sheet-grab" onPointerDown={grab} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop} aria-hidden="true" />
        <button type="button" className="sheet-close" onClick={close} aria-label="Close"><Icon name="close" /></button>
        <Content job={job} close={close} />
      </div>}
    </dialog>
  )
}

function Content({ job, close }: { job: Job; close: () => void }) {
  const { jobs } = useStore()
  const groups = groupsFor(job.from, job.to)
  const [tab, setTab] = useState(groups[0]?.title ?? '')
  const player = useRef<HTMLMediaElement>(null)
  const group = groups.find((g) => g.title === tab) ?? groups[0]
  const defaults = defaultsFor(job.from, job.to)
  const changed = groups.some((g) => g.controls.some((c) => job.settings[c.key] !== defaults[c.key]))
  const siblings = jobs.filter((j) => j.id !== job.id && j.to.id === job.to.id && j.from.family === job.from.family).length
  const done = job.status === 'done'
  const change = (key: string, v: unknown) => setSettings(job.id, { ...job.settings, [key]: v })
  const total = groups.reduce((n, g) => n + g.controls.length, 0)

  return (
    <>
      <header className="sheet-head">
        <h2 id="sheet-title">{job.from.label} to {job.to.label}</h2>
        <p>{job.file.name}</p>
      </header>
      <div className="sheet-columns">
        <Preview file={job.file} from={job.from} to={job.to} settings={job.settings} done={done ? job : undefined} player={player} />
        <section className="sheet-settings" aria-label="Settings">
          {!group ? <p className="preview-note">{job.to.label} needs no settings. The font’s shapes and spacing stay exactly the same.</p> : <>
            {groups.length > 1 && <div className="scroll-tabs"><Tabs items={groups.map((g) => [g.title, g.title])} value={group.title} onChange={setTab} label="Settings group" role="tablist" /></div>}
            <div className="rows" key={group.title}>
              {group.controls.filter((c) => visible(c, job.settings)).map((c) => (
                <Field key={c.key} control={c} value={job.settings[c.key]} onChange={(v) => change(c.key, v)} playhead={!done && ['start', 'end', 'at'].includes(c.key) ? () => player.current?.currentTime ?? 0 : undefined} />
              ))}
            </div>
          </>}
        </section>
      </div>
      <footer className="sheet-foot">
        <div className="sheet-foot-left">
          {total > 0 && <button type="button" className="small-button" disabled={!changed} onClick={() => setSettings(job.id, defaults)}>Reset</button>}
          {siblings > 0 && <button type="button" className="small-button" onClick={() => { const n = shareSettings(job.id); toast(`These settings now apply to ${n + 1} files.`) }}>Use for {siblings + 1} files</button>}
        </div>
        {done
          ? <button type="button" className="button" onClick={() => saveOutputs(job.outputs, job.file.name)}><Icon name="down" />Download</button>
          : <button type="button" className="button" onClick={() => { convertOne(job.id); close() }}><Icon name="convert" />Convert</button>}
      </footer>
    </>
  )
}
