import type { ComponentChildren, RefObject } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { isClean, popular, targetsFor, type Family } from '../formats'
import { needs } from '../convert'
import { missing } from '../saved'
import { defaultsFor, groupsFor, MAIN, type Control } from '../settings'
import { Field, visible } from './controls'
import { Notice, Reminder, useSaved } from './downloads'
import { FileIcon } from './file-icon'
import { InstallCard } from './install'
import { FileList } from './files'
import { calm, FADE, keep, rise, run } from './motion'
import { Icon, Tabs } from './parts'
import { FormatPicker } from './picker'
import { Preview } from './preview'
import { Sheet } from './sheet'
import { addFiles, allOutputs, bytes, canShare, clearJobs, closeProblem, convertAll, convertOne, feel, isAndroidApp, removeJob, reopen, resetOn, saveEach, saveOutputs, setAllTargets, setJoin, setOn, setReading, setTarget, shareOutputs, shareSettings, stopAll, toast, useStore, type Job } from './store'
import { change, doing, foundIn, keptIn, leftIn, listed, nameOf, plural, removedFrom, short, sizeOf } from './words'

const VIDEO = 'video/*,.mkv,.avi,.flv,.wmv,.mts,.ts'
/** The jobs people come for. Each opens the right files and picks the right format. */
const JOBS: { label: string; from: [Family, string]; to: [Family, string]; accept: string }[] = [
  { label: 'HEIC to JPG', from: ['image', 'heic'], to: ['image', 'jpg'], accept: '.heic,.heif' },
  { label: 'JPG to PDF', from: ['image', 'jpg'], to: ['document', 'pdf'], accept: 'image/*,.heic,.heif' },
  { label: 'PDF to JPG', from: ['document', 'pdf'], to: ['image', 'jpg'], accept: '.pdf' },
  { label: 'Word to PDF', from: ['document', 'docx'], to: ['document', 'pdf'], accept: '.docx,.docm,.odt,.rtf' },
  { label: 'MOV to MP4', from: ['video', 'mov'], to: ['video', 'mp4'], accept: VIDEO },
  { label: 'WAV to MP3', from: ['audio', 'wav'], to: ['audio', 'mp3'], accept: 'audio/*,.wav,.flac,.m4a,.ogg' },
]
const CLEANABLE = 'image/*,video/mp4,video/quicktime,video/3gpp,.heic,.heif,.avif,.tif,.tiff,.bmp,.ico,.mp4,.m4v,.mov,.3gp,.3g2'
const TAKES: [string, string][] = [
  ['Location', 'GPS position and place names.'], ['Camera and dates', 'Model, lens, serial numbers, and when it was taken.'],
  ['Author and AI data', 'Names, captions, prompts and Content Credentials.'], ['Hidden pictures', 'Small previews that can show what you cropped away.'],
]

function useFilePicker(clean: boolean) {
  const input = useRef<HTMLInputElement>(null)
  const then = useRef<{ to?: string; swap?: boolean }>(undefined)
  const open = (accept = clean ? CLEANABLE : '', to = clean ? 'clean' : undefined, swap = false) => { then.current = { to, swap }; input.current!.accept = accept; input.current!.value = ''; input.current!.click() }
  const element = <input ref={input} type="file" multiple hidden aria-hidden="true" tabIndex={-1} onChange={(e) => {
    const files = [...e.currentTarget.files ?? []]
    if (!files.length) return
    if (then.current?.swap) clearJobs(clean)
    addFiles(files, then.current ? then.current.to : clean ? 'clean' : undefined)
  }} />
  return { open, element }
}

function progressOf(jobs: Job[]) {
  const count = (s: Job['status']) => jobs.filter((j) => j.status === s).length
  const working = count('working'), done = count('done'), failed = count('error'), ready = count('ready')
  return {
    done, failed, todo: ready + failed,
    phase: !jobs.length ? 'start' as const : working ? 'working' as const : ready ? 'ready' as const : done ? 'done' as const : 'failed' as const,
    part: jobs.reduce((n, j) => n + (j.status === 'working' ? j.progress : j.status === 'ready' ? 0 : 1), 0) / Math.max(1, jobs.length),
  }
}
const canJoin = (jobs: Job[]) => jobs.length > 1 && jobs.every((j) => j.to.id === 'pdf')
const changed = (jobs: Job[]) => jobs.some((j) => { const d = defaultsFor(j.from, j.to); return groupsFor(j.from, j.to).some((g) => g.controls.some((c) => j.settings[c.key] !== d[c.key])) })

