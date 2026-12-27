import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CLEANS_IN_PLACE, FORMATS, isClean, popular, REASONS, targetsFor, type Format } from '../formats'
import { groupsFor } from '../settings'
import { Field, visible } from './controls'
import { pictureOf } from './preview'
import { FileIcon } from './file-icon'
import { FormatMenu } from './menu'
import { CATEGORY_NAMES } from '../clean/keep'
import { keptIn, listed } from './details'
import { Icon, useMagnet } from './motion'
import { calm, Liquid, type LiquidHandle } from './liquid'
import { allOutputs, bytes, clearJobs, convertAll, convertOne, feel, moveJob, removeJob, isAndroidApp, isApp, onlyCleaning, SAVE, saveEach, saveOutputs, shareOutputs, setAllTargets, setEverywhere, setJoin, setTarget, stopAll, useStore, type Job } from './store'

/** The name people see on the file itself, or the full name where several formats share an ending. */
const short = (f: Format) => {
  const [ext] = f.exts
  return f.id === 'tiff' ? 'TIFF' : ext.length <= 5 && FORMATS.find((o) => o.exts[0] === ext) === f ? ext.toUpperCase() : f.label
}
const total = (jobs: Job[]) => jobs.flatMap((j) => j.outputs).reduce((n, o) => n + o.blob.size, 0)
const canJoin = (jobs: Job[]) => jobs.length > 1 && jobs.every((j) => j.to.id === 'pdf')

function progressOf(jobs: Job[]) {
  const count = (s: Job['status']) => jobs.filter((j) => j.status === s).length
  const working = count('working'), done = count('done'), failed = count('error'), ready = count('ready')
  return {
    done, failed, todo: ready + failed,
    phase: working ? 'working' as const : ready || (failed && !done) ? 'ready' as const : 'done' as const,
    part: jobs.reduce((n, j) => n + (j.status === 'working' ? j.progress : j.status === 'ready' ? 0 : 1), 0) / Math.max(1, jobs.length),
  }
}

/** What a file gives away, in a few words, for the row under its name. */
const GIVES: [string, string][] = [['gps', 'location'], ['ai', 'AI details'], ['c2pa', 'Content Credentials'], ['camera', 'camera details'], ['author', 'author']]
function gives(job: Job) {
  const flags = job.found?.flags ?? []
  const words = GIVES.filter(([f]) => flags.includes(f)).map(([, w]) => w).slice(0, 2)
  return words.length ? `. Has ${words.join(' and ')}` : ''
}
function leftover(job: Job) {
  const left = [...new Set((job.checked ?? []).flatMap((c) => c?.left ?? []))]
  if (left.length) return `. Still has ${listed(left, false)}`
  const kept = keptIn(job)
  if (isClean(job.to) && kept.length) return `. Kept ${listed(kept.slice(0, 3), false)}${kept.length > 3 ? ` and ${kept.length - 3} more` : ''}`
  return isClean(job.to) && job.checked?.some(Boolean) ? '. Nothing left to give away' : ''
}

/** A cleaned file can get a new name, and that is the one to look for afterwards. */
const shownName = (j: Job) => (j.status === 'done' && isClean(j.to) ? j.outputs[0].name : j.file.name)

const doing = (j: Job) => (/^Loading|^Waiting$|^$/.test(j.stage) ? 'Getting ready' : j.stage)

/** "34% smaller", said the same way when the news is bad. */
function change(from: number, to: number) {
  const by = Math.round(Math.abs(1 - to / from) * 100)
  return !by ? 'Same size' : to > from ? (to >= from * 2 ? `${(to / from).toFixed(to < from * 9.95 ? 1 : 0)}× larger` : `${by}% larger`) : `${by}% smaller`
}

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
      {url === null && <FileIcon family={job.from.family} ext={job.from.exts[0]} />}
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

