import { useEffect, useRef, useState } from 'react'
import type { Family } from '../formats'
import { FileIcon } from './file-icon'
import { Icon, useMagnet } from './motion'
import { addFiles, isApp } from './store'

const VIDEO = 'video/*,.mkv,.avi,.flv,.wmv,.mts,.ts'
/** The jobs people come for, as pictures. Each opens the right files and picks the right format. */
const JOBS: { label: string; from: [Family, string]; to: [Family, string]; target: string; accept: string }[] = [
  { label: 'JPG to PDF', from: ['image', 'jpg'], to: ['document', 'pdf'], target: 'pdf', accept: 'image/*,.heic,.heif' },
  { label: 'PDF to DOCX', from: ['document', 'pdf'], to: ['document', 'docx'], target: 'docx', accept: '.pdf' },
  { label: 'DOCX to PDF', from: ['document', 'docx'], to: ['document', 'pdf'], target: 'pdf', accept: '.docx,.docm,.odt,.rtf' },
  { label: 'HEIC to JPG', from: ['image', 'heic'], to: ['image', 'jpg'], target: 'jpg', accept: '.heic,.heif' },
  { label: 'MP4 to MP3', from: ['video', 'mp4'], to: ['audio', 'mp3'], target: 'mp3', accept: VIDEO },
  { label: 'MP4 to GIF', from: ['video', 'mp4'], to: ['image', 'gif'], target: 'gif', accept: VIDEO },
]

export function useFilePicker() {
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<string | undefined>(undefined)
  const open = (accept = '', to?: string) => { target.current = to; input.current!.accept = accept; input.current!.value = ''; input.current!.click() }
  const element = <input ref={input} type="file" multiple hidden aria-hidden="true" tabIndex={-1} onChange={(e) => addFiles(e.target.files ?? [], target.current)} />
  return { open, element }
}

export function Hero({ open }: { open: (accept?: string, to?: string) => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useMagnet(button)
  return (
    <section className="hero" aria-labelledby="title">
      <h1 id="title">{isApp ? 'Convert' : 'What do you want to convert?'}</h1>
      {/* The button is the way in for keyboards. The whole card takes a tap, because it looks like it should. */}
      <div className="start" onClick={() => open()}>
        <div className="fan" aria-hidden="true">
          <FileIcon family="audio" /><FileIcon family="image" /><FileIcon family="document" /><FileIcon family="video" /><FileIcon family="data" />
        </div>
        <button type="button" className="button" ref={button} onClick={(e) => { e.stopPropagation(); open() }}><Icon name="plus" />Choose files</button>
        <p className="start-hint">or drop them here</p>
      </div>
      <p className="promise"><Icon name="lock" />Your files never leave this device</p>
      <h2 className="jobs-title">Popular</h2>
      <ul className="shortcuts">
        {JOBS.map((s) => (
          <li key={s.label}><button type="button" onClick={() => open(s.accept, s.target)}>
            <span className="swap"><FileIcon family={s.from[0]} ext={s.from[1]} /><Icon name="arrow" /><FileIcon family={s.to[0]} ext={s.to[1]} /></span>
            <span>{s.label}</span>
          </button></li>
        ))}
      </ul>
    </section>
  )
}

/** Accepts files dropped or pasted anywhere on the page. */
export function DropVeil({ to }: { to?: string }) {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  useEffect(() => {
    const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (has(e)) { e.preventDefault(); depth.current++; setOver(true) } }
    const leave = (e: DragEvent) => { if (has(e) && --depth.current <= 0) { depth.current = 0; setOver(false) } }
    const drag = (e: DragEvent) => { if (has(e)) e.preventDefault() }
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth.current = 0; setOver(false); addFiles(e.dataTransfer!.files, to) }
    const paste = (e: ClipboardEvent) => { if (e.clipboardData?.files.length) addFiles(e.clipboardData.files, to) }
    const on: [string, EventListener][] = [['dragenter', enter as EventListener], ['dragleave', leave as EventListener], ['dragover', drag as EventListener], ['drop', drop as EventListener], ['paste', paste as EventListener]]
    on.forEach(([k, f]) => window.addEventListener(k, f))
    return () => on.forEach(([k, f]) => window.removeEventListener(k, f))
  }, [to])
  return <div className="veil" data-over={over || undefined} aria-hidden="true"><p>Drop to add</p></div>
}
