import { useId, useState } from 'react'
import { CLEANS_IN_PLACE, isClean } from '../formats'
import { Icon } from './motion'
import type { Job } from './store'

/** "AI generation data, Content Credentials (C2PA), location": names that are written with capitals keep them. */
export const listed = (titles: string[], start = true) => titles.map((t, i) => ((i || !start) && !/^(AI|XMP|Content|Photoshop)/.test(t) ? t.toLowerCase() : t)).join(', ')
/** What stayed in the finished files because the person chose to keep it. The color profile says nothing about anyone. */
export const keptIn = (job: Job) => [...new Set((job.checked ?? []).flatMap((c) => c?.report.groups.filter((g) => g.key !== 'icc' && !c.left.includes(g.title)).map((g) => g.title) ?? []))]

/** "Location, camera details and 12 more", or why there is nothing to show. */
function summary(job: Job) {
  if (job.found === undefined) return 'Reading…'
  if (job.found === null) return 'Decant can’t read the details in this kind of file.'
  const groups = job.found.groups.filter((g) => g.key !== 'icc')
  if (!groups.length) return 'Nothing about where, when or how it was made.'
  const rest = job.found.count - groups.slice(0, 2).reduce((n, g) => n + Math.max(1, g.items.length), 0)
  return `${listed(groups.slice(0, 2).map((g) => g.title))}${rest > 0 ? ` and ${rest} more` : ''}`
}

/** After the work: what the new file was checked for, and what it still holds. */
function Verdict({ job }: { job: Job }) {
  const checked = (job.checked ?? []).filter((c) => c !== null)
  if (job.status !== 'done' || !checked.length) return null
  const left = [...new Set(checked.flatMap((c) => c.left))]
  const kept = keptIn(job)
  const good = !left.length
  return (
    <p className="verdict" data-good={good || undefined} role="status">
      <span className="verdict-mark"><Icon name={good ? 'check' : 'close'} size={16} /></span>
      <span>
        <b>{good ? (kept.length ? 'Checked: kept only what you chose' : 'Checked: nothing left to give away') : 'Checked: some details are still there'}</b>
        <small>{good ? (kept.length ? `Still inside, as you asked: ${listed(kept, false)}.` : isClean(job.to) && CLEANS_IN_PLACE.has(job.from.id) && !job.settings.redraw ? 'Every pixel and frame is unchanged.' : 'The new file was read back after it was made.') : `${listed(left)}. This format keeps them in a way Decant can’t take out.`}</small>
      </span>
    </p>
  )
}

export function Details({ job }: { job: Job }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const groups = job.found?.groups ?? []
  const can = groups.length > 0
  return (
    <section className="details" aria-labelledby={`${id}-title`}>
      <Verdict job={job} />
      <button type="button" className="details-head" aria-expanded={can ? open : undefined} aria-controls={can ? `${id}-list` : undefined} disabled={!can} onClick={() => setOpen(!open)}>
        <span className="details-text"><b id={`${id}-title`}>What the original says</b><small>{summary(job)}</small></span>
        {job.found && job.found.ai.length > 0 && <span className="details-tag">AI</span>}
        {job.found?.flags.includes('gps') && <span className="details-tag" data-hot="">Location</span>}
        {can && <Icon name="chevron" size={16} />}
      </button>
      {can && open && (
        <div className="details-list" id={`${id}-list`}>
          {groups.map((g) => (
            <div className="details-group" key={g.key}>
              <h3>{g.title}</h3>
              <dl>
                {(g.items.length ? g.items : [['Size', `${Math.max(1, Math.round(g.bytes / 1000))} KB`] as [string, string]]).map(([k, v], i) => (
                  <div key={i}><dt>{k}</dt><dd data-long={v.length > 80 || undefined}>{v}</dd></div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