/** `order`: it was asked for just now, and is this many cards down. */
function Card({ title, order, className, children }: { title?: string; order?: number; className?: string; children: ComponentChildren }) {
  const box = useRef<HTMLElement>(null)
  useLayoutEffect(() => { if (order !== undefined) rise([box.current!], 16 * Math.min(order, 6)) }, [])
  return <section ref={box} className={className}>{title && <h2 className="group-title">{title}</h2>}<div className="card">{children}</div></section>
}
const Fact = ({ name, text }: { name: string; text: string }) => <div className="cell cell-fact"><span className="cell-text"><b>{name}</b><small>{text}</small></span></div>
const Row = ({ name, value, onClick }: { name: string; value?: ComponentChildren; onClick: () => void }) => <button type="button" className="cell cell-row" onClick={onClick}><span>{name}</span><span className="cell-value">{value}<Icon name="next" size={18} /></span></button>

/** The likely formats, one tap away. The rest are behind All. */
function Chips({ jobs, wide, onPick }: { jobs: Job[]; wide: boolean; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const targets = targetsFor(jobs[0].from).filter((f) => jobs.every((j) => targetsFor(j.from).includes(f)))
  const chosen = jobs.every((j) => j.to.id === jobs[0].to.id) ? jobs[0].to : undefined
  if (!targets.length) return <p className="note">These files can’t share one format. Open a file to pick its own.</p>
  const shown = targets.length > 5 ? popular(targets, jobs.map((j) => j.from), 4, chosen) : targets
  return <>
    <div className="chips" role="group" aria-label="Convert to">
      {shown.map((f) => <button key={f.id} type="button" className="chip" aria-pressed={f === chosen} onClick={() => onPick(f.id)}>{short(f)}</button>)}
      {targets.length > shown.length && <button type="button" className="chip" aria-haspopup="dialog" aria-label={`All ${targets.length} formats`} onClick={() => setOpen(true)}>All<Icon name="chevron" size={16} /></button>}
    </div>
    {open && <FormatPicker wide={wide} formats={targets} popular={shown} value={chosen?.id} onPick={onPick} onClose={() => setOpen(false)} />}
  </>
}

/** The settings of these files. What the first one shows is set on all of them. */
function Options({ jobs, wide, every, onEvery, player }: { jobs: Job[]; wide: boolean; every: boolean; onEvery: (on: boolean) => void; player?: RefObject<HTMLMediaElement | null> }) {
  // A photo has more kinds of detail than a video, so its switches cover both.
  const lead = (isClean(jobs[0].to) && jobs.find((j) => j.from.family === 'image')) || jobs[0], one = jobs.length === 1
  const same = isClean(lead.to) || jobs.every((j) => j.to.id === lead.to.id)
  const cleaning = isClean(lead.to)
  const groups = groupsFor(lead.from, lead.to)
  const controls = groups.flatMap((g) => g.controls)
  const main = controls.filter((c) => (cleaning ? /^(rm_|rename)/.test(c.key) : MAIN.has(c.key)))
  const folds = cleaning || (controls.length > 5 && main.length > 0)
  const field = (c: Control) => <Field key={c.key} control={c.key === 'limitKB' && !one ? { ...c, label: 'Keep each under' } : c} value={lead.settings[c.key]} onChange={(v) => setOn(jobs, c.key, v)} original={one ? lead.file.size : undefined}
    playhead={one && player && ['start', 'end', 'at'].includes(c.key) ? () => player.current?.currentTime ?? 0 : undefined} />
  if (!same) return null
  const some = main.filter((c) => visible(c, lead.settings))
  const more = groups.map((g) => ({ ...g, controls: g.controls.filter((c) => visible(c, lead.settings) && !(cleaning && (c.key === 'remove' || main.includes(c)))) })).filter((g) => g.controls.length)
  return <>
    {one && lead.readings.length > 1 && <Card><div className="row"><label className="row-label" htmlFor="reading">Read this file as</label>
      <span className="select"><select id="reading" value={lead.from.id} onInput={(e) => setReading(lead.id, e.currentTarget.value)}>{lead.readings.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select><Icon name="chevron" size={16} /></span></div></Card>}
    {!controls.length && <p className="note">{lead.to.label} needs no settings.</p>}
    {(cleaning || (folds && !every)) && some.length > 0 && <Card>{some.map(field)}</Card>}
    {(!folds || every) && more.map((g, i) => <Card key={g.title} order={every && !g.controls.some((c) => main.includes(c)) ? i : undefined} title={cleaning && g.title === 'Remove' ? 'More' : g.controls[0]?.label === g.title ? undefined : g.title}>{g.controls.map(field)}</Card>)}
    {folds && (!every || wide) && <Card><button type="button" className="cell cell-row" aria-expanded={every} onClick={() => onEvery(!every)}><span>{every ? 'Show fewer settings' : 'Show all settings'}</span><Icon name={wide ? 'chevron' : 'next'} size={18} /></button></Card>}
  </>
}

/** The settings of one kind of file on a phone, with the result shown above them. */
function OptionsSheet({ jobs, onClose }: { jobs: Job[]; onClose: () => void }) {
  const [every, setEvery] = useState(false)
  const player = useRef<HTMLMediaElement>(null)
  const one = jobs.length === 1
  return (
    <Sheet title={`${short(jobs[0].to)} options`} tall onClose={onClose} left={changed(jobs) && <button type="button" className="plain" onClick={() => resetOn(jobs)}>Reset</button>}>
      {one && <Preview job={jobs[0]} live small player={player} />}
      <Options jobs={jobs} wide={false} every={every} onEvery={setEvery} player={player} />
    </Sheet>
  )
}

const CLEAN_WAYS: [string, string][] = [['all', 'Everything'], ['location', 'Location'], ['custom', 'Choose']]
/** What Clean takes out of these files. */
function CleanWay({ jobs, onChoose }: { jobs: Job[]; onChoose?: () => void }) {
  return <Tabs items={CLEAN_WAYS} value={jobs[0].settings.remove} label="What to remove" onChange={(v) => { setOn(jobs, 'remove', v); if (v === 'custom') onChoose?.() }} />
}
function ChooseSheet({ jobs, onClose }: { jobs: Job[]; onClose: () => void }) {
  const [every, setEvery] = useState(false)
  return <Sheet title="What to remove" onClose={onClose}><CleanWay jobs={jobs} /><Options jobs={jobs} wide={false} every={every} onEvery={setEvery} /></Sheet>
}

function DetailsSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  return (
    <Sheet title="All details" tall reading onClose={onClose}>
      {job.found!.groups.map((g) => (
        <Card key={g.key} title={g.title}>
          {(g.items.length ? g.items : [['Size', `${Math.max(1, Math.round(g.bytes / 1000))} KB`] as [string, string]]).map(([k, v], i) => <div key={i} className="cell cell-detail" data-long={v.length > 40 || undefined}><span>{k}</span><span>{v}</span></div>)}
        </Card>
      ))}
    </Sheet>
  )
}
/** The first few things a file gives away. */
function Found({ job }: { job: Job }) {
  const [open, setOpen] = useState(false)
  const groups = job.found?.groups.filter((g) => g.key !== 'icc') ?? []
  if (!groups.length) return null
  return <>
    <Card className="found">
      {groups.slice(0, 3).map((g) => <Fact key={g.key} name={g.title} text={g.items.slice(0, 2).map(([, v]) => v).join(', ').slice(0, 90) || plural(Math.max(1, Math.round(g.bytes / 1000)), 'KB').replace(/s$/, '')} />)}
      <Row name="All details" value={job.found!.count} onClick={() => setOpen(true)} />
    </Card>
    {open && <DetailsSheet job={job} onClose={() => setOpen(false)} />}
  </>
}
const headingFor = (jobs: Job[]) => (jobs.some((j) => j.found === undefined) ? 'Looking inside' : foundIn(jobs) ? plural(foundIn(jobs), 'hidden detail') : jobs.some((j) => j.found === null) ? 'Ready to clean' : 'No hidden details found')
const underHeading = (jobs: Job[]) => (jobs.some((j) => j.found === null) ? 'Decant can’t list what is inside, but cleaning still takes it out.' : listed([...new Set(jobs.flatMap((j) => j.found?.groups.filter((g) => g.key !== 'icc').map((g) => g.title) ?? []))].slice(0, 4)))

/** After cleaning: what the new files were checked for, and what they still hold. */
function Verdict({ jobs }: { jobs: Job[] }) {
  if (!jobs.some((j) => j.checked?.some(Boolean))) return null
  const left = [...new Set(jobs.flatMap(leftIn))], kept = [...new Set(jobs.flatMap(keptIn))]
  return (
    <p className="verdict" data-good={!left.length || undefined} role="status">
      <span className="verdict-mark"><Icon name={left.length ? 'close' : 'check'} size={16} /></span>
      <span><b>{left.length ? 'Some details are still there' : kept.length ? 'Kept only what you chose' : 'Nothing left to give away'}</b>
        <small>{left.length ? `${listed(left)}. This format keeps them in a way Decant can’t take out.` : kept.length ? `Still inside: ${listed(kept, false)}.` : 'Checked after cleaning.'}</small></span>
    </p>
  )
}

/** Name and size under a picture, or what came of it. */
function Caption({ job, title }: { job: Job; title?: string }) {
  const size = sizeOf([job]), done = job.status === 'done', cleaning = isClean(job.to)
  return (
    <div className="caption">
      <b>{title ?? nameOf(job)}</b>
      <span>{title ? `${job.file.name}, ${bytes(job.file.size)}` : !done ? `${job.from.label}, ${bytes(job.file.size)}` : cleaning ? `${bytes(size)}. ${removedFrom([job]) ? `${plural(removedFrom([job]), 'detail')} removed` : job.found ? 'Nothing to remove' : 'Cleaned'}` : `${bytes(size)}, ${change(job.file.size, size)}${job.outputs.length > 1 ? `, ${job.outputs.length} files` : ''}`}</span>
      {done && job.notes[0] && <span>{job.notes[0]}</span>}
    </div>
  )
}

const failureOf = (job: Job) => `${job.error} ${/original/i.test(job.error) ? '' : 'Your original is unchanged.'}`
function Failed({ job }: { job: Job }) {
  return <div className="empty" role="alert"><FileIcon family={job.from.family} ext={job.from.exts[0]} /><b>Could not {isClean(job.to) ? 'clean' : 'convert'} {job.file.name}</b><p>{failureOf(job)}</p></div>
}

/** One file out of many, on a phone. */
function FileSheet({ job, count, onClose }: { job: Job; count: number; onClose: () => void }) {
  const [sheet, setSheet] = useState<'format' | 'options'>()
  const cleaning = isClean(job.to), done = job.status === 'done', targets = targetsFor(job.from)
  const size = job.settings.size
  return (
    <Sheet title={nameOf(job)} onClose={onClose}>{(leave) => <>
      {job.status === 'error' ? <Failed job={job} /> : <Preview job={job} small />}
      {done && <>{cleaning && <Verdict jobs={[job]} />}<Caption job={job} /><button type="button" className="button" onClick={() => saveOutputs(job.outputs, job.file.name)}><Icon name="down" />Save</button></>}
      {cleaning && !done && <Found job={job} />}
      {!cleaning && !done && job.status !== 'working' && <Card>
        <Row name="Convert to" value={short(job.to)} onClick={() => setSheet('format')} />
        <Row name="Options" value={size && size !== 'quality' ? { small: 'Small size', tiny: 'Tiny size', limit: 'Exact size' }[size as string] : changed([job]) ? 'Changed' : size ? 'Normal size' : ''} onClick={() => setSheet('options')} />
        {count > 1 && changed([job]) && <button type="button" className="cell cell-row tint" onClick={() => { const n = shareSettings(job.id); toast(n ? `These options now apply to ${n + 1} files` : `No other file becomes ${short(job.to)}`) }}>Use these options for all files</button>}
      </Card>}
      <Card><button type="button" className="cell cell-row bad" onClick={() => { leave(); removeJob(job.id) }}>Remove from list</button></Card>
      {sheet === 'format' && <FormatPicker wide={false} formats={targets} popular={popular(targets, [job.from], 6)} value={job.to.id} onPick={(id) => setTarget(job.id, id)} onClose={() => setSheet(undefined)} />}
      {sheet === 'options' && <OptionsSheet jobs={[job]} onClose={() => setSheet(undefined)} />}
    </>}</Sheet>
  )
}

const JoinSwitch = () => { const { join } = useStore(); return <label className="row join"><span className="row-label">Put all in one PDF</span><input type="checkbox" role="switch" className="switch" checked={join} onChange={(e) => setJoin(e.currentTarget.checked)} /></label> }

/** The main button as its own progress, and the way to stop it. `children` is what stood above the button, dimmed so that nothing moves. */
function Working({ jobs, clean, children }: { jobs: Job[]; clean: boolean; children?: ComponentChildren }) {
  const { done, part } = progressOf(jobs), one = jobs.length === 1
  const now = doing(jobs.find((j) => j.status === 'working' && j.stage !== 'Waiting') ?? jobs[0])
  const loading = one || !done ? now.loading : undefined
  const at = loading ?? (one && !now.loading ? Math.max(0, (part - 0.3) / 0.7) : part)
  const text = one || loading !== undefined ? now.text : `${done} of ${jobs.length} done`
  const percent = Math.round(at * 100)
  const lacking = missing(jobs.flatMap((j) => needs(j.from, j.to, j.settings))).length > 0
  const words = loading !== undefined ? `${lacking ? 'Downloading' : 'Getting ready'}, ${percent}%` : one ? `${clean ? 'Cleaning' : 'Converting'}, ${percent}%` : text
  const stop = <button type="button" className="button button-second" data-stop="" onClick={() => stopAll(clean)}>Stop</button>
  const first = loading !== undefined && <p className="note late">Only the first time. After that it works offline.</p>
  // The dark words lie below and the light ones are uncovered with the color, so both stay readable.
  const bar = <div className="progress" role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <span>{words}</span><span className="progress-done" aria-hidden="true" style={`clip-path:inset(0 ${100 - at * 100}% 0 0)`}>{words}</span>
  </div>
  return <>
    <span className="visually-hidden" role="status">{text}</span>
    {children ? <><div className="foot-top"><fieldset disabled>{children}</fieldset>{first}</div><div className="buttons">{stop}{bar}</div></> : <>{first}{stop}{bar}</>}
  </>
}

/** Everything around the files of one place: Convert, or Clean. */
export function Work({ clean, wide }: { clean: boolean; wide: boolean }) {
  const { jobs: all, join, joined, problem } = useStore()
  const jobs = all.filter((j) => isClean(j.to) === clean)
  const picker = useFilePicker(clean)
  const [open, setOpen] = useState<string>()
  const [sheet, setSheet] = useState<'options' | 'choose'>()
  const [every, setEvery] = useState(false)
  const player = useRef<HTMLMediaElement>(null), title = useRef<HTMLHeadingElement>(null)
  const { phase, done, failed, todo, part } = progressOf(jobs)
  const one = jobs.length === 1 ? jobs[0] : undefined
  const chosen = one ? undefined : jobs.find((j) => j.id === open)
  const working = phase === 'working', verb = clean ? 'clean' : 'convert'
  const outputs = allOutputs(clean), good = jobs.filter((j) => j.status === 'done')
  const joining = !clean && join && canJoin(jobs)
  const added = jobs.length > 0
  useSaved()
  const lacking = phase === 'ready' ? missing([...new Set(jobs.filter((j) => j.status !== 'done').flatMap((j) => needs(j.from, j.to, j.settings)))]) : []
  const notice = lacking.length > 0 && <Notice parts={lacking} wide={wide} />

  // The start screen just left, so a screen reader goes on from here.
  const first = useRef(true)
  useEffect(() => { if (!first.current) title.current?.focus({ preventScroll: true }); first.current = false }, [added])
  const was = useRef(phase)
  // Cleaned: what was found fades one by one in its old place, then the answer comes and its check is drawn. Save is there from the start.
  const area = () => document.querySelectorAll<HTMLElement>('.app > :not([data-ghost]) .found'), found = useRef<ReturnType<typeof keep>[]>([])
  if (clean && was.current === 'working' && phase === 'done') found.current = [...area()].map(keep)
  useLayoutEffect(() => {
    if (!clean || was.current !== 'working' || phase !== 'done') return
    const wait = found.current.length ? 130 : 0
    for (const put of found.current) {
      const { el } = put(), rows = [...el.querySelectorAll('.cell')]
      rows.forEach((row, i) => run(row, [{ opacity: 1 }, { opacity: 0 }], { duration: 80, delay: calm() ? 0 : i * 30, fill: 'both' }))
      run(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 80, delay: 90 }, true)
    }
    found.current = []
    rise(document.querySelectorAll('.app > :not([data-ghost]) :is(.single > .verdict, .single > .caption, .result)'), wait)
    const check = document.querySelector('.app > :not([data-ghost]) .verdict-mark path')
    if (check && !calm()) run(check, [{ strokeDasharray: '21', strokeDashoffset: '21' }, { strokeDasharray: '21', strokeDashoffset: '0' }], { ...FADE, delay: wait + 80 })
  }, [phase])
  useEffect(() => { if (was.current === 'working' && (phase === 'done' || phase === 'failed')) feel(phase === 'done' ? 'good' : 'bad'); was.current = phase }, [phase])
  useEffect(() => { if (!chosen && open) setOpen(undefined) }, [chosen])
  const single = useRef<HTMLDivElement>(null), panel = useRef<HTMLFieldSetElement>(null)
  useLayoutEffect(() => { if (!first.current && single.current) rise([single.current]) }, [one?.id])
  // Another file in the same panel: only what is in it changes.
  useLayoutEffect(() => { if (!first.current && wide && panel.current) rise([panel.current]) }, [chosen?.id])
  // The pressed button is replaced, so the focus moves on to what took its place.
  const footer = useRef<HTMLDivElement>(null)
  const inFoot = !!footer.current?.contains(document.activeElement)
  useLayoutEffect(() => {
    const el = footer.current
    if (inFoot && el && !el.contains(document.activeElement)) (el.querySelector<HTMLElement>('[data-stop]') ?? [...el.querySelectorAll<HTMLElement>('.button')].at(-1))?.focus({ preventScroll: true })
  }, [phase])

  const before = good.reduce((n, j) => n + j.file.size, 0), after = joined && !clean ? joined.blob.size : sizeOf(good)
  const save = () => (isAndroidApp && clean && outputs.length > 1 ? saveEach(outputs) : saveOutputs(outputs, 'Decant'))
  const gone = removedFrom(good)

  // The main button is always the last thing in the footer, so it keeps its place from the first press to the saved file.
  const choices = <><Chips jobs={jobs} wide={false} onPick={setAllTargets} />{canJoin(jobs) && <JoinSwitch />}</>
  const again = <button type="button" className="button button-second" onClick={() => reopen(clean)}>Change and {verb} again</button>
  const foot = phase === 'start' ? (wide ? <p className="lock"><Icon name="lock" size={16} />Files stay on this device</p> : <button type="button" className="button" onClick={() => picker.open()}><Icon name="plus" />{clean ? 'Add photos or videos' : 'Add files'}</button>)
    : working ? <Working jobs={jobs} clean={clean}>{!wide && !clean && choices}</Working>
      : phase === 'ready' ? <button type="button" className="button" onClick={() => convertAll(clean)}>{clean && !notice && <Icon name="eraser" />}{notice ? `Download and ${verb}` : joining ? 'Make one PDF' : one ? (clean ? (one.found?.count === 0 ? 'Clean anyway' : 'Clean') : 'Convert') : `${clean ? 'Clean' : 'Convert'} ${plural(todo, 'file')}`}</button>
        : phase === 'failed' ? <>
          {one && /could not be loaded|connection/i.test(one.error) ? <button type="button" className="button button-second" onClick={() => convertOne(one.id)}>Try again</button> : again}
          {one ? <button type="button" className="button" onClick={() => picker.open(undefined, undefined, true)}>Choose another file</button> : <button type="button" className="button" onClick={() => convertAll(clean)}>Try again</button>}
        </> : <>
          {!wide && !one && <div className="line"><b>{failed ? `${done} of ${jobs.length} done` : clean ? `${plural(done, 'file')} clean` : joined ? 'Joined in one PDF' : `${plural(done, 'file')} done`}</b><span>{clean ? `${plural(gone, 'detail')} removed` : `${bytes(after)}, ${change(before, after)}`}</span></div>}
          {again}
          <div className="buttons">
            {!wide && canShare(outputs) && <button type="button" className="button button-second" onClick={() => shareOutputs(outputs)}><Icon name="share" />Share</button>}
            <button type="button" className="button" onClick={(e) => { if (e.detail < 2) save() }}><Icon name="down" />Save{outputs.length > 1 ? ` ${outputs.length} files` : ''}</button>
          </div>
        </>

  const files = one
    ? <div className="single" ref={single} data-list={clean && !wide || undefined}>
      {one.status === 'error' ? <Failed job={one} /> : <>
        <Preview job={one} live={wide && !clean && (every || changed([one]))} player={player} />
        {clean && !wide && one.status === 'done' && <Verdict jobs={[one]} />}
        <Caption job={one} title={clean && !wide && one.status !== 'done' ? headingFor([one]) : undefined} />
        {clean && !wide && one.status !== 'done' && <>{one.found === null && <p className="note">{underHeading([one])}</p>}<Found job={one} /></>}
      </>}
    </div>
    : <><FileList jobs={jobs} fresh={!first.current} sortable={joining && phase === 'ready'} open={wide ? open : undefined} onOpen={(id) => setOpen(id === open && wide ? undefined : id)} />{joining && phase === 'ready' && <p className="note">Drag to change the page order.</p>}</>

  const start = clean
    ? <section><h2 className="group-title">What Clean removes</h2><div className="card">{TAKES.map(([n, t]) => <Fact key={n} name={n} text={t} />)}</div><p className="note">What the picture shows stays: faces, signs and screens. So do watermarks inside the pixels.</p></section>
    : <><Reminder /><section><h2 className="group-title">Quick start</h2><div className="card">
      {JOBS.map((s) => <button key={s.label} type="button" className="cell" onClick={() => picker.open(s.accept, s.to[1])}><span className="swap"><FileIcon family={s.from[0]} ext={s.from[1]} /><FileIcon family={s.to[0]} ext={s.to[1]} /></span><span className="cell-text">{s.label}</span><Icon name="next" size={18} /></button>)}
    </div>{!wide && <p className="lock"><Icon name="lock" size={16} />Files stay on this phone</p>}</section></>

  const edited = chosen ? [chosen] : jobs
  const pickAll = (id: string) => (chosen ? setTarget(chosen.id, id) : setAllTargets(id))
  const inspector = phase === 'start' ? start
    : phase === 'done' && !chosen ? <div className="result">
      <h2>{clean ? (one ? 'Clean' : `${plural(done, 'file')} clean`) : failed ? `${done} of ${jobs.length} done` : one || joined ? bytes(after) : `${plural(done, 'file')} done`}</h2>
      <p>{clean ? (gone ? `${plural(gone, 'detail')} removed.` : 'There was nothing to remove.') : one || joined ? `${change(before, after).replace(/^\w/, (c) => c.toUpperCase())}. It was ${bytes(before)}.` : `${bytes(after)} in total, ${change(before, after)}.`}</p>
      {clean && <Verdict jobs={good} />}
      {one?.notes.map((n) => <p key={n}>{n}</p>)}
    </div>
      : <>
        {chosen && <><button type="button" className="plain plain-back" onClick={() => setOpen(undefined)}><Icon name="back" size={18} />All files</button><Preview job={chosen} live={!clean && changed([chosen])} small player={player} /><h2 className="side-name">{nameOf(chosen)}</h2></>}
        {chosen?.status === 'error' ? <p className="note bad" role="alert">{failureOf(chosen)}</p> : null}
        {chosen?.status === 'done' ? <><Caption job={chosen} />{clean && <Verdict jobs={[chosen]} />}</> : clean ? <>
          <div className="result"><h2>{headingFor(edited)}</h2>{!(edited.length === 1 && edited[0].found) && <p>{underHeading(edited)}</p>}</div>
          {edited.length === 1 && <Found job={edited[0]} />}
          <section><h2 className="group-title">What to remove</h2><CleanWay jobs={edited} /></section>
          <Options jobs={edited} wide every={every} onEvery={setEvery} />
        </> : <>
          <section><h2 className="group-title">Convert to</h2><Chips jobs={edited} wide onPick={pickAll} /></section>
          {!chosen && canJoin(jobs) && <Card><JoinSwitch /></Card>}
          <Options jobs={edited} wide every={every} onEvery={setEvery} player={player} />
          {changed(edited) && <button type="button" className="plain" onClick={() => resetOn(edited)}>Reset settings</button>}
          {chosen && changed(edited) && <button type="button" className="plain" onClick={() => { const n = shareSettings(chosen.id); toast(n ? `These options now apply to ${n + 1} files` : `No other file becomes ${short(chosen.to)}`) }}>Use these options for all files</button>}
        </>}
      </>

  const name = clean ? 'Clean' : 'Convert'
  const count = plural(jobs.length, 'file')
  return <>
    {picker.element}
    <main className="work" id="main" data-phase={phase}>
      {!added ? <h1 className={wide ? 'visually-hidden' : 'title'} ref={title} tabIndex={-1}>{name}</h1>
        : <header className="files-bar">
          <h1 ref={title} tabIndex={-1}>{count}</h1>
          {/* Android's Back presses Clear, so it is only offered when nothing would be lost. */}
          <button type="button" className="plain files-clear" disabled={working} data-back={working || wide ? undefined : ''} onClick={() => clearJobs(clean)}>Clear</button>
          {wide ? <button type="button" className="button button-second button-small" disabled={working} onClick={() => picker.open()}><Icon name="plus" size={18} />Add files</button>
            : <button type="button" className="icon-button tint" aria-label="Add files" disabled={working} onClick={() => picker.open()}><Icon name="plus" size={26} /></button>}
        </header>}
      <div className="work-scroll" tabIndex={clean && !added ? 0 : undefined}>
        {problem && <p className="problem" role="alert"><Icon name="alert" size={18} /><span>{problem}</span><button type="button" className="icon-button" aria-label="Close this message" onClick={closeProblem}><Icon name="close" size={18} /></button></p>}
        {added ? files : wide ? <div className="drop"><Icon name="plus" size={32} /><b>Drop {clean ? 'photos or videos' : 'files'} here</b><button type="button" className="button" onClick={() => picker.open()}>Choose files</button></div> : start}
        {!wide && phase === 'done' && <InstallCard />}
      </div>
    </main>
    <aside className="side" aria-label={wide ? 'Settings' : 'Actions'}>
      {wide && <fieldset className="side-scroll" ref={panel} disabled={working} data-off={working || undefined}>{inspector}</fieldset>}
      <div className="foot" ref={footer}>
        {!wide && phase === 'ready' && (clean ? <CleanWay jobs={jobs} onChoose={() => setSheet('choose')} /> : choices)}
        {wide && chosen && !working && (chosen.status === 'done' && <button type="button" className="plain plain-wide" onClick={() => saveOutputs(chosen.outputs, chosen.file.name)}>Save only this file</button>)}
        {wide && chosen && !working && <button type="button" className="plain plain-wide" onClick={() => removeJob(chosen.id)}>Remove from list</button>}
        {notice}
        {!wide && phase === 'ready' && !clean ? <div className="buttons">
          <button type="button" className="button button-second" disabled={!jobs.every((j) => j.to.id === jobs[0].to.id)} aria-haspopup="dialog" onClick={() => setSheet('options')}><Icon name="sliders" />Options</button>{foot}
        </div> : foot}
      </div>
    </aside>
    <span className="visually-hidden" role="status">{phase === 'done' ? `Done. ${done} of ${count} ready.` : working && !one ? `${Math.round(part * 4) * 25}%` : ''}</span>
    {!wide && chosen && <FileSheet job={chosen} count={jobs.length} onClose={() => setOpen(undefined)} />}
    {!wide && added && sheet === 'options' && <OptionsSheet jobs={jobs} onClose={() => setSheet(undefined)} />}
    {!wide && added && sheet === 'choose' && <ChooseSheet jobs={jobs} onClose={() => setSheet(undefined)} />}
  </>
}

