import { useEffect, useRef, useState } from 'react'
import { targetsFor, type Format } from '../formats'
import { groupsFor } from '../settings'
import { pictureOf } from './preview'
import { FormatMenu } from './menu'
import { HoldButton, Icon, useMagnet } from './motion'
import { calm, Liquid, type LiquidHandle } from './liquid'
import { allOutputs, bytes, clearJobs, convertAll, convertOne, moveJob, removeJob, saveOutputs, setAllTargets, setJoin, setReading, setTarget, stopAll, useStore, type Job } from './store'

const short = (f: Format) => (f.exts[0].length <= 5 && f.family !== 'document' ? f.exts[0].toUpperCase() : f.label.length <= 12 ? f.label : f.exts[0].toUpperCase())

function Thumb({ job }: { job: Job }) {
  const [url, setUrl] = useState<string | null>()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    let gone = false, made = ''
    const control = new AbortController()
    ;(async () => {
      let blob: Blob | null = null
      if (job.from.family === 'video') blob = await still(job.file)
      else if (job.file.size < 60e6) blob = await pictureOf(job.file, job.from, control.signal, 160)
      if (gone) return
      if (blob) made = URL.createObjectURL(blob)
      setUrl(made || null)
    })().catch(() => { if (!gone) setUrl(null) })
    return () => { gone = true; control.abort(new Error('Gone')); if (made) URL.revokeObjectURL(made) }
  }, [job.file, job.from])
  return (
    <span className="thumb" data-family={job.from.family} data-shown={shown || undefined} aria-hidden="true">
      {url === undefined && <span className="skeleton" />}
      {url && <img src={url} alt="" draggable={false} onLoad={() => setShown(true)} onError={() => setUrl(null)} />}
      {url === null && <span className="thumb-ext">{job.from.exts[0].slice(0, 4)}</span>}
    </span>
  )
}

/** One frame from near the start, or null when the browser can't play the file. */
function still(file: File): Promise<Blob | null> {
  return new Promise((ok) => {
    const v = document.createElement('video')
    const url = URL.createObjectURL(file)
    const end = (b: Blob | null) => { clearTimeout(late); URL.revokeObjectURL(url); ok(b) }
    const late = setTimeout(() => end(null), 6000)
    v.muted = true
    v.preload = 'auto'
    v.onerror = () => end(null)
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 0) / 4) }
    v.onseeked = () => {
      const c = document.createElement('canvas')
      const k = 160 / Math.max(v.videoWidth, v.videoHeight, 1)
      c.width = Math.max(1, v.videoWidth * k); c.height = Math.max(1, v.videoHeight * k)
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
      c.toBlob(end, 'image/webp')
    }
    v.src = url
  })
}

