import type { ComponentChildren } from 'preact'
import { useId, useState } from 'preact/hooks'
import type { Control, Settings } from '../settings'
import { Icon, Tabs } from './parts'

export const clock = (t: number) => { const m = Math.floor(t / 60); return `${m}:${(t % 60).toFixed(1).padStart(4, '0')}` }
function seconds(text: string) {
  const parts = text.trim().split(':').map(Number)
  return parts.some((n) => Number.isNaN(n) || n < 0) ? null : parts.reduce((a, b) => a * 60 + b, 0)
}

function TimeField({ id, value, onChange, playhead }: { id: string; value: number; onChange: (v: number) => void; playhead?: () => number }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => { if (draft !== null) { const t = seconds(draft); if (t !== null) onChange(t); setDraft(null) } }
  return (
    <span className="time">
      {playhead && <button type="button" className="small-button" onClick={() => onChange(Math.round(playhead() * 10) / 10)}>Use player time</button>}
      <input id={id} className="field number" inputMode="text" value={draft ?? clock(value)} onInput={(e) => setDraft(e.currentTarget.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit() }} />
    </span>
  )
}

/** A size in KB or MB, with quick picks measured against the file itself. */
function SizeField({ id, label, value, onChange, original }: { id: string; label: ComponentChildren; value: number; onChange: (v: number) => void; original?: number }) {
  const [mega, setMega] = useState(value >= 1000)
  const [draft, setDraft] = useState<string | null>(null)
  const each = mega ? 1000 : 1
  const type = (text: string, unit = each) => { setDraft(text); const n = Number(text.replace(',', '.')); if (n > 0) onChange(Math.min(4e6, Math.max(1, n * unit))) }
  const set = (kb: number) => { const v = Math.max(1, kb >= 1000 ? Math.round(kb / 100) * 100 : Math.round(kb)); setMega(v >= 1000); setDraft(null); onChange(v) }
  const shown = draft ?? String(Math.round((value / each) * 1000) / 1000)
  return (
    <div className="row row-wrap row-size">
      {label}
      <span className="unit">
        <input id={id} className="field number" inputMode="decimal" value={shown} onInput={(e) => type(e.currentTarget.value)} onBlur={() => setDraft(null)} />
        <Tabs items={[['KB', 'KB'], ['MB', 'MB']]} value={mega ? 'MB' : 'KB'} label="Unit" onChange={(u) => { setMega(u === 'MB'); type(shown, u === 'MB' ? 1000 : 1); setDraft(null) }} />
      </span>
      {!!original && <div className="picks" role="group" aria-label="Part of the original size">{[75, 50, 25, 10].map((n) => <button key={n} type="button" className="small-button" onClick={() => set((original * n) / 1e5)}>{n}%</button>)}<span>of the original</span></div>}
    </div>
  )
}

export function Field({ control: c, value, onChange, playhead, original }: { control: Control; value: any; onChange: (v: unknown) => void; playhead?: () => number; original?: number }) {
  const id = useId()
  const label = <label htmlFor={id} className="row-label">{c.label}{c.help && <small id={`${id}-help`}>{c.help}</small>}</label>
  const about = c.help ? `${id}-help` : undefined

  if (c.type === 'switch') return <div className="row">{label}<input id={id} className="switch" type="checkbox" role="switch" checked={!!value} aria-describedby={about} onChange={(e) => onChange(e.currentTarget.checked)} /></div>
  if (c.type === 'choice') return <div className="row row-wrap"><span className="row-label">{c.label}{c.help && <small>{c.help}</small>}</span><Tabs items={c.options} value={value} onChange={onChange} label={c.label} /></div>
  if (c.type === 'select') return (
    <div className="row">{label}
      <span className="select"><select id={id} value={value} aria-describedby={about} onInput={(e) => onChange(e.currentTarget.value)}>{c.options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select><Icon name="chevron" size={16} /></span>
    </div>
  )
  if (c.type === 'range') {
    const show = `${c.step && c.step < 1 ? Number(value).toFixed(c.step < 0.1 ? 2 : 1) : value}${c.unit ? (/^[%°×]/.test(c.unit) ? c.unit : ` ${c.unit}`) : ''}`
    return (
      <div className="row row-range">
        {label}
        <button type="button" className="value" onClick={() => onChange(c.def)} disabled={value === c.def} aria-label={`${show}. Reset ${c.label} to ${c.def}`} title={value === c.def ? undefined : 'Reset'}>{show}</button>
        <input id={id} type="range" min={c.min} max={c.max} step={c.step ?? 1} value={value} aria-valuetext={show} aria-describedby={about} onInput={(e) => onChange(Number(e.currentTarget.value))}
          ref={(el) => { el?.style.setProperty('--at', `${((value - c.min) / (c.max - c.min)) * 100}%`) }} />
      </div>
    )
  }
  if (c.type === 'number') return (
    <div className="row">{label}
      <span className="unit"><input id={id} className="field number" type="number" min={c.min} max={c.max} value={value || ''} placeholder={c.empty} aria-describedby={about}
        onInput={(e) => onChange(e.currentTarget.value === '' ? c.min : Math.min(c.max, Math.max(0, Number(e.currentTarget.value))))} />{c.unit && <span>{c.unit}</span>}</span>
    </div>
  )
  if (c.type === 'color') return <div className="row">{label}<input id={id} type="color" value={value} onInput={(e) => onChange(e.currentTarget.value)} /></div>
  if (c.type === 'size') return <SizeField id={id} label={label} value={value} onChange={onChange} original={original} />
  if (c.type === 'time') return <div className="row">{label}<TimeField id={id} value={value} onChange={onChange} playhead={playhead} /></div>
  if (c.type !== 'text' && c.type !== 'password') return null
  return <div className="row">{label}<input id={id} className="field" type={c.type as 'text'} value={value} placeholder={c.placeholder} aria-describedby={about} autocomplete={c.type === 'password' ? 'new-password' : 'off'} onInput={(e) => onChange(e.currentTarget.value)} /></div>
}

export const visible = (c: Control, s: Settings) => !c.when || c.when(s)
