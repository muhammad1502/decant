import { useRef } from 'preact/hooks'
import { useStore } from './store'

/** One short message at a time. The outer element stays in the page, because screen readers only follow changes inside one they know. */
export function Toast({ fresh }: { fresh?: boolean }) {
  const { toast, toastKey, undo, undoLabel } = useStore()
  // One in a sheet leaves out what was said before the sheet opened.
  const before = useRef(fresh ? toastKey : -1).current, on = toast && toastKey !== before
  return (
    <div className="toast-place" role="status" aria-live="polite">
      <div className="toast" data-on={on ? '' : undefined} key={toastKey}>{on && toast}{on && undo && <button type="button" onClick={undo}>{undoLabel}</button>}</div>
    </div>
  )
}