/** Accepts files dropped or pasted anywhere. */
export function DropVeil({ clean }: { clean: boolean }) {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  useEffect(() => {
    const to = clean ? 'clean' : undefined
    const field = (e: DragEvent) => (e.target as Element).closest?.('input:not([type=file])')
    const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const on: Partial<{ [K in keyof WindowEventMap]: (e: WindowEventMap[K]) => void }> = {
      dragenter: (e) => { if (has(e)) { e.preventDefault(); depth.current++; setOver(true) } },
      dragleave: (e) => { if (has(e) && --depth.current <= 0) { depth.current = 0; setOver(false) } },
      // A link dropped on the page would open in its place. Text may still go into a field.
      dragover: (e) => { if (has(e)) e.preventDefault(); else if (!field(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'none' } },
      drop: (e) => { if (!has(e)) { if (!field(e)) e.preventDefault(); return } e.preventDefault(); depth.current = 0; setOver(false); addFiles(e.dataTransfer!.files, to) },
      paste: (e) => { if (e.clipboardData?.files.length) addFiles(e.clipboardData.files, to) },
    }
    const all = Object.entries(on) as [string, EventListener][]
    all.forEach(([k, f]) => window.addEventListener(k, f))
    return () => all.forEach(([k, f]) => window.removeEventListener(k, f))
  }, [clean])
  return over ? <div className="veil" aria-hidden="true"><Icon name="plus" size={32} /><b>Drop to add</b></div> : null
}
