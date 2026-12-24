import { useEffect, useRef, useState } from 'react'
import { defaultsFor, groupsFor, MAIN } from '../settings'
import { isClean } from '../formats'
import type { Control } from '../settings'
import { Field, visible } from './controls'
import { Preview } from './preview'
import { Details } from './details'
import { Icon, Tabs } from './motion'
import { Spring } from './spring'
import { convertOne, SAVE, saveOutputs, setReading, setSettings, shareSettings, toast, useStore, type Job } from './store'

export function Sheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { jobs } = useStore()
  const job = jobs.find((j) => j.id === id)
  const dialog = useRef<HTMLDialogElement>(null)
  const motion = useRef<{ phone: boolean; spring: Spring } | null>(null)

  useEffect(() => {
    const el = dialog.current!
    // The control that was pressed: the sheet grows out of it and goes back into it.
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
    el.showModal()
    document.documentElement.classList.add('locked')
    el.dataset.springing = ''
    const phone = matchMedia('(max-width: 734px)').matches
    const spring = phone
      ? new Spring(1, (p) => { el.style.translate = `0 ${(p * el.offsetHeight).toFixed(1)}px` }, { duration: 0.5, bounce: 0 })
      : new Spring(0, (p) => grow(el, opener, p), { duration: 0.55, bounce: 0.12 })
    motion.current = { phone, spring }
    spring.set(phone ? 1 : 0)
    void spring.to(phone ? 0 : 1)
    return () => { spring.stop(); document.documentElement.classList.remove('locked') }
  }, [])
  useEffect(() => { if (!job) onClose() }, [job])

  const close = (velocity?: number) => {
    const el = dialog.current!, m = motion.current
    if (!m || el.dataset.closing !== undefined) return
    el.dataset.closing = ''
    // Going away is quicker than arriving, as on iOS.
    void m.spring.tune({ duration: 0.35, bounce: 0 }).to(m.phone ? 1 : 0, velocity).then(() => el.close())
  }

  // Drag down or flick to dismiss, on phones. The release speed carries into the spring, so the sheet
  // either keeps going with the finger or swings back from wherever it was let go.
  const drag = useRef<{ y: number; start: number; last: number; at: number; speed: number } | null>(null)
  const grab = (e: React.PointerEvent) => {
    const m = motion.current
    if (!m?.phone) return
    m.spring.stop()
    drag.current = { y: e.clientY, start: m.spring.value, last: e.clientY, at: e.timeStamp, speed: 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const pull = (e: React.PointerEvent) => {
    const d = drag.current, m = motion.current
    if (!d || !m) return
    const h = dialog.current!.offsetHeight
    const dt = Math.max(1, e.timeStamp - d.at)
    d.speed = (e.clientY - d.last) / h / (dt / 1000)
    d.last = e.clientY; d.at = e.timeStamp
    m.spring.set(Math.max(0, d.start + (e.clientY - d.y) / h))
  }
  const drop = () => {
    const d = drag.current, m = motion.current
    if (!d || !m) return
    drag.current = null
    const h = dialog.current!.offsetHeight
    if (m.spring.value * h > 110 || d.speed * h > 600) close(d.speed)
    else void m.spring.to(0, d.speed)
  }

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby="sheet-title" onClose={onClose} onCancel={(e) => { e.preventDefault(); close() }} onPointerDown={(e) => { if (e.target === dialog.current) close() }}>
      {job && <div className="sheet-body">
        <div className="sheet-grab" onPointerDown={grab} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop} aria-hidden="true" />
        <button type="button" className="sheet-close" onClick={() => close()} aria-label="Close"><Icon name="close" /></button>
        <Content job={job} close={close} />
      </div>}
    </dialog>
  )
}

function Content({ job, close }: { job: Job; close: () => void }) {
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
      <header className="sheet-head">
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
          : <button type="button" className="button" onClick={() => { convertOne(job.id); close() }}><Icon name="convert" />{isClean(job.to) ? 'Clean' : 'Convert'}</button>}
      </footer>
    </>
  )
}

/**
 * Container transform: at 0 the sheet covers exactly the control that opened it, at 1 it is the full sheet.
 * The box moves and stretches while its contents fade in once there is room for them.
 */
function grow(el: HTMLElement, opener: HTMLElement | null, p: number) {
  const box = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }
  const from = opener?.isConnected ? opener.getBoundingClientRect() : null
  const start = from && from.width ? from : { left: box.left + box.width / 2 - 40, top: box.top + box.height / 2 - 30, width: 80, height: 60 }
  const q = 1 - p
  const sx = 1 + (start.width / box.width - 1) * q
  const sy = 1 + (start.height / box.height - 1) * q
  el.style.transformOrigin = '0 0'
  el.style.transform = `translate(${((start.left - box.left) * q).toFixed(1)}px, ${((start.top - box.top) * q).toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`
  el.style.setProperty('--reveal', Math.min(1, Math.max(0, (p - 0.35) / 0.45)).toFixed(3))
}