/** The new format of one file in a list. It fills up as the file converts. */
function Target({ job }: { job: Job }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const liquid = useRef<LiquidHandle>(null)
  const working = job.status === 'working'
  useEffect(() => { if (job.status === 'done') liquid.current?.kick(90) }, [job.status])
  const targets = targetsFor(job.from)
  return <>
    <button type="button" className="capsule-to" ref={button} data-family={job.to.family} disabled={working} aria-haspopup="dialog" aria-expanded={open}
      aria-label={`${isClean(job.to) ? 'Clean' : `To ${short(job.to)}`}. Change what happens to ${job.file.name}`} onClick={() => setOpen(true)}>
      <Liquid level={job.status === 'done' ? 1 : working ? Math.max(0.04, job.progress) : 0} axis="x" ref={liquid} />
      <span className="capsule-text">{!isClean(job.to) && <span>to</span>} {short(job.to)}{!working && <Icon name="chevron" size={14} />}</span>
    </button>
    {open && <FormatMenu anchor={button.current!} formats={targets} popular={popular(targets, [job.from], 6)} value={job.to.id} title={`Convert ${job.file.name} to`} onPick={(f) => setTarget(job.id, f)} onClose={() => setOpen(false)} />}
  </>
}

/** The formats as pictures: the likely ones first, the rest one tap away. */
function Picker({ jobs }: { jobs: Job[] }) {
  const [open, setOpen] = useState(false)
  const more = useRef<HTMLButtonElement>(null)
  const targets = targetsFor(jobs[0].from).filter((f) => jobs.every((j) => targetsFor(j.from).includes(f)))
  const chosen = jobs.every((j) => j.to.id === jobs[0].to.id) ? jobs[0].to : undefined
  if (!targets.length) return <p className="stage-note">These files can’t share one format. Pick one next to each file.</p>
  const shown = popular(targets, jobs.map((j) => j.from), targets.length > 6 ? 5 : 6, chosen)
  return <>
    <div className="tiles" role="group" aria-labelledby="stage-title">
      {shown.map((f) => (
        <button key={f.id} type="button" className="tile" data-family={f.family} aria-pressed={f === chosen} onClick={() => setAllTargets(f.id)}>
          <FileIcon family={f.family} ext={f.exts[0]} /><span>{short(f)}</span>
          {f === chosen && <span className="tile-check"><Icon name="check" size={14} /></span>}
        </button>
      ))}
      {targets.length > shown.length && <button type="button" className="tile tile-more" ref={more} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <span className="more-dots"><Icon name="more" size={28} /></span><span>{targets.length - shown.length} more</span>
      </button>}
    </div>
    <p className="stage-note" aria-live="polite">{chosen ? <><b>{chosen.label}.</b> {REASONS[chosen.id] ?? `A .${chosen.exts[0]} file.`}</> : 'Pick one for all of them, or choose next to each file.'}</p>
    <SizeRows jobs={jobs} />
    {canJoin(jobs) && <JoinRow />}
    {open && <FormatMenu anchor={more.current!} formats={targets} popular={shown} value={chosen?.id} title="Convert to" onPick={setAllTargets} onClose={() => setOpen(false)} />}
  </>
}

/** The size of the result, for every file that has one to choose. */
function SizeRows({ jobs }: { jobs: Job[] }) {
  const having = jobs.filter((j) => groupsFor(j.from, j.to).some((g) => g.title === 'File size'))
  const lead = having.find((j) => j.settings.size !== 'quality') ?? having[0]
  if (!lead) return null
  const group = groupsFor(lead.from, lead.to).find((g) => g.title === 'File size')!
  return (
    <div className="size-rows">
      {group.controls.filter((c) => ['size', 'limitKB', 'shrink'].includes(c.key) && visible(c, lead.settings)).map((c) => (
        <Field key={c.key} control={c.key === 'limitKB' && having.length > 1 ? { ...c, label: 'Keep each under' } : c} value={lead.settings[c.key]} onChange={(v) => setEverywhere(c.key, v)} original={jobs.length === 1 ? lead.file.size : undefined} />
      ))}
    </div>
  )
}

