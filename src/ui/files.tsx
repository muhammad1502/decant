import type { TargetedPointerEvent } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { isClean } from '../formats'
import { FileIcon } from './file-icon'
import { Icon } from './parts'
import { pictureOf } from './preview'
import { arrange, calm, FLOW } from './motion'
import { phone, springTo } from './spring'
import { convertOne, feel, moveJob, removeJob, saveOutputs, type Job } from './store'
import { about, nameOf, short } from './words'

function Thumb({ job }: { job: Job }) {
  const [url, setUrl] = useState('')
  const [shown, setShown] = useState(false)
  useEffect(() => {
    let made = ''
    const control = new AbortController()
    const picture = job.from.family === 'video' ? still(job.file) : job.file.size < 60e6 ? pictureOf(job.file, job.from, control.signal, 160) : null
    picture?.then((blob) => { if (blob && !control.signal.aborted) setUrl(made = URL.createObjectURL(blob)) }, () => {})
    return () => { control.abort(new Error('Gone')); if (made) URL.revokeObjectURL(made) }
  }, [job.file, job.from])
  const f = job.status === 'done' && !isClean(job.to) ? job.to : job.from
  return (
    <span className="thumb" data-family={f.family} data-shown={shown || undefined} aria-hidden="true">
      <FileIcon family={f.family} ext={f.exts[0]} />
      {url && <img src={url} alt="" draggable={false} loading="lazy" decoding="async" onLoad={() => setShown(true)} />}
    </span>
  )
}

/** One frame from near the start, or null when the browser can't play the file. */
function still(file: File): Promise<Blob | null> {
  return new Promise((ok) => {
    const v = document.createElement('video')
    const url = URL.createObjectURL(file)
    const end = (b: Blob | null) => { clearTimeout(late); v.removeAttribute('src'); URL.revokeObjectURL(url); ok(b) }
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

/** A finger pulls a row to the left to take it off the list. Everyone else finds Remove inside the file. */
function pull(e: TargetedPointerEvent<HTMLLIElement>, gone: () => void) {
  if (e.pointerType !== 'touch' || !phone()) return
  const row = e.currentTarget, move = row.firstElementChild as HTMLElement, x = e.clientX, y = e.clientY
  let by = 0, on = false
  const follow = (m: PointerEvent) => {
    const dx = m.clientX - x
    if (!on) {
      if (Math.abs(m.clientY - y) > 10) return end()
      if (dx > -10) return
      on = true
      row.setPointerCapture(e.pointerId)
      row.dataset.pulled = ''
    }
    by = Math.min(0, dx + 10)
    move.style.transform = `translateX(${by}px)`
  }
  const end = () => {
    row.removeEventListener('pointermove', follow)
    row.removeEventListener('pointerup', end)
    row.removeEventListener('pointercancel', end)
    if (!on) return
    // The tap that follows a pull must not open the file.
    row.addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault() }, { capture: true, once: true })
    setTimeout(() => delete row.dataset.pulled, FLOW.duration + 60)
    const out = by < -row.offsetWidth * 0.35
    const slide = move.animate([{ transform: `translateX(${by}px)` }, { transform: out ? 'translateX(-100%)' : 'none' }], { ...FLOW, ...(calm() && { duration: 0 }) })
    move.style.transform = ''
    if (out) slide.onfinish = () => { feel('tick'); gone() }
  }
  row.addEventListener('pointermove', follow)
  row.addEventListener('pointerup', end)
  row.addEventListener('pointercancel', end)
}

/** `fresh`: the files were just added, and did not only come back into view. */
export function FileList({ jobs, sortable, fresh, open, onOpen }: { jobs: Job[]; sortable: boolean; fresh: boolean; open?: string; onOpen: (id: string) => void }) {
  const list = useRef<HTMLUListElement>(null)
  const [lifted, setLifted] = useState<string>()
  const ids = jobs.map((j) => j.id).join(), were = useRef(fresh ? '' : ids), play = useRef<(list: HTMLElement) => void>(undefined)
  if (were.current !== ids) { were.current = ids; play.current = arrange(list.current, jobs.map((j) => j.id), lifted) }
  useLayoutEffect(() => play.current?.(list.current!), [ids])

  const lift = (e: TargetedPointerEvent<HTMLElement>, id: string) => {
    if (e.button) return
    e.preventDefault()
    e.stopPropagation()
    const row = e.currentTarget.closest('li')!
    row.setPointerCapture(e.pointerId)
    setLifted(id)
    const start = e.clientY, base = row.offsetTop
    const follow = (m: PointerEvent) => {
      const put = () => { row.style.transform = `translateY(${m.clientY - start + base - row.offsetTop}px)` }
      put()
      const middle = row.offsetTop + m.clientY - start + base - row.offsetTop + row.offsetHeight / 2
      const rows = [...list.current!.children] as HTMLElement[], at = rows.indexOf(row)
      const over = rows.findIndex((r) => r !== row && middle > r.offsetTop && middle < r.offsetTop + r.offsetHeight)
      if (over < 0 || over === at) return
      moveJob(id, over)
      feel('tick')
      requestAnimationFrame(put)
    }
    const drop = () => {
      row.removeEventListener('pointermove', follow)
      row.removeEventListener('pointerup', drop)
      row.removeEventListener('pointercancel', drop)
      const at = new DOMMatrix(getComputedStyle(row).transform).f
      row.style.transform = ''
      if (at && !calm()) springTo(row, at, 0, 0, 0.32, 0.2)
      setLifted(undefined)
    }
    row.addEventListener('pointermove', follow)
    row.addEventListener('pointerup', drop)
    row.addEventListener('pointercancel', drop)
  }

  return (
    <ul className="card files" ref={list} aria-label="Your files">
      {jobs.map((job, i) => {
        const name = nameOf(job), cleaning = isClean(job.to)
        return (
          <li key={job.id} data-id={job.id} data-status={job.status} data-lifted={lifted === job.id || undefined} data-open={open === job.id || undefined} onPointerDown={(e) => { if (job.status !== 'working' && !sortable) pull(e, () => removeJob(job.id)) }}>
            <div className="file">
              <button type="button" className="file-main" aria-haspopup="dialog" onClick={() => onOpen(job.id)}>
                <Thumb job={job} />
                <span className="cell-text"><b>{name}</b><small className={job.status === 'error' ? 'bad' : undefined}>{about(job)}</small></span>
                {(job.status === 'ready' || (job.status === 'working' && job.stage === 'Waiting')) && !sortable && <span className="file-to">{!cleaning && short(job.to)}<Icon name="next" size={18} /></span>}
                {job.status === 'working' && job.stage !== 'Waiting' && <span className="bar" aria-hidden="true"><i style={`width:${Math.round(job.progress * 100)}%`} /></span>}
              </button>
              {job.status === 'done' && <button type="button" className="icon-button" aria-label={`Save ${name}`} onClick={() => saveOutputs(job.outputs, job.file.name)}><Icon name="down" /></button>}
              {job.status === 'error' && <button type="button" className="plain" aria-label={`Retry ${job.file.name}`} onClick={() => convertOne(job.id)}>Retry</button>}
              {sortable && <button type="button" className="grip" aria-label={`Move ${job.file.name}, position ${i + 1} of ${jobs.length}. Use the arrow keys`} onPointerDown={(e) => lift(e, job.id)}
                onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d) { e.preventDefault(); const b = e.currentTarget; moveJob(job.id, i + d); requestAnimationFrame(() => b.focus()) } }}><Icon name="grip" /></button>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
