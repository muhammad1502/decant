import { useEffect, useRef, useState } from 'react'
import { FORMATS, type Family } from '../formats'
import { Icon, useMagnet } from './motion'
import { Liquid, type LiquidHandle } from './liquid'
import { addFiles } from './store'

const CAPSULES: { family: Family; label: string; level: number }[] = [
  { family: 'image', label: 'Images', level: 0.8 },
  { family: 'data', label: 'Data', level: 0.62 },
  { family: 'document', label: 'Documents', level: 0.88 },
  { family: 'video', label: 'Video', level: 0.7 },
  { family: 'audio', label: 'Audio', level: 0.78 },
]
/** Each circle runs from the color it starts as to the color it becomes. */
const SHORTCUTS: { label: string; from: Family; to: Family; target: string; accept: string }[] = [
  { label: 'Photo to PDF', from: 'image', to: 'document', target: 'pdf', accept: 'image/*,.heic,.heif' },
  { label: 'Sheet to PDF', from: 'data', to: 'document', target: 'pdf', accept: '.xlsx,.xls,.ods,.csv,.tsv,.numbers' },
  { label: 'PDF to picture', from: 'document', to: 'image', target: 'jpg', accept: '.pdf' },
  { label: 'Video to GIF', from: 'video', to: 'image', target: 'gif', accept: 'video/*,.mkv,.avi,.flv,.wmv,.mts,.ts' },
  { label: 'Video to MP3', from: 'video', to: 'audio', target: 'mp3', accept: 'video/*,.mkv,.avi,.flv,.wmv,.mts,.ts' },
]
const acceptFor = (family: Family) => FORMATS.filter((f) => f.family === family && f.read).flatMap((f) => f.exts.map((e) => '.' + e)).join(',')

export function useFilePicker() {
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<string | undefined>(undefined)
  const open = (accept = '', to?: string) => { target.current = to; input.current!.accept = accept; input.current!.value = ''; input.current!.click() }
  const element = <input ref={input} type="file" multiple hidden aria-hidden="true" tabIndex={-1} onChange={(e) => addFiles(e.target.files ?? [], target.current)} />
  return { open, element }
}

function Capsule({ family, label, level, open }: (typeof CAPSULES)[number] & { open: (accept?: string) => void }) {
  const liquid = useRef<LiquidHandle>(null)
  const [near, setNear] = useState(false)
  const last = useRef({ x: 0, t: 0 })
  const count = FORMATS.filter((f) => f.family === family).length
  return (
    <button type="button" className="big-capsule" data-family={family} onClick={() => open(acceptFor(family))}
      onPointerEnter={(e) => { last.current = { x: e.clientX, t: e.timeStamp }; setNear(e.pointerType !== 'touch') }} onPointerLeave={() => setNear(false)}
      onPointerMove={(e) => { const dt = Math.max(1, e.timeStamp - last.current.t); liquid.current?.kick(((e.clientX - last.current.x) / dt) * 26); last.current = { x: e.clientX, t: e.timeStamp } }}
      onPointerDown={() => liquid.current?.kick(120)}>
      <span className="glass"><Liquid level={near ? Math.min(1, level + 0.12) : level} from={0.3} rest={1.6} ref={liquid} /></span>
      <span className="big-label">{label}</span>
      <span className="big-count">{count} formats</span>
    </button>
  )
}

export function Hero({ open, compact }: { open: (accept?: string, to?: string) => void; compact: boolean }) {
  const button = useRef<HTMLButtonElement>(null)
  useMagnet(button)
  return (
    <section className="hero" data-compact={compact || undefined} aria-labelledby="title">
      <h1 id="title">Convert files on your own device</h1>
      <p className="hero-sub">Documents, images, video, audio and data, turned into the format you need. Nothing is uploaded.</p>
      <div className="hero-action">
        <button type="button" className="button" ref={button} onClick={() => open()}><Icon name="plus" />{compact ? 'Add files' : 'Choose files'}</button>
        <span className="hero-hint">or drop them anywhere</span>
      </div>
      {!compact && <>
        <div className="rack">{CAPSULES.map((c) => <Capsule key={c.family} {...c} open={open} />)}</div>
        <ul className="shortcuts">
          {SHORTCUTS.map((s) => (
            <li key={s.label}><button type="button" onClick={() => open(s.accept, s.target)}><span className="circle" data-from={s.from} data-to={s.to} aria-hidden="true" /><span>{s.label}</span></button></li>
          ))}
        </ul>
      </>}
    </section>
  )
}

/** Accepts files dropped or pasted anywhere on the page. */
export function DropVeil() {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  useEffect(() => {
    const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (has(e)) { e.preventDefault(); depth.current++; setOver(true) } }
    const leave = (e: DragEvent) => { if (has(e) && --depth.current <= 0) { depth.current = 0; setOver(false) } }
    const drag = (e: DragEvent) => { if (has(e)) e.preventDefault() }
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth.current = 0; setOver(false); addFiles(e.dataTransfer!.files) }
    const paste = (e: ClipboardEvent) => { if (e.clipboardData?.files.length) addFiles(e.clipboardData.files) }
    const on: [string, EventListener][] = [['dragenter', enter as EventListener], ['dragleave', leave as EventListener], ['dragover', drag as EventListener], ['drop', drop as EventListener], ['paste', paste as EventListener]]
    on.forEach(([k, f]) => window.addEventListener(k, f))
    return () => on.forEach(([k, f]) => window.removeEventListener(k, f))
  }, [])
  return <div className="veil" data-over={over || undefined} aria-hidden="true"><p>Drop to add</p></div>
}