/** What the files give away, and what to do about it. */
function CleanChoices({ jobs }: { jobs: Job[] }) {
  const lead = jobs[0]
  const keys = ['remove', ...Object.keys(CATEGORY_NAMES).map((c) => `rm_${c}`), 'rename']
  // A photo has more kinds of detail than a video, so its switches cover both.
  const most = jobs.find((j) => j.from.family === 'image') ?? lead
  const controls = groupsFor(most.from, most.to)[0].controls.filter((c) => keys.includes(c.key) && visible(c, most.settings))
  const drawn = jobs.filter((j) => !CLEANS_IN_PLACE.has(j.from.id) || j.settings.redraw).length
  return <>
    <p className="stage-note" aria-live="polite">{names(jobs)}</p>
    <div className="size-rows">{controls.map((c) => <Field key={c.key} control={c} value={most.settings[c.key]} onChange={(v) => setEverywhere(c.key, v)} />)}</div>
    <p className="stage-note">{!drawn ? 'Quality stays exactly the same.' : drawn === jobs.length ? `${drawn === 1 ? 'This picture is' : 'These pictures are'} saved again as new, in high quality.` : `${drawn} of ${jobs.length} files ${drawn === 1 ? 'is saved again as a new picture' : 'are saved again as new pictures'}. The rest keep their exact quality.`}</p>
  </>
}
const count = (jobs: Job[]) => jobs.reduce((n, j) => n + (j.found?.count ?? 0), 0)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
/** "Location, camera and device, dates and times", from all files together. */
function names(jobs: Job[]) {
  const all = new Set(jobs.flatMap((j) => j.found?.groups.filter((g) => g.key !== 'icc').map((g) => g.title) ?? []))
  if (all.size) return `${listed([...all].slice(0, 4))}${all.size > 4 ? ` and ${all.size - 4} more` : ''}.`
  return jobs.some((j) => j.found === undefined) ? ' ' : jobs.some((j) => j.found === null) ? 'Decant can’t list what is inside, but cleaning still takes it out.' : 'You can still clean, to be sure and to get a new name.'
}

function JoinRow() {
  const { join } = useStore()
  return <label className="join"><span>Join into one PDF<small>{join ? 'Drag the files below into order.' : 'Off makes one PDF for each file.'}</small></span><input type="checkbox" role="switch" className="switch" checked={join} onChange={(e) => setJoin(e.target.checked)} /></label>
}

