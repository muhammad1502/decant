import type { RefObject } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { convert, needs, type Output } from '../convert'
import { missing, ready } from '../saved'
import { format, isClean, type Format } from '../formats'
import { defaultsFor } from '../settings'
import { useSaved } from './downloads'
import { FileIcon } from './file-icon'
import { Icon } from './parts'
import { Player } from './player'
import { bytes, previewed, type Job } from './store'
import { change } from './words'
import { FullScreen, Viewer } from './viewer'

const SHOWN_BY_BROWSER = new Set(['jpg', 'png', 'webp', 'avif', 'gif', 'bmp', 'ico', 'apng', 'svg'])
const quiet = () => {}

/** A picture the browser can show, whatever the file is, at most `size` wide. Null when there is nothing to look at. */
export async function pictureOf(blob: Blob, f: Format, signal: AbortSignal, size = 1200): Promise<Blob | null> {
  if (SHOWN_BY_BROWSER.has(f.id)) return blob
  // A look at a file is no reason to download a converter.
  await ready
  if (f.family === 'image' && missing(['image']).length) return null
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

/** What is on show for one file. `after` is set once there is a result to compare with. */
interface View { before: Blob | null; after: Blob | null; text: string; outputs?: Output[]; notes: string[] }
const MEDIA = (f: Format) => f.engine === 'media' && f.family !== 'image'

/**
 * The file as it is, or, with `live`, as it will be with the settings chosen now. Once it is done, what came out.
 * Nothing heavy runs before the settings are opened, so adding a file stays quick on a weak phone.
 */
export function Preview({ job, live, player, small }: { job: Job; live?: boolean; player?: RefObject<HTMLMediaElement | null>; small?: boolean }) {
  const { file, from, to, settings } = job
  const done = job.status === 'done' ? job : undefined
  // Sound converts fast enough to measure while you choose.
  useSaved()
  const held = missing(needs(from, to, settings)).length > 0, blind = missing(['image']).length > 0
  const heavy = held || (MEDIA(from) && !(to.family === 'audio' && file.size < 30e6)) || to.family === 'video' || from.engine === 'archive' || file.size > 40e6
  const making = !!live && !done && job.status === 'ready' && !heavy && !isClean(to)
  const [view, setView] = useState<View>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [unplayable, setUnplayable] = useState(false)
  const own = useRef<HTMLMediaElement>(null)
  const played = done && MEDIA(done.outputs[0].format) ? done.outputs[0] : MEDIA(from) && (!done || isClean(to)) ? { blob: file, format: from } : null
  const source = useUrl(played?.blob)
  const original = useRef<Blob | null | undefined>(undefined)
  // Without its converter a picture could not be shown. Once that is saved, it can.
  useEffect(() => { if (!blind && original.current === null) original.current = undefined }, [blind])

  useEffect(() => {
    const control = new AbortController()
    setBusy(true)
    setUnplayable(false)
    // Settings change many times a second while a slider moves.
    const timer = setTimeout(async () => {
      try {
        const whole = async () => (original.current !== undefined ? original.current : (original.current = await pictureOf(file, from, control.signal).catch((e) => { if (control.signal.aborted || done) throw e; return null })))
        let next: View
        if (done || making) {
          const r = done ?? await convert(file, from, to, settings, quiet, control.signal)
          if (!done) previewed.set(settings, { file, from, to, result: r as Awaited<ReturnType<typeof convert>> })
          next = { ...await look(file, from, r.outputs, r.notes, control.signal, original.current), outputs: r.outputs }
          if (next.before) original.current = next.before
        } else next = { before: await whole(), after: null, text: isText(from) ? await file.slice(0, 6000).text() : '', notes: [] }
        if (!control.signal.aborted) { setView(next); setError(''); setBusy(false) }
      } catch (e) { if (!control.signal.aborted) { setError((e as Error).message); setBusy(false) } }
    }, making ? 300 : 0)
    return () => { clearTimeout(timer); control.abort(new Error('Superseded')) }
  }, [file, from, making || done ? to : null, making ? settings : null, done?.outputs, making, blind])

  // Pictures the browser can't show were made smaller for the first look. Up close that would make one side look worse than it is.
  const [closer, setCloser] = useState(false)
  const [full, setFull] = useState<{ view: View; before: Blob | null; after: Blob | null }>()
  const sharp = full?.view === view ? full : undefined
  const enough = (f?: Format) => !f || SHOWN_BY_BROWSER.has(f.id)
  const waiting = closer && !!view && !sharp && !(enough(view.before ? from : undefined) && enough(view.after ? view.outputs?.[0].format : undefined))
  useEffect(() => {
    if (!waiting || !view) return
    const control = new AbortController(), out = view.outputs?.[0]
    const whole = (small: Blob | null, blob: Blob, f: Format) => (!small || SHOWN_BY_BROWSER.has(f.id) ? small : pictureOf(blob, f, control.signal, Infinity).catch(() => small))
    void (async () => {
      const before = await whole(view.before, file, from), after = out ? await whole(view.after, out.blob, out.format) : null
      if (!control.signal.aborted) setFull({ view, before, after })
    })()
    return () => control.abort(new Error('Superseded'))
  }, [waiting, view])

  const stage = useRef<HTMLDivElement>(null)
  const [large, setLarge] = useState(false)
  const before = useUrl(sharp?.before ?? view?.before), after = useUrl(sharp?.after ?? view?.after)
  const pictures = {
    before: after && before ? before : undefined, after: after || before, page: !!(after ? view?.after && !view.before && to.family !== 'image' : from.id === 'pdf'),
    loading: waiting, onCloser: () => setCloser(true), alt: !after ? file.name : view?.before ? 'After converting' : 'The result',
  }
  const [ratio, setRatio] = useState(4 / 3)
  const [drawn, setDrawn] = useState(false)
  useEffect(() => { if (!view) setDrawn(false) }, [view])
  const playing = !!source && !unplayable, pictured = !!(view?.after || view?.before)
  const size = view?.outputs?.reduce((n, o) => n + o.blob.size, 0)
  const family = (played?.format ?? from).family, ext = (played?.format ?? (done ? done.outputs[0].format : from)).exts[0]

  return (
    <figure className="preview" aria-busy={busy} data-small={small || undefined}>
      <div className="preview-stage" ref={stage} style={`--ratio:${pictures.after ? Math.max(0.6, Math.min(2.4, ratio)) : family === 'audio' ? 2 : 4 / 3}`} data-bare={!source && !pictured && !view?.text || undefined} data-drawn={drawn || undefined}>
        {!playing && (view ? pictured : !error) && <div className="skeleton" />}
        {playing ? <Player key={source} src={source} family={family} ext={ext} media={player ?? own} onError={() => setUnplayable(true)} />
          : (view ? pictured && !pictures.after : !error) ? null
            : pictures.after ? <Viewer {...pictures} onShape={(r) => { setRatio(r); setDrawn(true) }}><button type="button" onClick={() => setLarge(true)} aria-label="Show on the whole screen"><span><Icon name="expand" size={18} /></span></button></Viewer>
              : view?.text ? <pre tabIndex={0} aria-label={done || making ? 'Start of the converted file' : 'Start of the file'}>{view.text}</pre>
                : <FileIcon family={(done ? done.outputs[0].format : from).family} ext={ext} />}
      </div>
      {large && pictures.after && <FullScreen {...pictures} from={stage.current!} onClose={() => setLarge(false)} />}
      {live && !done && <figcaption className="preview-size" aria-live="polite">
        {error ? <span className="bad">{error}</span> : heavy ? (settings.size === 'limit' ? `Under ${bytes(settings.limitKB * 1000)}` : 'The new size shows after converting') : busy || !size ? 'Measuring the new size' : `${bytes(size)}, ${change(file.size, size)}`}
        {!busy && view?.notes[0] && <small>{view.notes[0]}</small>}
      </figcaption>}
    </figure>
  )
}
