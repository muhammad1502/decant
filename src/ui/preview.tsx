import { useEffect, useRef, useState } from 'react'
import { convert, type Output } from '../convert'
import { format, isClean, type Format } from '../formats'
import { defaultsFor, type Settings } from '../settings'
import { Icon } from './motion'
import { Player } from './player'
import { bytes, previewed } from './store'
import { FullScreen, Viewer } from './viewer'

const SHOWN_BY_BROWSER = new Set(['jpg', 'png', 'webp', 'avif', 'gif', 'bmp', 'ico', 'apng', 'svg'])
const quiet = () => {}

/** A picture the browser can show, whatever the file is, at most `size` wide. Null when there is nothing to look at. */
export async function pictureOf(blob: Blob, f: Format, signal: AbortSignal, size = 1200): Promise<Blob | null> {
  if (SHOWN_BY_BROWSER.has(f.id)) return blob
  const file = new File([blob], `x.${f.exts[0]}`)
  const png = format('png')
  if (f.family === 'image' && f.read) return (await convert(file, f, png, { ...defaultsFor(f, png), ...(size < Infinity && { resize: 'fit', width: size, height: size }) }, quiet, signal)).outputs[0].blob
  if (f.id === 'pdf') return (await convert(file, f, png, { ...defaultsFor(f, png), pages: '1', renderDpi: size === Infinity ? 250 : size > 300 ? 110 : 30 }, quiet, signal)).outputs[0].blob
  return null
}

export const isText = (f: Format) => ['json', 'ndjson', 'yaml', 'toml', 'xml', 'csv', 'tsv', 'srt', 'vtt', 'ass', 'lrc', 'ttml'].includes(f.id) || (f.engine === 'doc' && !['docx', 'odt', 'pptx', 'epub', 'epub2'].includes(f.id))

function useUrl(blob: Blob | null | undefined) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) { setUrl(''); return }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

export interface Look { outputs: Output[]; before: Blob | null; after: Blob | null; text: string; notes: string[] }

export async function look(file: File, from: Format, outputs: Output[], notes: string[], signal: AbortSignal, original?: Blob | null): Promise<Look> {
  const out = outputs[0]
  const after = out.format.family === 'video' || out.format.family === 'audio' ? null : await pictureOf(out.blob, out.format, signal)
  const same = from.family === 'image' && out.format.family === 'image'
  return { outputs, notes, after, before: same ? original ?? await pictureOf(file, from, signal) : null, text: isText(out.format) ? (await out.blob.slice(0, 6000).text()) : '' }
}