/** The top of the page says one thing at a time: pick a format, wait, or here is your file. */
function Stage({ jobs }: { jobs: Job[] }) {
  const { joined } = useStore()
  const { phase, done, failed, part } = progressOf(jobs)
  const title = useRef<HTMLHeadingElement>(null)
  // The start screen just left, so the reader starts again from here.
  useEffect(() => title.current?.focus({ preventScroll: true }), [])
  const one = jobs.length === 1, lead = jobs[0], good = jobs.filter((j) => j.status === 'done')
  const to = (phase === 'done' ? good[0] : jobs.find((j) => j.status === 'working') ?? lead).to
  const same = jobs.every((j) => j.to.id === to.id)
  const name = same ? short(to) : ''
  const now = jobs.find((j) => j.status === 'working' && j.stage !== 'Waiting') ?? lead
  const before = good.reduce((n, j) => n + j.file.size, 0)
  const after = joined ? joined.blob.size : total(good)
  const cleaning = onlyCleaning(jobs)
  const reading = jobs.some((j) => j.found === undefined), details = count(jobs)
  const gone = details - good.reduce((n, j) => n + (j.checked ?? []).reduce((m, c) => m + (c?.report.count ?? 0), 0), 0)
  const unread = jobs.some((j) => j.found === null), kept = good.some((j) => keptIn(j).length)
  const unclean = good.some((j) => j.checked?.some((c) => c?.left.length))
  const heading = phase === 'ready' ? (failed === jobs.length ? (cleaning ? `${one ? 'That file' : 'Those files'} could not be cleaned` : 'That didn’t work. Try another format') : cleaning ? (reading ? 'Looking inside' : details ? `${plural(details, 'hidden detail')} found` : unread ? 'Ready to clean' : 'No hidden details found') : one ? 'What should it become?' : `What should these ${jobs.length} files become?`)
    : phase === 'working' ? (cleaning ? (one ? 'Cleaning your file' : `Cleaning ${jobs.length} files`) : one ? `Making your ${name} file` : `Converting ${jobs.length} files`)
    : joined ? 'Your joined PDF is ready' : failed ? `${done} of ${jobs.length} files are ready` : unclean ? 'Cleaned, but some details stayed' : cleaning && kept ? (one ? 'Your file is ready' : `Your ${jobs.length} files are ready`) : cleaning ? (one ? 'Your file is clean' : `Your ${jobs.length} files are clean`) : one ? `Your ${name} file is ready` : `Your ${jobs.length} files are ready`
  return (
    <section className="stage" data-phase-of={phase} aria-labelledby="stage-title">
      {phase !== 'ready' && <div className="stage-art" aria-hidden="true">
        {phase === 'working' && <><FileIcon family={now.from.family} ext={now.from.exts[0]} /><span className="flow"><i /><i /><i /></span></>}
        <span className="made"><FileIcon family={to.family} ext={same || phase === 'working' ? to.exts[0] : undefined} level={phase === 'done' ? 1 : Math.max(0.04, part)} />{phase === 'done' && <span className="made-check"><Icon name="check" size={22} /></span>}</span>
      </div>}
      <h1 id="stage-title" ref={title} tabIndex={-1}>{heading}</h1>
      <span className="visually-hidden" role="status">{phase === 'ready' ? '' : heading}</span>
      {phase === 'ready' && (cleaning ? <CleanChoices jobs={jobs} /> : <Picker jobs={jobs} />)}
      {phase === 'working' && <p className="stage-note">{one ? '' : `${done} of ${jobs.length} finished. `}{doing(now)}, {Math.round(part * 100)}%</p>}
      {phase === 'done' && <>
        {cleaning ? <p className="stage-note">{gone > 0 ? `${plural(gone, 'hidden detail')} taken out.${kept ? ' The rest stayed, as you asked.' : ''}` : unread || reading ? 'Anything hidden was left behind.' : kept ? 'Everything stayed, as you asked.' : 'There was nothing to take out.'}</p> : <p className="stage-note result"><span>{bytes(before)}</span><Icon name="arrow" size={16} /><b>{bytes(after)}</b><span className="result-change" data-up={after > before || undefined}>{change(before, after)}</span></p>}
        {one && lead.notes.length > 0 && <p className="stage-note">{lead.notes[0]}</p>}
      </>}
    </section>
  )
}

function Status({ job }: { job: Job }) {
  if (job.status === 'error') return <span className="job-meta job-error">{isClean(job.to) ? 'Not cleaned' : 'Not converted'}. {job.error}</span>
  if (job.status === 'working') return <span className="job-meta">{doing(job)}{job.progress > 0.3 && job.progress < 1 ? `, ${Math.round(((job.progress - 0.3) / 0.65) * 100)}%` : ''}</span>
  if (job.status === 'done') return <span className="job-meta">{bytes(total([job]))}, {change(job.file.size, total([job])).toLowerCase()}{job.outputs.length > 1 ? `, ${job.outputs.length} files` : ''}{leftover(job)}{job.notes.length ? `. ${job.notes[0]}` : ''}</span>
  const huge = job.from.engine === 'media' && job.from.family === 'video' && job.file.size > 200e6
  return <span className="job-meta">{job.from.label}, {bytes(job.file.size)}{job.file.size > 1.9e9 ? '. Too large to convert' : huge && !isClean(job.to) ? '. Large video, this will take several minutes' : gives(job)}</span>
}