/** Two capsules. The left one pours into the right one as the file converts. */
function Vessel({ job }: { job: Job }) {
  const [open, setOpen] = useState<'from' | 'to' | null>(null)
  const left = useRef<HTMLButtonElement>(null), right = useRef<HTMLButtonElement>(null)
  const liquid = useRef<LiquidHandle>(null)
  const working = job.status === 'working'
  const level = job.status === 'done' ? 1 : working ? Math.max(0.04, job.progress) : 0
  useEffect(() => { if (job.status === 'done') liquid.current?.kick(90) }, [job.status])
  const several = job.readings.length > 1
  return (
    <div className="vessel" data-status={job.status}>
      <button type="button" className="capsule capsule-from" ref={left} data-family={job.from.family} disabled={!several || working} aria-haspopup={several ? 'dialog' : undefined}
        aria-label={several ? `${short(job.from)}. Change how this file is read` : `${short(job.from)}, the current format`} onClick={() => setOpen('from')}>{short(job.from)}{several && <Icon name="chevron" size={14} />}</button>
      <span className="spout" data-from={job.from.family} data-to={job.to.family} aria-hidden="true" />
      <button type="button" className="capsule capsule-to" ref={right} data-family={job.to.family} data-from={job.from.family} disabled={working} aria-haspopup="dialog" aria-expanded={open === 'to'}
        aria-label={`${short(job.to)}, the new format. Change it`} onClick={() => setOpen('to')}>
        <Liquid level={level} axis="x" ref={liquid} />
        <span className="capsule-text">{short(job.to)}{job.status === 'done' ? <Icon name="check" size={16} /> : !working && <Icon name="chevron" size={14} />}</span>
      </button>
      {open === 'from' && <FormatMenu anchor={left.current!} formats={job.readings} value={job.from.id} title="Read this file as" onPick={(f) => setReading(job.id, f)} onClose={() => setOpen(null)} />}
      {open === 'to' && <FormatMenu anchor={right.current!} formats={targetsFor(job.from)} value={job.to.id} title="Convert to" onPick={(f) => setTarget(job.id, f)} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Status({ job }: { job: Job }) {
  if (job.status === 'error') return <span className="job-meta job-error">Not converted. {job.error}</span>
  if (job.status === 'working') return <span className="job-meta">{job.stage || 'Converting'}{job.progress > 0.3 && job.progress < 1 ? `, ${Math.round(((job.progress - 0.3) / 0.65) * 100)}%` : ''}</span>
  if (job.status === 'done') {
    const size = job.outputs.reduce((n, o) => n + o.blob.size, 0)
    const saved = Math.round((1 - size / job.file.size) * 100)
    return <span className="job-meta">{bytes(size)}{saved > 0 ? `, ${saved}% smaller` : ''}{job.outputs.length > 1 ? `, ${job.outputs.length} files` : ''}{job.notes.length ? `. ${job.notes[0]}` : ''}</span>
  }
  const huge = job.from.engine === 'media' && job.from.family === 'video' && job.file.size > 200e6
  return <span className="job-meta">{bytes(job.file.size)}{job.file.size > 1.9e9 ? '. Too large for a browser to convert' : huge ? '. Large video, this will take several minutes' : ''}</span>
}

export function Queue({ onOpen }: { onOpen: (id: string) => void }) {
  const { jobs } = useStore()
  const list = useRef<HTMLUListElement>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const all = useRef<HTMLButtonElement>(null)
  const shared = jobs.length > 1 ? targetsFor(jobs[0].from).filter((f) => jobs.every((j) => targetsFor(j.from).includes(f))) : []

  /** The lifted row leans with the speed of the hand and swings back when it stops. */
  const lift = (e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.button) return
    e.preventDefault()
    const row = e.currentTarget.closest('li')!
    row.setPointerCapture(e.pointerId)
    setDragging(id)
    const still = calm()
    let y = e.clientY, startY = e.clientY, speed = 0, tilt = 0, spin = 0, frame = 0, last = performance.now()
    let base = row.offsetTop
    const paint = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const shift = y - startY + (base - row.offsetTop)
      spin += ((Math.max(-5, Math.min(5, speed * 4)) - tilt) * 180 - spin * 16) * dt
      tilt += spin * dt
      speed *= 0.86
      row.style.transform = `translateY(${shift}px) rotate(${still ? 0 : tilt.toFixed(2)}deg) scale(1.015)`
      const middle = row.offsetTop + shift + row.offsetHeight / 2
      const rows = [...list.current!.children] as HTMLElement[]
      const index = rows.indexOf(row)
      const over = rows.findIndex((r) => r !== row && middle > r.offsetTop && middle < r.offsetTop + r.offsetHeight)
      if (over >= 0 && over !== index) {
        const before = rows.map((r) => [r, r.offsetTop] as const)
        moveJob(id, over)
        requestAnimationFrame(() => { if (!still) for (const [r, top] of before) if (r !== row && r.offsetTop !== top) r.animate([{ transform: `translateY(${top - r.offsetTop}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1)' }) })
      }
      frame = requestAnimationFrame(paint)
    }
    let seen = e.timeStamp
    const move = (m: PointerEvent) => { const dt = Math.max(1, m.timeStamp - seen); speed = (m.clientY - y) / dt; seen = m.timeStamp; y = m.clientY }
    const drop = () => {
      cancelAnimationFrame(frame)
      row.removeEventListener('pointermove', move)
      row.removeEventListener('pointerup', drop)
      row.removeEventListener('pointercancel', drop)
      const from = row.style.transform
      row.style.transform = ''
      if (!still) row.animate([{ transform: from }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,1.3,.4,1)' })
      setDragging(null)
    }
    row.addEventListener('pointermove', move)
    row.addEventListener('pointerup', drop)
    row.addEventListener('pointercancel', drop)
    frame = requestAnimationFrame(paint)
  }

  return (
    <section className="queue" aria-labelledby="queue-title">
      <div className="queue-head">
        <h2 id="queue-title">{jobs.length} {jobs.length === 1 ? 'file' : 'files'}</h2>
        <div className="queue-tools">
          {shared.length > 0 && <button type="button" className="small-button" ref={all} aria-haspopup="dialog" onClick={() => setMenu(true)}>Convert all to<Icon name="chevron" size={14} /></button>}
          <HoldButton onDone={clearJobs} aria-label="Hold to clear all files">Hold to clear</HoldButton>
        </div>
      </div>
      <ul className="jobs" ref={list}>
        {jobs.map((job, i) => (
          <li key={job.id} className="job" data-status={job.status} data-lifted={dragging === job.id || undefined}>
            {jobs.length > 1 && <button type="button" className="grip" aria-label={`Move ${job.file.name}, position ${i + 1} of ${jobs.length}. Use the arrow keys`} onPointerDown={(e) => lift(e, job.id)}
              onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d) { e.preventDefault(); moveJob(job.id, i + d) } }}><Icon name="grip" /></button>}
            <Thumb job={job} />
            <div className="job-text"><span className="job-name" title={job.file.name}>{job.file.name}</span><Status job={job} /></div>
            <Vessel job={job} />
            <div className="job-actions">
              {job.status === 'done' && <button type="button" className="icon-button" aria-label={`Download ${job.file.name} as ${job.to.label}`} onClick={() => saveOutputs(job.outputs, job.file.name)}><Icon name="down" /></button>}
              {job.status === 'error' && <button type="button" className="icon-button" aria-label={`Try ${job.file.name} again`} onClick={() => convertOne(job.id)}><Icon name="retry" /></button>}
              {job.status !== 'working' && <button type="button" className="icon-button" aria-haspopup="dialog" aria-label={job.status === 'done' ? `View ${job.file.name}` : `Settings for ${job.file.name}, ${groupsFor(job.from, job.to).reduce((n, g) => n + g.controls.length, 0)} options`} onClick={() => onOpen(job.id)}><Icon name={job.status === 'done' ? 'eye' : 'sliders'} /></button>}
              <button type="button" className="icon-button" aria-label={job.status === 'working' ? `Stop and remove ${job.file.name}` : `Remove ${job.file.name}`} onClick={() => removeJob(job.id)}><Icon name="close" /></button>
            </div>
          </li>
        ))}
      </ul>
      {menu && <FormatMenu anchor={all.current!} formats={shared} title="Convert every file to" onPick={setAllTargets} onClose={() => setMenu(false)} />}
    </section>
  )
}

/** One button all the way through: it starts the work, fills as it runs, then hands over the files. */
export function ActionBar() {
  const { jobs, join, joined } = useStore()
  const button = useRef<HTMLButtonElement>(null)
  const liquid = useRef<LiquidHandle>(null)
  useMagnet(button)
  const working = jobs.filter((j) => j.status === 'working')
  const done = jobs.filter((j) => j.status === 'done')
  const todo = jobs.length - done.length - working.length
  const failed = jobs.filter((j) => j.status === 'error').length
  const phase = working.length ? 'working' : todo - failed > 0 || (failed && !done.length) ? 'ready' : 'done'
  const progress = jobs.length ? jobs.reduce((n, j) => n + (j.status === 'working' ? j.progress : j.status === 'done' || j.status === 'error' ? 1 : 0), 0) / jobs.length : 0
  useEffect(() => { if (phase === 'done') liquid.current?.kick(120) }, [phase])
  const files = allOutputs().length
  const canJoin = jobs.length > 1 && jobs.every((j) => j.to.id === 'pdf')
  const lead = jobs[0]
  const label = phase === 'working' ? `${Math.round(progress * 100)}%` : phase === 'ready' ? (failed === todo ? 'Try again' : `Convert ${todo === 1 ? 'file' : `${todo} files`}`) : files === 1 ? 'Download' : `Download ${files} files`

  return (
    <div className="action-bar">
      <div className="action-inner">
        {canJoin && <label className="join"><span>Join into one PDF</span><input type="checkbox" role="switch" className="switch" checked={join} disabled={phase === 'working'} onChange={(e) => setJoin(e.target.checked)} /></label>}
        {joined && phase === 'done' && <span className="visually-hidden" role="status">The PDFs were joined.</span>}
        <button type="button" ref={button} className="button button-pour" data-phase={phase} data-from={lead.from.family} data-family={lead.to.family}
          aria-label={phase === 'working' ? `Converting, ${label}. Press to stop` : undefined}
          onClick={() => (phase === 'working' ? stopAll() : phase === 'ready' ? convertAll() : saveOutputs(allOutputs(), 'Decant'))}>
          <Liquid level={phase === 'ready' ? 0 : phase === 'done' ? 1 : Math.max(0.03, progress)} axis="x" ref={liquid} />
          <span className="pour-label" key={phase}><Icon name={phase === 'working' ? 'close' : phase === 'ready' ? 'convert' : 'down'} />{label}</span>
        </button>
      </div>
    </div>
  )
}