export function Preview({ file, from, to, settings, done, player }: { file: File; from: Format; to: Format; settings: Settings; done?: { outputs: Output[]; notes: string[] }; player: React.RefObject<HTMLMediaElement | null> }) {
  const [view, setView] = useState<Look | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const media = from.engine === 'media' && from.family !== 'image'
  // Sound converts fast enough to measure while you choose.
  const quick = to.family === 'audio' && file.size < 30e6
  const heavy = !done && ((media && !quick) || to.family === 'video' || from.engine === 'archive' || file.size > 40e6)
  const source = useUrl(media && !done ? file : done && ['video', 'audio'].includes(to.family) ? done.outputs[0].blob : null)
  const [unplayable, setUnplayable] = useState(false)
  // The first look waits until the sheet has arrived, so opening it never stutters.
  const first = useRef(true)
  const original = useRef<{ file: File; from: Format; blob: Blob | null }>(undefined)

  useEffect(() => {
    if (heavy) { setBusy(false); return }
    const control = new AbortController()
    setBusy(true)
    // Settings change many times a second while a slider moves.
    const timer = setTimeout(async () => {
      try {
        const r = done ?? await convert(file, from, to, settings, quiet, control.signal)
        if (!done) previewed.set(settings, { file, from, to, result: r as Awaited<ReturnType<typeof convert>> })
        const known = original.current?.file === file && original.current.from === from ? original.current.blob : null
        const next = await look(file, from, r.outputs, r.notes, control.signal, known)
        original.current = { file, from, blob: next.before }
        if (!control.signal.aborted) { setView(next); setError(''); setBusy(false) }
      } catch (e) { if (!control.signal.aborted) { setError((e as Error).message); setBusy(false) } }
    }, media && !done ? 900 : first.current ? 520 : done ? 0 : 260)
    first.current = false
    return () => { clearTimeout(timer); control.abort(new Error('Superseded')) }
  }, [file, from, to, settings, done])

  // Pictures the browser can't show were made smaller for the first look. Up close that would make one side look worse than it is.
  const [closer, setCloser] = useState(false)
  const [full, setFull] = useState<{ file: File; from: Format; before: Blob | null; view: Look; after: Blob | null }>()
  const fullBefore = full?.file === file && full.from === from ? full : undefined
  const fullAfter = full?.view === view ? full : undefined
  const beforeDone = !view?.before || SHOWN_BY_BROWSER.has(from.id) || !!fullBefore
  const afterDone = !view?.after || SHOWN_BY_BROWSER.has(view.outputs[0].format.id) || !!fullAfter
  useEffect(() => {
    if (!closer || !view || (beforeDone && afterDone)) return
    const control = new AbortController(), out = view.outputs[0]
    const whole = (blob: Blob, f: Format, small: Blob | null) => pictureOf(blob, f, control.signal, Infinity).catch(() => small)
    void (async () => {
      const before = beforeDone ? fullBefore?.before ?? null : await whole(file, from, view.before)
      const after = afterDone ? view.after : await whole(out.blob, out.format, view.after)
      if (!control.signal.aborted) setFull({ file, from, before, view, after })
    })()
    return () => control.abort(new Error('Superseded'))
  }, [closer, view, file, from])

  const stage = useRef<HTMLDivElement>(null)
  const [large, setLarge] = useState(false)
  const picture = useUrl(fullAfter?.after ?? view?.after)
  const before = useUrl(view?.before && (fullBefore?.before ?? view.before))
  const pictures = {
    before, after: picture, page: !!view?.after && !view.before && to.family !== 'image', loading: closer && !(beforeDone && afterDone), onCloser: () => setCloser(true),
    alt: view?.before ? 'After converting' : to.id === 'pdf' || from.family !== 'image' ? 'First page of the result' : 'The result',
  }
  const size = (done?.outputs ?? view?.outputs)?.reduce((n, o) => n + o.blob.size, 0)
  const change = size ? Math.round((size / file.size - 1) * 100) : 0
  const count = (done?.outputs ?? view?.outputs)?.length ?? 1

  return (
    <div className="preview" aria-busy={busy}>
      <div className="preview-stage" ref={stage}>
        {source && !unplayable
          ? <Player key={source} src={source} family={(done ? to : from).family} ext={(done ? to : from).exts[0]} media={player} onError={() => setUnplayable(true)} />
          : heavy || unplayable
            ? <p className="preview-note">{unplayable ? `This device can’t play ${(done ? to : from).label}, but the file ${done ? 'was converted' : 'will still convert'}.` : 'No preview for this kind of file. Convert it to see the result.'}</p>
            : error ? <p className="preview-note" role="alert">{error}</p>
              : !view ? <div className="skeleton preview-skeleton" />
                : view.after ? picture && <Viewer {...pictures}><button type="button" onClick={() => setLarge(true)} aria-label="Show on the whole screen"><span><Icon name="expand" /></span></button></Viewer>
                  : view.text ? <pre tabIndex={0} aria-label="Start of the converted file">{view.text}</pre>
                      : <p className="preview-note">{to.label} files can’t be shown here. The conversion works and the size below is real.</p>}
      </div>
      {large && picture && <FullScreen {...pictures} from={stage.current!} onClose={() => setLarge(false)} />}
      <p className="preview-size" aria-live="polite">
        <span>{from.label} <b>{bytes(file.size)}</b></span>
        {size && !error ? <><span aria-hidden="true">→</span><span className="visually-hidden">to</span><span>{isClean(to) ? `${from.label}, clean` : to.label} <b>{bytes(size)}</b></span><span className="preview-change" data-up={change > 0 || undefined}>{change === 0 ? 'Same size' : change < 0 ? `${-change}% smaller` : `${change > 999 ? 'Much' : `${change}%`} larger`}{count > 1 ? `, ${count} files` : ''}</span></> : settings.size === 'limit' && heavy ? <><span aria-hidden="true">→</span><span>{to.label} <b>under {bytes(settings.limitKB * 1000)}</b></span></> : null}
      </p>
      {(done?.notes ?? view?.notes ?? []).map((n) => <p key={n} className="preview-warn">{n}</p>)}
    </div>
  )
}
