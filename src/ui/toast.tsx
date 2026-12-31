import { useRef } from 'preact/hooks'
import type { TargetedPointerEvent } from 'preact'
import { hush, useStore } from './store'

/** A finger pushes a message down, the way it would leave by itself. */
function push(e: TargetedPointerEvent<HTMLElement>) {
  if (e.pointerType !== 'touch' || (e.target as Element).closest('button')) return
  const el = e.currentTarget, y = e.clientY
  let by = 0
  el.setPointerCapture(e.pointerId)
  const put = (to: string) => { el.style.transform = to && `translate(-50%, ${to})` }
  el.onpointermove = (m) => { by = Math.max(0, m.clientY - y); el.style.transition = 'none'; put(`${by}px`) }
  el.onpointerup = el.onpointercancel = () => {
    el.onpointermove = el.onpointerup = el.onpointercancel = null
    el.style.transition = ''
    if (by > 20) { put(`${by + 16}px`); hush() } else put('')
  }
}

/** One short message at a time. The outer element stays in the page, because screen readers only follow changes inside one they know. */
export function Toast({ fresh }: { fresh?: boolean }) {
  const { toast, toastKey, undo, undoLabel } = useStore()
  // One in a sheet leaves out what was said before the sheet opened.
  const before = useRef(fresh ? toastKey : -1).current, on = toast && toastKey !== before
  // The words stay in it while it leaves.
  const said = useRef<{ toast: string; undo: typeof undo; undoLabel: string }>(undefined)
  if (on) said.current = { toast, undo, undoLabel }
  const now = said.current
  return (
    <div className="toast-place" role="status" aria-live="polite">
      <div className="toast" data-on={on ? '' : undefined} key={toastKey} onPointerDown={push}>{now?.toast}{now?.undo && <button type="button" onClick={now.undo}>{now.undoLabel}</button>}</div>
    </div>
  )
}