export function Queue({ onOpen, onAdd }: { onOpen: (id: string) => void; onAdd: () => void }) {
  const { jobs, join } = useStore()
  const list = useRef<HTMLUListElement>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const one = jobs.length === 1
  const { phase } = progressOf(jobs)
  // Order only matters when the files end up in one PDF.
  const sortable = join && canJoin(jobs) && phase === 'ready'

  /** When a file leaves or joins, the others slide to their new places, and a new one fades in. */
  const tops = useRef(new Map<string, number>())
  const ids = jobs.map((j) => j.id).join()
  useLayoutEffect(() => {
    const was = tops.current, rows = [...(list.current?.children ?? [])] as HTMLElement[]
    tops.current = new Map(rows.map((r, i) => [jobs[i].id, r.offsetTop]))
    // Dragging a row moves the others by itself.
    if (dragging || !was.size || calm()) return
    const curve = getComputedStyle(document.documentElement).getPropertyValue('--smooth-curve')
    rows.forEach((r, i) => {
      const from = was.get(jobs[i].id)
      if (from === undefined) r.animate([{ opacity: 0, scale: 0.96 }, {}], { duration: 750, easing: curve })
      else if (from !== r.offsetTop) r.animate([{ translate: `0 ${from - r.offsetTop}px` }, { translate: '0 0' }], { duration: 750, easing: curve })
    })
  }, [ids])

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
        requestAnimationFrame(() => { if (!still) for (const [r, top] of before) if (r !== row && r.offsetTop !== top) r.animate([{ transform: `translateY(${top - r.offsetTop}px)` }, { transform: 'none' }], { duration: 650, easing: getComputedStyle(document.documentElement).getPropertyValue('--snappy-curve') }) })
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
      if (!still) row.animate([{ transform: from }, { transform: 'none' }], { duration: 800, easing: getComputedStyle(document.documentElement).getPropertyValue('--bouncy-curve') })
      setDragging(null)
    }
    row.addEventListener('pointermove', move)
    row.addEventListener('pointerup', drop)
    row.addEventListener('pointercancel', drop)
    frame = requestAnimationFrame(paint)
  }

  const rows = (
    <ul className="jobs" key="files" ref={list} aria-label="Your files">
      {jobs.map((job, i) => (
        <li key={job.id} className="job" data-status={job.status} data-lifted={dragging === job.id || undefined}>
          {sortable && <button type="button" className="grip" aria-label={`Move ${job.file.name}, position ${i + 1} of ${jobs.length}. Use the arrow keys`} onPointerDown={(e) => lift(e, job.id)}
            onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d) { e.preventDefault(); moveJob(job.id, i + d) } }}><Icon name="grip" /></button>}
          <Thumb job={job} />
          <div className="job-text"><span className="job-name" title={shownName(job)}>{shownName(job)}</span><Status job={job} /></div>
          <div className="job-actions">
            {(!one || job.status === 'done') && !onlyCleaning(jobs) && <Target job={job} />}
            {job.status === 'error' && !one && <button type="button" className="small-button" aria-label={`Try again with ${job.file.name}`} onClick={() => convertOne(job.id)}><Icon name="retry" size={16} />Try again</button>}
            {(job.status === 'ready' || job.status === 'error') && <button type="button" className="small-button" aria-haspopup="dialog" aria-label={onlyCleaning(jobs) ? `Details of ${job.file.name}` : `Settings for ${job.file.name}, ${groupsFor(job.from, job.to).reduce((n, g) => n + g.controls.length, 0)} options`} onClick={() => onOpen(job.id)}><Icon name={onlyCleaning(jobs) ? 'eye' : 'sliders'} size={16} />{onlyCleaning(jobs) ? 'Details' : 'Settings'}</button>}
            {job.status === 'done' && <button type="button" className="small-button" aria-haspopup="dialog" aria-label={`View ${job.file.name}`} onClick={() => onOpen(job.id)}><Icon name="eye" size={16} />View</button>}
            {job.status === 'done' && !one && <button type="button" className="icon-button" aria-label={`${SAVE} ${job.file.name} as ${job.to.label}`} title={SAVE} onClick={() => saveOutputs(job.outputs, job.file.name)}><Icon name="down" /></button>}
          </div>
          <button type="button" className="icon-button job-remove" title="Remove" aria-label={job.status === 'working' ? `Stop and remove ${job.file.name}` : `Remove ${job.file.name}`} onClick={() => removeJob(job.id)}><Icon name="close" /></button>
        </li>
      ))}
    </ul>
  )
  const stage = <Stage key="stage" jobs={jobs} />
  return (
    <div className="queue">
      {/* Android's Back presses the arrow, so it is only offered when nothing would be lost. */}
      {isApp ? <header className="bar bar-files">
        <button type="button" className="icon-button" data-back={phase === 'working' ? undefined : ''} aria-label={phase === 'done' ? 'Start over' : 'Clear and go back'} onClick={clearJobs}><Icon name="back" size={24} /></button>
        <span className="bar-title">{jobs.length} {one ? 'file' : 'files'}</span>
        <button type="button" className="icon-button" aria-label="Add files" onClick={onAdd}><Icon name="plus" size={24} /></button>
      </header> : <div className="queue-head">
        <span className="queue-count">{jobs.length} {one ? 'file' : 'files'}</span>
        <button type="button" className="small-button" onClick={onAdd}><Icon name="plus" size={16} />Add files</button>
        <button type="button" className="small-button" onClick={clearJobs}>{phase === 'done' ? 'Start over' : 'Clear'}</button>
      </div>}
      {/* One file reads as a sentence: this file, becomes this. A long list would push the choice off the screen. */}
      {one && phase === 'ready' ? [rows, stage] : [stage, rows]}
      <ActionBar />
    </div>
  )
}

/** One button all the way through: it starts the work, fills as it runs, then hands over the files. */
function ActionBar() {
  const { jobs } = useStore()
  const button = useRef<HTMLButtonElement>(null)
  const liquid = useRef<LiquidHandle>(null)
  useMagnet(button)
  const { phase, todo, failed, part } = progressOf(jobs)
  const was = useRef(phase)
  useEffect(() => {
    if (phase === 'done') liquid.current?.kick(120)
    if (was.current === 'working' && phase !== 'working' && (phase === 'done' || failed)) feel(phase === 'done' ? 'good' : 'bad')
    was.current = phase
  }, [phase])
  const files = allOutputs().length
  const lead = jobs[0]
  const same = jobs.every((j) => j.to.id === lead.to.id)
  const verb = onlyCleaning(jobs) ? 'Clean' : 'Convert'
  const label = phase === 'working' ? 'Stop' : phase === 'ready' ? (failed === todo ? 'Try again' : `${verb} ${todo === 1 ? '' : `${todo} files `}${same && verb === 'Convert' ? `to ${short(lead.to)}` : ''}`.trim()) : files === 1 ? SAVE : `${SAVE} ${files} files`

  return (
    <div className="action-bar">
      <button type="button" ref={button} className="button button-pour" data-phase={phase} data-from={lead.from.family} data-family={lead.to.family}
        aria-label={phase === 'working' ? `Stop ${onlyCleaning(jobs) ? 'cleaning' : 'converting'}, ${Math.round(part * 100)}% done` : undefined}
        onClick={() => (phase === 'working' ? stopAll() : phase === 'ready' ? convertAll() : isAndroidApp && files > 1 && onlyCleaning(jobs) ? saveEach(allOutputs()) : saveOutputs(allOutputs(), 'Decant'))}>
        <Liquid level={phase === 'ready' ? 0 : phase === 'done' ? 1 : Math.max(0.03, part)} axis="x" ref={liquid} />
        <span className="pour-label" key={phase}><Icon name={phase === 'working' ? 'close' : phase === 'ready' ? (onlyCleaning(jobs) ? 'eraser' : 'convert') : 'down'} />{label}</span>
      </button>
      {isAndroidApp && phase === 'done' && files > 0 && <button type="button" className="button button-share" onClick={() => shareOutputs(allOutputs())}><Icon name="share" />Share</button>}
    </div>
  )
}
